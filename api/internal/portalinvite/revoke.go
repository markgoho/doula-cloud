package portalinvite

import (
	"context"
	"database/sql"
	"fmt"
)

// RevokeReason names why a pending invitation was stopped, written onto
// the dead-lettered outbox row. It is the only account anyone gets of
// why an invitation a Practice sent never arrived, so a caller states
// its own reason rather than inheriting another act's.
type RevokeReason string

const (
	// RevokedEmailChanged is an edit that changed clients.email.
	RevokedEmailChanged RevokeReason = "revoked: client email changed"
	// RevokedRecordMerged is a merge absorbing the record the invitation
	// named (#813). The invitation is not moved to the survivor -- it is
	// re-sendable, and the address it was sent to may not even be the
	// address the fold kept -- so it is stopped here and says so.
	RevokedRecordMerged RevokeReason = "revoked: client record merged into another"
	// RevokedByClient is a Client removing the Support Person they invited
	// (ADR-0083).
	RevokedByClient RevokeReason = "revoked: the client removed this person"
)

// RevokePending dead-letters any pending portal_invite_outbox row for
// clientID's client_portal_users row, so it never sends. Called by the
// client package inside the same transaction as an edit that changes
// clients.email (ADR-0017): ProcessPending reads the Client's address
// live at send (outbox.go:69), so a pending invite left in place would
// otherwise mail a live token to whatever address was just typed, with
// nobody having confirmed it belongs to the same recipient. A merge
// calls it for the same reason about the record it absorbs. A no-op if
// there is no pending row (no portal invite was ever sent, or the last
// one already sent/dead-lettered).
func RevokePending(ctx context.Context, tx *sql.Tx, clientID string, reason RevokeReason) error {
	if err := inviteOutbox.DeadLetterPending(ctx, tx,
		`SELECT o.id FROM portal_invite_outbox o
		 JOIN client_portal_users pu ON pu.id = o.client_portal_user_id
		 WHERE pu.client_id = $1 AND o.status = 'pending'
		 FOR UPDATE OF o`,
		string(reason), clientID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("portalinvite: revoke pending invite: %w", err)
	}
	return nil
}

// StopSupportInvite is RevokePending for the Support Person's invitation on
// one Engagement.
func StopSupportInvite(ctx context.Context, tx *sql.Tx, engagementID string, reason RevokeReason) error {
	return stopSupportInvites(ctx, tx, `sp.engagement_id = $1`, engagementID, reason)
}

// StopSupportInvites is StopSupportInvite for every Engagement of clientID's.
func StopSupportInvites(ctx context.Context, tx *sql.Tx, clientID string, reason RevokeReason) error {
	return stopSupportInvites(ctx, tx, `sp.engagement_id IN (SELECT id FROM engagements WHERE client_id = $1)`, clientID, reason)
}

func stopSupportInvites(ctx context.Context, tx *sql.Tx, where, id string, reason RevokeReason) error {
	if err := inviteOutbox.DeadLetterPending(ctx, tx,
		`SELECT o.id FROM portal_invite_outbox o
		 JOIN support_people sp ON sp.id = o.support_person_id
		 WHERE o.status = 'pending' AND `+where+`
		 FOR UPDATE OF o`,
		string(reason), id,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("portalinvite: stop support person invite: %w", err)
	}
	return nil
}
