package payments

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/invoicestatus"
)

const voidedStampsQuery = `SELECT a.diff->>'` + activity.DiffKeyInvoiceID + `', a.created_at, COALESCE(s.name, $5)
	   FROM activity a
	   LEFT JOIN staff s ON s.id = a.actor_staff_id AND s.deleted_at IS NULL
	  WHERE a.practice_id = $1 AND a.subject_kind = $2 AND a.subject_id = ANY($3::uuid[]) AND a.action = $4
	    AND a.diff->>'` + activity.DiffKeyInvoiceID + `' = ANY($6::text[])`

// voidedRow is an Invoice as setVoidedStamps reads it: where its stamp goes,
// and the Engagement its void is recorded on.
type voidedRow struct {
	engagementID, invoiceID, status string
	voided                          **activitypage.Stamp
}

// setVoidedStamps says who voided each void Invoice of a page and when, in
// one read of the Activity entries, and none where the page has no void one.
func setVoidedStamps(ctx context.Context, tx *sql.Tx, practiceID string, page []voidedRow) error {
	stamps := map[string]**activitypage.Stamp{}
	var engagementIDs, invoiceIDs []string
	for _, row := range page {
		if row.status == string(invoicestatus.Void) {
			stamps[row.invoiceID] = row.voided
			engagementIDs = append(engagementIDs, row.engagementID)
			invoiceIDs = append(invoiceIDs, row.invoiceID)
		}
	}
	if len(invoiceIDs) == 0 {
		return nil
	}
	rows, err := tx.QueryContext(ctx, voidedStampsQuery, voidedStampsArgs(practiceID, engagementIDs, invoiceIDs)...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: read voided stamps: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var invoiceID string
		var stamp activitypage.Stamp
		if err := rows.Scan(&invoiceID, &stamp.At, &stamp.By); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("payments: scan voided stamp: %w", err)
		}
		*stamps[invoiceID] = &stamp
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("payments: iterate voided stamps: %w", err)
	}
	return nil
}

func voidedStampsArgs(practiceID string, engagementIDs, invoiceIDs []string) []any {
	return []any{practiceID, activity.SubjectEngagement, engagementIDs, string(activity.ActionInvoiceVoided), activity.DepartedStaffName, invoiceIDs}
}
