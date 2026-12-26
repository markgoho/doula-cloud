package clientauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/personname"
)

// EngagementSummary is one Engagement a Client has, and the Practice it's
// at -- enough for the frontend to decide where to land the Client after
// login, and (#310) to tell two Engagements at the same Practice apart:
// CreatedAt is when the Engagement itself began, the one fact the register
// can label honestly for every Client, including one whose care ended in
// loss -- unlike a due date or a birth outcome.
type EngagementSummary struct {
	EngagementID string    `json:"engagementId"`
	PracticeName string    `json:"practiceName"`
	Status       string    `json:"status"`
	CreatedAt    time.Time `json:"createdAt"`
	// PracticeTimezone is the IANA zone the Practice works in. One Portal
	// Account can reach Practices in different zones, so it is per
	// Engagement, never a session field.
	PracticeTimezone string `json:"practiceTimezone"`
	// DueDate (YYYY-MM-DD) is the one fact beyond the start date that tells
	// two Engagements at a Practice apart by something she knows. It is
	// sent only while no birth outcome is recorded, the rule the
	// Engagement's own portal read applies (engagement.IsBabyStillExpected),
	// so an Engagement whose pregnancy has ended, in loss or otherwise,
	// carries no word of one. The birth outcome stays staff-only
	// (ADR-0015) and is read here only to decide this.
	DueDate *string `json:"dueDate,omitempty"`
	// Kind is birth or postpartum, sent under DueDate's own rule (ADR-0015,
	// amended 2026-12-25), so the word is gone after every outcome alike.
	Kind *engagementkind.Kind `json:"kind,omitempty"`
	// CareOf is the Client's full name where the signed-in person is the
	// Client's Support Person on this Engagement (ADR-0083), and absent on
	// their own care.
	CareOf string `json:"careOf,omitempty"`
	// IsLastOpened marks the one care this Portal Account opened last, on any
	// device, and is never set on care that has ended: the list draws the eye
	// to it as the likely choice.
	IsLastOpened bool `json:"isLastOpened"`
}

// SessionResponse is what the frontend needs to decide where to land a
// Client-portal user after login: straight to their only Engagement, or a
// picker otherwise -- #312: a Portal Account reaches many Clients, at
// most one per Practice (ADR-0015), so there is no single "the" Client to
// report here any more, only the Engagements those Clients hold.
type SessionResponse struct {
	// SignInAddress is the address her Portal Account signs in with
	// today (#619): the change screen has to show her which mailbox that
	// is before asking for a new one, and this is the only read that
	// tells it. Additive to the contract, and it discloses nothing --
	// she just signed in with it.
	SignInAddress string              `json:"signInAddress"`
	Engagements   []EngagementSummary `json:"engagements"`
}

// SessionHandler resolves the verified caller's identity and reports every
// Engagement it reaches, across every Client and Practice (ADR-0015: one
// Portal Account, many Clients). It runs before any Engagement is chosen,
// so -- like clientauth.Middleware before it checks Engagement ownership --
// it only ever sets app.current_identity_uid, and #312 deliberately never
// sets app.current_client_id here: that variable would narrow the read to
// one Client, which is the bug this handler exists to not have.
func SessionHandler(db *sql.DB) apierr.Endpoint[SessionResponse] {
	return apierr.Bind[SessionResponse](authn.Handler(db, authn.TierPortal, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, uid string) {
		resp, found, err := ResolveSession(r.Context(), tx, uid)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !found {
			apierr.WriteError(w, "No matching Client account", http.StatusNotFound)
			return
		}

		apierr.WriteJSON(w, http.StatusOK, resp)
	}))
}

// ResolveSession is SessionHandler's read, for GET /api/session as well
// (#4291). found is false when identityUID reaches no Client.
func ResolveSession(ctx context.Context, tx *sql.Tx, identityUID string) (resp SessionResponse, found bool, err error) {
	found, err = setIdentityAndCheckClient(ctx, tx, identityUID)
	if err != nil || !found {
		return SessionResponse{}, false, err
	}

	// Deliberately never sets app.current_client_id: #312's identity-tier
	// policy, engagements_identity_visibility (00082), only matches while
	// that variable is unset, and it is what makes this list span every
	// Client her Portal Account reaches -- one per Practice (ADR-0015) --
	// rather than whichever single row a resolver picked first.
	engagements, err := listEngagementsForIdentity(ctx, tx, identityUID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return SessionResponse{}, false, err
	}

	// Read through portal_accounts_signin_lookup (00074), the same
	// USING (true) SELECT policy the magic-link request reads through --
	// portal_accounts carries no Practice or Client column to scope a
	// policy of its own against.
	var signInAddress string
	if err := tx.QueryRowContext(ctx, `SELECT sign_in_address FROM portal_accounts WHERE identifier = $1`, identityUID).Scan(&signInAddress); err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return SessionResponse{}, false, fmt.Errorf("clientauth: read sign-in address: %w", err)
	}

	return SessionResponse{SignInAddress: signInAddress, Engagements: engagements}, true, nil
}

// setIdentityAndCheckClient sets app.current_identity_uid -- the session
// variable client_portal_users' self-visibility RLS policy reads -- then
// reports whether identityUID reaches any Client at all. It deliberately
// stops there rather than resolving a single client_id: #312, a Portal
// Account can reach many Clients, one per Practice (ADR-0015), and this
// endpoint has no single Engagement addressed yet to narrow to one.
func setIdentityAndCheckClient(ctx context.Context, tx *sql.Tx, identityUID string) (bool, error) {
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_identity_uid', $1, true)`, identityUID); err != nil {
		return false, fmt.Errorf("clientauth: set current identity uid: %w", err)
	}

	var found bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM client_portal_users WHERE identity_uid = $1)
		     OR EXISTS(SELECT 1 FROM support_people WHERE identity_uid = $1)`, identityUID).Scan(&found); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("clientauth: check client account: %w", err)
	}
	return found, nil
}

// listEngagementsForIdentity reads every Engagement app.current_identity_uid
// reaches, across every Practice, relying entirely on
// engagements_identity_visibility (00082), and for a Support Person
// engagements_support_person_identity_visibility, to scope the rows -- there
// is no WHERE clause of its own to get wrong.
//
// The likely choice comes first: the care opened last, then the rest that is
// not over, then care that has ended.
func listEngagementsForIdentity(ctx context.Context, tx *sql.Tx, identityUID string) ([]EngagementSummary, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT e.id, p.name, e.status, e.created_at, p.timezone, e.due_date::text, e.birth_outcome::text, e.kind,
		        co.given_name, co.preferred_name, co.family_name,
		        e.status <> 'completed' AND EXISTS (
		            SELECT 1 FROM portal_accounts pa
		             WHERE pa.identifier = $1 AND pa.last_engagement_id = e.id) AS is_last_opened
		 FROM engagements e
		 JOIN practices p ON p.id = e.practice_id
		 LEFT JOIN LATERAL support_person_care_of(e.id) co ON NOT EXISTS (
		     SELECT 1 FROM client_portal_users pu WHERE pu.client_id = e.client_id)
		 ORDER BY is_last_opened DESC, e.status = 'completed', e.created_at`,
		identityUID,
	)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("clientauth: list engagements: %w", err)
	}
	defer func() { _ = rows.Close() }()

	engagements := []EngagementSummary{}
	for rows.Next() {
		var e EngagementSummary
		var dueDate, birthOutcome *string
		var kind engagementkind.Kind
		var givenName, preferredName, familyName sql.NullString
		if err := rows.Scan(&e.EngagementID, &e.PracticeName, &e.Status, &e.CreatedAt, &e.PracticeTimezone, &dueDate, &birthOutcome, &kind,
			&givenName, &preferredName, &familyName, &e.IsLastOpened); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("clientauth: scan engagement row: %w", err)
		}
		// engagement.IsBabyStillExpected's rule, restated: that package
		// imports this one through idempotency, so it cannot be called here.
		if birthOutcome == nil {
			e.DueDate = dueDate
			e.Kind = &kind
		}
		if givenName.Valid {
			e.CareOf = personname.Full(givenName.String, preferredName.String, familyName.String)
		}
		engagements = append(engagements, e)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("clientauth: iterate engagement rows: %w", err)
	}
	return engagements, nil
}

// RememberOpened records engagementID as the care the caller's Portal Account
// opened last, the one SessionHandler marks. It writes nothing when that is
// already so, which is nearly every request.
func RememberOpened(ctx context.Context, tx *sql.Tx, engagementID string) error {
	identityUID, _ := IdentityUID(ctx)
	if _, err := tx.ExecContext(ctx,
		`UPDATE portal_accounts SET last_engagement_id = $2
		  WHERE identifier = $1 AND last_engagement_id IS DISTINCT FROM $2`,
		identityUID, engagementID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("clientauth: remember opened care: %w", err)
	}
	return nil
}
