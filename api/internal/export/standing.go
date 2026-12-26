package export

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"doula-cloud/api/internal/activity"
)

// Latest is a Practice's most recent whole export: the Activity row that
// records it, and whether the archive still holds everything there is.
// ActivityID is empty when the Practice has never been exported.
type Latest struct {
	ActivityID string
	// IsCurrent is false once anything the archive would carry has changed.
	IsCurrent bool
}

// readsNotChanges are the Practice's Activity rows that record a look or a
// refusal and leave every record as it was, so none of them makes an archive
// out of date. Deletion's own request and restore are here too: a restored
// Practice was locked for the whole time between them.
var readsNotChanges = []string{
	actionPracticeDataExported,
	string(activity.ActionInvoicesExported),
	string(activity.ActionClientsExported),
	string(activity.ActionContractsExported),
	string(activity.ActionInvoiceReceiptDownloaded),
	string(activity.ActionInvoicePDFDownloaded),
	string(activity.ActionSuperbillDownloaded),
	string(activity.ActionSecondFactorRefused),
	string(activity.ActionSessionsEnded),
	string(activity.ActionPracticeDeletionRequested),
	string(activity.ActionPracticeDeletionRestored),
}

// changedSinceQuery asks Activity first, since almost every change writes a
// row there, and then each exported record that is its own history and
// writes none.
const changedSinceQuery = `SELECT
	EXISTS (SELECT 1 FROM activity WHERE practice_id = $1 AND created_at > $2 AND action <> ALL ($3::text[]))
	OR EXISTS (SELECT 1 FROM messages m JOIN engagements e ON e.id = m.engagement_id WHERE e.practice_id = $1 AND m.created_at > $2)
	OR EXISTS (SELECT 1 FROM credit_ledger WHERE practice_id = $1 AND created_at > $2)
	OR EXISTS (SELECT 1 FROM engagement_requests WHERE practice_id = $1 AND (requested_at > $2 OR decided_at > $2))
	OR EXISTS (SELECT 1 FROM staff_work_state_events w JOIN practice_memberships pm ON pm.staff_id = w.staff_id
	            WHERE pm.practice_id = $1 AND w.created_at > $2)`

// ReadLatest answers what Practice Deletion asks before it starts (ADR-0031):
// is there an archive that nothing has changed since.
//
// The Activity row is written before the files are sent, so it proves the
// archive was made and not that the last byte arrived. A download cut short
// fails in the browser, where the Owner sees it.
func ReadLatest(ctx context.Context, tx *sql.Tx, practiceID string) (Latest, error) {
	var out Latest
	var at sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT id::text, created_at FROM activity
		  WHERE practice_id = $1 AND action = $2
		  ORDER BY created_at DESC, id DESC LIMIT 1`,
		practiceID, actionPracticeDataExported,
	).Scan(&out.ActivityID, &at)
	if errors.Is(err, sql.ErrNoRows) {
		return Latest{}, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Latest{}, fmt.Errorf("export: read latest: %w", err)
	}
	var changed bool
	if err := tx.QueryRowContext(ctx, changedSinceQuery, practiceID, at.Time, readsNotChanges).Scan(&changed); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Latest{}, fmt.Errorf("export: changed since latest: %w", err)
	}
	out.IsCurrent = !changed
	return out, nil
}
