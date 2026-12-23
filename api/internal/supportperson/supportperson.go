// Package supportperson is ADR-0083's second way into the portal: the one
// other person a Client gives access to an Engagement, how that person
// joins, and how the access ends. What they may read once in is not here: it
// is each portal route's own declaration (clientauth.OpenToSupportPerson).
package supportperson

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/portalinvite"
)

// State is where one Support Person's access stands. Expired is derived from
// an invited row's own expiry and never stored.
type State string

// The states a reader is told. A removed row is never read back as a state:
// the Engagement then has no Support Person.
const (
	StateInvited  State = "invited"
	StateExpired  State = "expired"
	StateAccepted State = "accepted"
)

// inviteLifetime is a Client's own invitation's (portalinvite), so the two
// links a family is sent last as long as each other.
const inviteLifetime = 7 * 24 * time.Hour

// ErasedName is what a Support Person's name becomes on Erasure. The column
// is NOT NULL, because a Message must always have a name to show.
const ErasedName = "Erased person"

// Person is the Client's own view of their Support Person.
type Person struct {
	Name         string     `json:"name"`
	Email        string     `json:"email"`
	State        State      `json:"state"`
	SeesMessages bool       `json:"seesMessages"`
	InvitedAt    time.Time  `json:"invitedAt"`
	ExpiresAt    *time.Time `json:"expiresAt,omitempty"`
	AcceptedAt   *time.Time `json:"acceptedAt,omitempty"`
	// Undelivered says the invitation's email did not reach the address.
	Undelivered bool `json:"undelivered,omitzero"`
}

// StaffView is what a Practice sees: that a second person has access, never
// their address, which the Client gave DoulaCloud and not the Practice.
type StaffView struct {
	Name         string `json:"name"`
	State        State  `json:"state"`
	SeesMessages bool   `json:"seesMessages"`
}

func stateAt(stored string, expiresAt sql.NullTime, now time.Time) State {
	if State(stored) == StateInvited && portalinvite.TokenExpired(expiresAt, now) {
		return StateExpired
	}
	return State(stored)
}

// ForStaff reads the Support Person on engagementID, nil where there is none.
func ForStaff(ctx context.Context, tx *sql.Tx, engagementID string) (*StaffView, error) {
	var v StaffView
	var stored string
	var expiresAt sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT name, state::text, sees_messages, invite_token_expires_at
		   FROM support_people WHERE engagement_id = $1 AND state <> 'removed'`, engagementID,
	).Scan(&v.Name, &stored, &v.SeesMessages, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil //nolint:nilnil // nobody else has access is an answer, not a failure
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("supportperson: read for staff: %w", err)
	}
	v.State = stateAt(stored, expiresAt, clock.Now(ctx))
	return &v, nil
}

func read(ctx context.Context, tx *sql.Tx, engagementID string) (*Person, error) {
	var p Person
	var stored string
	var expiresAt, acceptedAt sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT sp.name, sp.email, sp.state::text, sp.sees_messages, sp.invited_at, sp.invite_token_expires_at, sp.accepted_at,
		        sp.state = 'invited' AND COALESCE((
		            SELECT o.status::text IN ('bounced', 'dead_lettered') FROM portal_invite_outbox o
		             WHERE o.support_person_id = sp.id ORDER BY o.created_at DESC LIMIT 1), false)
		   FROM support_people sp WHERE sp.engagement_id = $1 AND sp.state <> 'removed'`, engagementID,
	).Scan(&p.Name, &p.Email, &stored, &p.SeesMessages, &p.InvitedAt, &expiresAt, &acceptedAt, &p.Undelivered)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil //nolint:nilnil // nobody else has access is an answer, not a failure
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("supportperson: read: %w", err)
	}
	p.State = stateAt(stored, expiresAt, clock.Now(ctx))
	if expiresAt.Valid {
		p.ExpiresAt = &expiresAt.Time
	}
	if acceptedAt.Valid {
		p.AcceptedAt = &acceptedAt.Time
	}
	return &p, nil
}

// release ends every session of a login that now reaches nothing, and deletes
// it. A login still used elsewhere is left alone: the access it had here is
// already gone from the row every request reads.
func release(ctx context.Context, tx *sql.Tx, identityUID string) error {
	var gone bool
	if err := tx.QueryRowContext(ctx, `SELECT release_unreached_portal_account($1)`, identityUID).Scan(&gone); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("supportperson: release login: %w", err)
	}
	if !gone {
		return nil
	}
	if err := authn.EndAllSessions(ctx, tx, identityUID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("supportperson: end sessions: %w", err)
	}
	return nil
}

// EndForErasure ends and redacts every Support Person there has ever been on
// clientID's Engagements, and reports how many. Their names go with the
// Client's record; a Message they wrote stays, as the Client's do.
func EndForErasure(ctx context.Context, tx *sql.Tx, clientID string, now time.Time) (int, error) {
	const theirs = `engagement_id IN (SELECT id FROM engagements WHERE client_id = $1)`
	logins, err := dbtx.Strings(ctx, tx, `SELECT DISTINCT identity_uid FROM support_people WHERE identity_uid IS NOT NULL AND `+theirs, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("supportperson: read logins: %w", err)
	}
	if err := portalinvite.StopSupportInvites(ctx, tx, clientID, portalinvite.RevokedClientErased); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("supportperson: stop invites: %w", err)
	}
	ended, err := dbtx.Strings(ctx, tx,
		`UPDATE support_people
		    SET state = 'removed', name = $2, email = NULL, identity_uid = NULL, invite_token = NULL, invite_token_expires_at = NULL,
		        removed_at = COALESCE(removed_at, $3), removed_by = COALESCE(removed_by, 'erasure')
		  WHERE `+theirs+` RETURNING id::text`, clientID, ErasedName, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("supportperson: redact: %w", err)
	}
	for _, login := range logins {
		if err := release(ctx, tx, login); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return 0, err
		}
	}
	return len(ended), nil
}

// Ended is one access a merge ended, and the Engagement it was on.
type Ended struct {
	EngagementID, ID string
}

// EndForMerge ends access that a merge has made pointless: a login that is
// now the surviving Client's own, on that Client's own Engagement. It returns
// what it ended. Everyone else's access moved with the Engagement and stands.
func EndForMerge(ctx context.Context, tx *sql.Tx, survivorID string, now time.Time) ([]Ended, error) {
	ended, err := dbtx.Strings(ctx, tx,
		`UPDATE support_people sp
		    SET state = 'removed', email = NULL, identity_uid = NULL, removed_at = $2, removed_by = 'merge'
		   FROM engagements e
		  WHERE e.id = sp.engagement_id AND e.client_id = $1 AND sp.state = 'accepted'
		    AND EXISTS (SELECT 1 FROM client_portal_users pu WHERE pu.client_id = $1 AND pu.identity_uid = sp.identity_uid)
		 RETURNING sp.engagement_id::text || ' ' || sp.id::text`, survivorID, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("supportperson: end for merge: %w", err)
	}
	out := make([]Ended, len(ended))
	for i, pair := range ended {
		out[i].EngagementID, out[i].ID, _ = strings.Cut(pair, " ")
	}
	return out, nil
}
