package payments

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/staffauth"
)

// invoiceDoulas is the groups of Staff ids an Invoices read is narrowed to
// (#3763): an Invoice is in when, in every group, any one of them holds the
// care it bills for. Empty is the whole book.
type invoiceDoulas [][]string

// newInvoiceDoulas reads ?doula= and ?mine=true, the Contracts list's own
// two, writing the 400 itself for a doula that is not an id. Neither can
// widen the read: each only ever adds a condition.
func newInvoiceDoulas(w http.ResponseWriter, c staffauth.Call, doula string, mine bool) (invoiceDoulas, bool) {
	ids, ok := client.DoulasParam(w, doula)
	if !ok {
		return nil, false
	}
	var out invoiceDoulas
	if mine {
		out = append(out, []string{c.StaffID})
	}
	if ids != nil {
		out = append(out, ids)
	}
	return out, true
}

// clause is the narrowing on the Invoices aliased invoice, ANDed onto a
// query whose $1 is the Practice, with each group bound by bind.
func (d invoiceDoulas) clause(invoice string, bind func(ids []string) int) string {
	var out strings.Builder
	for _, ids := range d {
		fmt.Fprintf(&out, ` AND %s.contract_id IN (
			SELECT dc.id FROM engagement_attachments ea
			  JOIN engagements e ON e.id = ea.engagement_id
			  JOIN contracts dc ON dc.engagement_id = e.id
			 WHERE e.practice_id = $1 AND ea.staff_id = ANY($%d::uuid[]) AND `+client.CareDoulaExpr+`)`, invoice, bind(ids))
	}
	return out.String()
}

const invoiceDoulasQuery = `SELECT DISTINCT ea.engagement_id, ea.staff_id, COALESCE(s.name, $3), s.last_name, s.first_name
	   FROM engagement_attachments ea
	   JOIN engagements e ON e.id = ea.engagement_id
	   LEFT JOIN staff s ON s.id = ea.staff_id
	  WHERE e.practice_id = $1 AND ea.engagement_id = ANY($2::uuid[]) AND ` + client.CareDoulaExpr + `
	  ORDER BY s.last_name, s.first_name, ea.staff_id`

// setInvoiceDoulas names the Doulas on each row's care, for the whole page
// in one read. A Doula whose staff row the reader can no longer reach is
// activity.DepartedStaffName, as on the Engagement record.
func setInvoiceDoulas(ctx context.Context, tx *sql.Tx, practiceID string, items []PracticeInvoiceView) error {
	if len(items) == 0 {
		return nil
	}
	engagements := make([]string, len(items))
	for i := range items {
		engagements[i] = items[i].EngagementID
	}
	rows, err := tx.QueryContext(ctx, invoiceDoulasQuery,
		practiceID, engagements, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: read invoice doulas: %w", err)
	}
	defer func() { _ = rows.Close() }()

	type doulas struct{ ids, names []string }
	held := map[string]doulas{}
	for rows.Next() {
		var engagementID, staffID, name string
		var last, first sql.NullString
		if err := rows.Scan(&engagementID, &staffID, &name, &last, &first); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("payments: scan invoice doula: %w", err)
		}
		d := held[engagementID]
		held[engagementID] = doulas{ids: append(d.ids, staffID), names: append(d.names, name)}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("payments: iterate invoice doulas: %w", err)
	}
	for i := range items {
		d := held[items[i].EngagementID]
		items[i].DoulaIDs, items[i].DoulaNames = d.ids, d.names
	}
	return nil
}
