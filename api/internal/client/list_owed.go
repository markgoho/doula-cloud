package client

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/overdue"
	"doula-cloud/api/internal/staffauth"
)

const owedTotalsQueryTemplate = `SELECT ge.client_id, gi.amount_cents, gi.due_at` + owedInvoicesFrom + `
	 WHERE ge.client_id IN (%s) AND ` + owedInvoicesWhere

// owedTally adds up open Invoices: what is owed, the part of it that is late,
// and how late the oldest of that part is. The Clients list and the Client
// record both count with it, so the late amount beside the days is one figure
// on both (#4600).
type owedTally struct {
	cents, overdueCents int64
	count, oldestDays   int
}

// add counts one Invoice and returns how many days late it is, 0 when it is not.
func (o *owedTally) add(cents int64, dueAt, now time.Time, zone *time.Location) int {
	late := overdue.Days(string(invoicestatus.Open), false, dueAt, now, zone)
	o.cents += cents
	o.count++
	if late > 0 {
		o.overdueCents += cents
		o.oldestDays = max(o.oldestDays, late)
	}
	return late
}

// attachOwedTotals fills OwedCents, OverdueCents and OwedInvoiceCount for every row of list
// in one query keyed on the page's Client ids (#2874): what the Client owes in
// all, by the same Invoices the owed order sorts by (owedInvoicesFrom). A
// contractor Doula is never told money (ADR-0008), so her rows carry neither.
// Each row also carries how late the oldest of those Invoices is, counted by
// overdue.Days in zone at the request's instant, the rule the overdue order's
// key (overdueJoinTemplate) is cut by.
func attachOwedTotals(ctx context.Context, tx *sql.Tx, list []ListItem, reader staffauth.Reader, zone *time.Location) error {
	if len(list) == 0 || reader.IsAmbientContractor() {
		return nil
	}
	placeholders := make([]string, len(list))
	args := make([]any, len(list))
	for i, item := range list {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args[i] = item.ClientID
	}
	query := fmt.Sprintf(owedTotalsQueryTemplate, strings.Join(placeholders, ", ")) //nolint:gosec // the one interpolated value is numeric placeholder indices this function computed; the Client ids ride args as bind parameters
	rows, err := tx.QueryContext(ctx, query, args...)                               //nolint:gosec // query is the template above with placeholder indices only
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: owed totals: %w", err)
	}
	defer func() { _ = rows.Close() }()

	now := clock.Now(ctx)
	byClient := map[string]*owedTally{}
	for _, item := range list {
		byClient[item.ClientID] = &owedTally{}
	}
	for rows.Next() {
		var clientID string
		var cents int64
		var dueAt time.Time
		if err := rows.Scan(&clientID, &cents, &dueAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("client: scan owed totals: %w", err)
		}
		byClient[clientID].add(cents, dueAt, now, zone)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("client: iterate owed totals: %w", err)
	}
	for i := range list {
		o := byClient[list[i].ClientID]
		list[i].OwedCents = &o.cents
		list[i].OverdueCents = &o.overdueCents
		list[i].OwedInvoiceCount = &o.count
		list[i].OldestOverdueDays = &o.oldestDays
	}
	return nil
}
