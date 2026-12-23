package portalinvite

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/dbtx"
)

// RevokedAccessEnded is the Client's own access ending because the record
// became somebody else's (#4318).
const RevokedAccessEnded RevokeReason = "revoked: the client record changed to somebody else"

// Substituted is what a write of new name and email values would end:
// the logins that accepted access under other values, and the Engagements
// those logins read today.
type Substituted struct {
	Logins        []string
	EngagementIDs []string
}

// SubstitutedAccess reads what writing givenName, familyName and email onto
// clientIDs' record would end. Ask before the write: the database ends the
// access as part of it (clients_end_substituted_portal_access).
func SubstitutedAccess(ctx context.Context, tx *sql.Tx, clientIDs []string, givenName, familyName, email string) (Substituted, error) {
	const theirs = `FROM client_portal_users pu
	 WHERE pu.client_id = ANY($1::uuid[]) AND pu.state = 'accepted'
	   AND portal_identity_substituted(pu, $2, $3, $4)`
	logins, err := dbtx.Strings(ctx, tx, `SELECT DISTINCT pu.identity_uid `+theirs, clientIDs, givenName, familyName, email)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Substituted{}, fmt.Errorf("portalinvite: read substituted logins: %w", err)
	}
	engagementIDs, err := dbtx.Strings(ctx, tx,
		`SELECT id::text FROM engagements WHERE client_id IN (SELECT pu.client_id `+theirs+`) ORDER BY created_at`,
		clientIDs, givenName, familyName, email)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Substituted{}, fmt.Errorf("portalinvite: read substituted engagements: %w", err)
	}
	return Substituted{Logins: logins, EngagementIDs: engagementIDs}, nil
}
