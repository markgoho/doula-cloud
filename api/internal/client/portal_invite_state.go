package client

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/portalinvite"
)

// PortalInviteState is one Client's portal-invite state -- the same
// facts ListItem carries (PortalInviteStatus, PortalInviteDelivery,
// EmailSuppressed), plus whether the Client has an email address on file
// at all, fetched for exactly one Client rather than a page of them
// (#255). Any caller that needs one Client's portal state --
// engagement.DetailHandler's Contract section readout,
// contracts.PostSendContractHandler's send precondition -- calls
// FetchPortalInviteState rather than re-deriving it, so a Client reads
// the same way at both the Clients list and every other caller.
type PortalInviteState struct {
	// Access is portalinvite.Derive's answer: nil when the Client has
	// never been invited.
	Access *portalinvite.Access
	// EmailSuppressed mirrors ListItem.EmailSuppressed: whether the
	// Client's address is currently suppressed (#785, ADR-0029).
	EmailSuppressed bool
	// HasEmail is whether the Client has an email address on file at
	// all -- distinct from EmailSuppressed, which only applies once
	// there is an address to suppress. A Client with no address cannot
	// be invited to the portal at all, whatever her Access says.
	HasEmail bool
}

// PortalInviteDates are the days a Client's portal invite reached each
// stage: when the last email went out, when she accepted, and when a live
// invite stops being redeemable. Each is absent until it happened. Nil on
// the wire for a Client never invited.
type PortalInviteDates struct {
	SentAt     *time.Time `json:"sentAt,omitempty"`
	AcceptedAt *time.Time `json:"acceptedAt,omitempty"`
	ExpiresAt  *time.Time `json:"expiresAt,omitempty"`
}

const portalInviteDatesQuery = `
	SELECT pu.invite_token_expires_at,
	       (SELECT max(o.sent_at) FROM portal_invite_outbox o WHERE o.client_portal_user_id = pu.id),
	       (SELECT max(a.created_at) FROM activity a
	          JOIN engagements e ON e.id = a.subject_id
	         WHERE a.practice_id = c.practice_id AND a.subject_kind = $2 AND e.client_id = c.id
	           AND a.action IN ($3, $4))
	FROM clients c` + portalinvite.HerAccessJoin + `
	WHERE c.id = $1 AND pu.id IS NOT NULL`

// ReadPortalInviteDates reads the days of clientID's portal invite, from the
// same row of hers FetchPortalInviteState reads; nil when she was never
// invited. Her acceptance is the Portal Account provisioned or linked on one
// of her Engagements, the only place it is recorded.
func ReadPortalInviteDates(ctx context.Context, tx *sql.Tx, clientID string) (*PortalInviteDates, error) {
	var expires, sent, accepted sql.NullTime
	err := tx.QueryRowContext(ctx, portalInviteDatesQuery, clientID,
		activity.SubjectEngagement, string(activity.ActionPortalAccountProvisioned), string(activity.ActionPortalAccountLinked),
	).Scan(&expires, &sent, &accepted)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil //nolint:nilnil // never invited is this function's real answer
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read portal invite dates: %w", err)
	}
	return &PortalInviteDates{SentAt: nullTimePtr(sent), AcceptedAt: nullTimePtr(accepted), ExpiresAt: nullTimePtr(expires)}, nil
}

// FetchPortalInviteState reads clientID's current portal-invite state,
// the single-Client counterpart of the batched query ListHandler runs
// for a whole page, through the same portalinvite.HerAccessJoin and
// portalinvite.Derive. Returns sql.ErrNoRows (wrapped) if clientID does
// not exist -- callers are expected to have already confirmed the Client
// exists (an Engagement's own client_id, resolved by the caller's own
// scoped read), so that case is never the ordinary "never invited" one.
func FetchPortalInviteState(ctx context.Context, tx *sql.Tx, clientID string) (PortalInviteState, error) {
	var stored, delivery sql.NullString
	var expiresAt sql.NullTime
	var emailSuppressed, hasEmail bool
	err := tx.QueryRowContext(ctx,
		`SELECT `+portalinvite.HerAccessColumns+`, `+emailSuppressedExpr+`, c.email IS NOT NULL
		 FROM clients c`+portalinvite.HerAccessJoin+`
		 WHERE c.id = $1`,
		clientID,
	).Scan(&stored, &expiresAt, &delivery, &emailSuppressed, &hasEmail)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return PortalInviteState{}, fmt.Errorf("client: fetch portal invite state: %w", err)
	}
	return PortalInviteState{
		Access:          portalinvite.Derive(stored, expiresAt, delivery, clock.Now(ctx)),
		EmailSuppressed: emailSuppressed,
		HasEmail:        hasEmail,
	}, nil
}
