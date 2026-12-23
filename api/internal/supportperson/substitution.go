package supportperson

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/portalinvite"
)

// EndForSubstitution ends every Support Person on engagementIDs, because the
// Client who let them in no longer reaches that care (#4318). It returns the
// Engagements it ended somebody's access on.
func EndForSubstitution(ctx context.Context, tx *sql.Tx, engagementIDs []string, now time.Time) ([]string, error) {
	const theirs = `engagement_id = ANY($1::uuid[]) AND state <> 'removed'`
	logins, err := dbtx.Strings(ctx, tx, `SELECT DISTINCT identity_uid FROM support_people WHERE identity_uid IS NOT NULL AND `+theirs, engagementIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("supportperson: read logins: %w", err)
	}
	for _, engagementID := range engagementIDs {
		if err := portalinvite.StopSupportInvite(ctx, tx, engagementID, portalinvite.RevokedAccessEnded); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, fmt.Errorf("supportperson: stop invite: %w", err)
		}
	}
	ended, err := dbtx.Strings(ctx, tx,
		`UPDATE support_people
		    SET state = 'removed', email = NULL, identity_uid = NULL, invite_token = NULL, invite_token_expires_at = NULL,
		        removed_at = $2, removed_by = 'substitution'
		  WHERE `+theirs+` RETURNING engagement_id::text`, engagementIDs, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("supportperson: end for substitution: %w", err)
	}
	for _, login := range logins {
		if err := release(ctx, tx, login); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
	}
	return ended, nil
}
