package payments

import (
	"context"
	"database/sql"
	"fmt"
	"maps"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/paymentstanding"
)

// InvoiceStamps is who did what to an Invoice and when, as both Staff
// reads carry it (#4462, #4515): only what the Invoice stands on now. Never on
// a contractor's row, whose Activity leaves all of these out, nor the Client's.
type InvoiceStamps struct {
	// Sent is on every Invoice: a Staff member raises each one, and raising
	// it sends it (#4606).
	Sent            *activitypage.Stamp `json:"sent,omitempty"`
	Voided          *activitypage.Stamp `json:"voided,omitempty"`
	WrittenOff      *activitypage.Stamp `json:"writtenOff,omitempty"`
	PaymentRecorded *activitypage.Stamp `json:"paymentRecorded,omitempty"`
	// PaymentReversed is on an Invoice a reversal returned to open.
	PaymentReversed *activitypage.Stamp `json:"paymentReversed,omitempty"`
	// Refunds is oldest first, less any that failed. By is empty on one made
	// in the Practice's own Stripe Dashboard.
	Refunds []activitypage.Stamp `json:"refunds,omitempty"`
	// RefundFailed is the last Refund that failed, until another is made
	// after it (#1410).
	RefundFailed *activitypage.Stamp `json:"refundFailed,omitempty"`
	// refundIDs is the Refund behind each of Refunds.
	refundIDs []string
	// reopened is reopenedColumn's.
	reopened bool
}

const reopenedColumn = paymentstanding.ReopenedExpr + ` AS reopened`

// stampOf is where each act's stamp goes. A row's entries are read oldest
// first, so the newest of one act is the one kept.
var stampOf = map[activity.EngagementAction]func(s *InvoiceStamps, at activitypage.Stamp, refundID string){
	activity.ActionInvoiceRaised:     func(s *InvoiceStamps, at activitypage.Stamp, _ string) { s.Sent = &at },
	activity.ActionInvoiceVoided:     func(s *InvoiceStamps, at activitypage.Stamp, _ string) { s.Voided = &at },
	activity.ActionInvoiceWrittenOff: func(s *InvoiceStamps, at activitypage.Stamp, _ string) { s.WrittenOff = &at },
	activity.ActionPaymentRecorded:   func(s *InvoiceStamps, at activitypage.Stamp, _ string) { s.PaymentRecorded = &at },
	activity.ActionPaymentReversed:   func(s *InvoiceStamps, at activitypage.Stamp, _ string) { s.PaymentReversed = &at },
	activity.ActionPaymentRefunded: func(s *InvoiceStamps, at activitypage.Stamp, refundID string) {
		s.Refunds, s.refundIDs, s.RefundFailed = append(s.Refunds, at), append(s.refundIDs, refundID), nil
	},
	activity.ActionPaymentRefundFailed: func(s *InvoiceStamps, at activitypage.Stamp, refundID string) {
		if i := slices.Index(s.refundIDs, refundID); i >= 0 {
			s.Refunds, s.refundIDs = slices.Delete(s.Refunds, i, i+1), slices.Delete(s.refundIDs, i, i+1)
		}
		s.RefundFailed = &at
	},
}

// A Refund first heard of by its failure has both entries at one instant, so
// the failure sorts after it.
const invoiceStampsQuery = `SELECT a.diff->>'` + activity.DiffKeyInvoiceID + `', a.action, a.created_at,
	       CASE WHEN a.actor_kind::text = $7 THEN COALESCE(s.name, $5) ELSE '' END,
	       COALESCE(a.diff->>'` + diffKeyRefundID + `', '')
	   FROM activity a
	   LEFT JOIN staff s ON s.id = a.actor_staff_id AND s.deleted_at IS NULL
	  WHERE a.practice_id = $1 AND a.subject_kind = $2 AND a.subject_id = ANY($3::uuid[]) AND a.action = ANY($4::text[])
	    AND a.diff->>'` + activity.DiffKeyInvoiceID + `' = ANY($6::text[])
	  ORDER BY a.created_at, a.action = '` + string(activity.ActionPaymentRefundFailed) + `', a.id`

func invoiceStampsArgs(practiceID string, engagementIDs, invoiceIDs []string) []any {
	return []any{practiceID, activity.SubjectEngagement, engagementIDs, slices.Collect(maps.Keys(stampOf)), activity.DepartedStaffName, invoiceIDs, string(activity.ActorStaff)}
}

// stampedRow is an Invoice as setInvoiceStamps reads it: the Engagement its
// Activity is recorded on, where its stamps go, and which it stands on.
type stampedRow struct {
	engagementID, invoiceID string
	stamps                  *InvoiceStamps
	stands                  []activity.EngagementAction
}

func (s *InvoiceStamps) row(engagementID, invoiceID, status string, paidWith ActivePaymentKind, refundedCents int64) stampedRow {
	row := stampedRow{
		engagementID: engagementID, invoiceID: invoiceID, stamps: s,
		stands: []activity.EngagementAction{activity.ActionInvoiceRaised},
	}
	switch {
	case status == string(invoicestatus.Void):
		row.stands = append(row.stands, activity.ActionInvoiceVoided)
	case status == string(invoicestatus.Uncollectible):
		row.stands = append(row.stands, activity.ActionInvoiceWrittenOff)
	case s.reopened:
		row.stands = append(row.stands, activity.ActionPaymentReversed)
	}
	if paidWith == paymentKindManual {
		row.stands = append(row.stands, activity.ActionPaymentRecorded)
	}
	// A card Payment with nothing returned may have a Refund that failed.
	if refundedCents > 0 || paidWith == paymentKindStripe {
		row.stands = append(row.stands, activity.ActionPaymentRefunded, activity.ActionPaymentRefundFailed)
	}
	return row
}

// setInvoiceStamps fills in a page's stamps in one read of the Activity
// entries, and none for an empty page.
func setInvoiceStamps(ctx context.Context, tx *sql.Tx, practiceID string, page []stampedRow) error {
	byInvoice := map[string]stampedRow{}
	var engagementIDs, invoiceIDs []string
	for _, row := range page {
		byInvoice[row.invoiceID] = row
		engagementIDs = append(engagementIDs, row.engagementID)
		invoiceIDs = append(invoiceIDs, row.invoiceID)
	}
	if len(invoiceIDs) == 0 {
		return nil
	}
	rows, err := tx.QueryContext(ctx, invoiceStampsQuery, invoiceStampsArgs(practiceID, engagementIDs, invoiceIDs)...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: read invoice stamps: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var invoiceID, refundID string
		var action activity.EngagementAction
		var stamp activitypage.Stamp
		if err := rows.Scan(&invoiceID, &action, &stamp.At, &stamp.By, &refundID); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("payments: scan invoice stamp: %w", err)
		}
		if row := byInvoice[invoiceID]; slices.Contains(row.stands, action) {
			stampOf[action](row.stamps, stamp, refundID)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("payments: iterate invoice stamps: %w", err)
	}
	return nil
}
