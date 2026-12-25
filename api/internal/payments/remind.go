package payments

import (
	"context"
	"database/sql"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/reminder"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// The refusals only a reminder about an Invoice has; reminder.Reach has the
// ones every reminder shares.
const (
	msgRemindNotOpen      = "This Invoice isn't open, so there is nothing to remind the Client about."
	msgRemindBeingPaid    = "A payment on this Invoice is on its way, so there is nothing to remind the Client about."
	msgRemindEmailedToday = "This Client was already emailed about an Invoice today. You can send a reminder tomorrow."
	msgRemindOnItsWay     = "A reminder for this Invoice is already on its way."
)

// InvoiceReminder is the latest reminder a Staff member asked for: who, when,
// and what became of the mail.
type InvoiceReminder struct {
	At       time.Time         `json:"at"`
	By       string            `json:"by"`
	Delivery reminder.Delivery `json:"delivery"`
}

// InvoiceReminding is what both Staff reads of an open Invoice say about
// reminding its Client (#3299), and is empty on any other. PostRemindInvoiceHandler
// asks the same rule, so a screen offers a reminder exactly where one would go.
type InvoiceReminding struct {
	Reminded  *InvoiceReminder `json:"reminded,omitzero"`
	CanRemind bool             `json:"canRemind,omitzero"`
	// CanRemindOn is the Practice-zone day a reminder can go, set when the
	// only thing in the way is today's mail.
	CanRemindOn string `json:"canRemindOn,omitempty"`
	// RemindWithheld is why a reminder can't go. An Invoice with a payment on
	// its way has none: PaymentProcessing already says it.
	RemindWithheld reminder.Withheld `json:"remindWithheld,omitempty"`

	refusal string
}

// PostRemindInvoiceHandler emails the Client of an open Invoice that it is
// still to pay (#3299), whether or not it is overdue, and records
// invoice_reminded in the Staff member's name. Whether the mail arrived is
// the outbox row's, which both Invoice reads carry.
//
// A Client is asked to pay by email at most once in a Practice day, across
// all of the Client's Invoices, counting the mail that announces a new one:
// a second is refused 409 and writes nothing. The check and the write sit
// behind one lock per Client, so two people pressing at once cannot both
// pass.
func PostRemindInvoiceHandler(enq tasknudge.Enqueuer) apierr.Endpoint[InvoiceReminding] {
	return staffauth.HandlerOf(func(w apierr.Reply[InvoiceReminding], r *http.Request, c staffauth.Call) {
		ctx, invoiceID := r.Context(), c.ID("invoiceId")
		status, _, billingMode, engagementID, ok := requireInvoiceAtPractice(w, r, c.Tx, c.PracticeID, invoiceID)
		if !ok {
			return
		}
		if ok, refusal := TransitionRemind.Check(status, billingMode); !ok {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refusal, nil)
			return
		}
		zone, err := practicetimezone.Load(ctx, c.Tx, c.PracticeID)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		rule, err := lockedReminding(ctx, c.Tx, engagementID, invoiceID, zone)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !rule.CanRemind {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, rule.refusal, nil)
			return
		}
		if !recordEngagementActivity(w, r, c, engagementID, invoiceID, activity.ActionInvoiceReminded, nil) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		if err := invoicenotice.QueueReminder(ctx, c.Tx, c.PracticeID, invoiceID, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		tasknudge.Register(ctx, tasknudge.Fire(enq, tasknudge.InvoiceNotice))

		after, err := remindingOf(ctx, c.Tx, invoiceID, zone)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, after)
	}, staffauth.PathID("Invoice", "invoiceId"))
}

// lockedReminding is remindingOf behind a transaction-scoped lock keyed on
// the Client, so a second request waits for this one to commit and then sees
// its queued mail.
func lockedReminding(ctx context.Context, tx *sql.Tx, engagementID, invoiceID string, zone *time.Location) (InvoiceReminding, error) {
	if _, err := tx.ExecContext(ctx,
		`SELECT pg_advisory_xact_lock(hashtextextended('invoice-remind:' || client_id::text, 0)) FROM engagements WHERE id = $1`, engagementID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return InvoiceReminding{}, fmt.Errorf("payments: lock client for reminder: %w", err)
	}
	return remindingOf(ctx, tx, invoiceID, zone)
}

func remindingOf(ctx context.Context, tx *sql.Tx, invoiceID string, zone *time.Location) (InvoiceReminding, error) {
	var out InvoiceReminding
	err := setInvoiceReminding(ctx, tx, map[string]*InvoiceReminding{invoiceID: &out}, zone)
	return out, err
}

// remindTarget is one open Invoice as the rule reads it.
type remindTarget struct {
	invoiceID, clientID string
	isBeingPaid         bool
}

// listedReminding keys each listed Invoice's InvoiceReminding by its id, for
// setInvoiceReminding to fill in.
func listedReminding[T any](items []T, of func(*T) (invoiceID string, reminding *InvoiceReminding)) map[string]*InvoiceReminding {
	page := make(map[string]*InvoiceReminding, len(items))
	for i := range items {
		id, reminding := of(&items[i])
		page[id] = reminding
	}
	return page
}

// setInvoiceReminding fills in the open Invoices among page, keyed by Invoice
// id: the last reminder, and whether another can go. One is withheld, in this
// order, while a payment is on its way, from a Client it can't reach, from
// one already emailed about an Invoice today, and while an earlier one is
// still queued.
func setInvoiceReminding(ctx context.Context, tx *sql.Tx, page map[string]*InvoiceReminding, zone *time.Location) error {
	targets, err := readRemindTargets(ctx, tx, page)
	if err != nil || len(targets) == 0 {
		return err
	}
	clientIDs := make([]string, len(targets))
	for i, t := range targets {
		clientIDs[i] = t.clientID
	}
	now := clock.Now(ctx)
	today := practicetimezone.DayOf(now, zone)
	reached, err := reminder.ClientsReach(ctx, tx, clientIDs, now, clientstanding.ActRemindInvoice.Check)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: %w", err)
	}
	emailed, err := clientsAskedToPaySince(ctx, tx, clientIDs, today.Start(zone))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for _, t := range targets {
		out := page[t.invoiceID]
		reach := reached[t.clientID]
		switch {
		case t.isBeingPaid:
			out.refusal = msgRemindBeingPaid
		case reach.Withheld != "":
			out.RemindWithheld, out.refusal = reach.Withheld, reach.Refusal
		case emailed[t.clientID] != "":
			out.RemindWithheld, out.CanRemindOn, out.refusal = emailed[t.clientID], string(today.AddDays(1)), msgRemindEmailedToday
		case out.Reminded != nil && out.Reminded.Delivery == reminder.Queued:
			out.RemindWithheld, out.refusal = reminder.OnItsWay, msgRemindOnItsWay
		default:
			out.CanRemind = true
		}
	}
	return nil
}

// remindTargetsQuery is each open Invoice among $1 with its last reminder; $2
// stands in for the name of a sender who has left.
const remindTargetsQuery = `SELECT i.id::text, e.client_id::text, ` + invoicestatus.PaymentOnItsWayExpr + `, last.created_at, last.status, last.by
	   FROM invoices i
	   JOIN contracts ct ON ct.id = i.contract_id
	   JOIN engagements e ON e.id = ct.engagement_id
	   LEFT JOIN LATERAL (
	        SELECT o.created_at, o.status::text AS status, COALESCE(s.name, $2) AS by
	          FROM invoice_notice_outbox o
	          LEFT JOIN staff s ON s.id = o.triggered_by_staff_id AND s.deleted_at IS NULL
	         WHERE o.invoice_id = i.id AND o.kind = 'reminder'
	         ORDER BY o.created_at DESC, o.id DESC LIMIT 1
	        ) last ON true
	  WHERE i.id = ANY($1::uuid[]) AND i.status = $3`

// readRemindTargets reads the open Invoices among page and writes each one's
// last reminder.
func readRemindTargets(ctx context.Context, tx *sql.Tx, page map[string]*InvoiceReminding) ([]remindTarget, error) {
	rows, err := tx.QueryContext(ctx,
		remindTargetsQuery,
		slices.Collect(maps.Keys(page)), activity.DepartedStaffName, string(invoicestatus.Open))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: read invoice reminders: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []remindTarget
	for rows.Next() {
		var t remindTarget
		var at sql.NullTime
		var status, by sql.NullString
		if err := rows.Scan(&t.invoiceID, &t.clientID, &t.isBeingPaid, &at, &status, &by); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("payments: scan invoice reminder: %w", err)
		}
		if at.Valid {
			page[t.invoiceID].Reminded = &InvoiceReminder{At: at.Time, By: by.String, Delivery: reminder.DeliveryOf(status.String)}
		}
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: iterate invoice reminders: %w", err)
	}
	return out, nil
}

// clientsAskedToPaySince is which of clientIDs have a mail about a new
// Invoice, or a reminder of one, queued or sent at or after since. A mail
// that was dead-lettered or skipped never reached the Client and frees the
// day; a receipt asks for nothing and does not count.
func clientsAskedToPaySince(ctx context.Context, tx *sql.Tx, clientIDs []string, since time.Time) (map[string]reminder.Withheld, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT e.client_id::text, bool_or(o.kind = 'reminder')
		   FROM engagements e
		   JOIN contracts ct ON ct.engagement_id = e.id
		   JOIN invoices i ON i.contract_id = ct.id
		   JOIN invoice_notice_outbox o ON o.invoice_id = i.id
		  WHERE e.client_id = ANY($1::uuid[]) AND o.kind <> 'payment_received' AND o.status IN ('pending', 'sent') AND o.created_at >= $2
		  GROUP BY e.client_id`,
		clientIDs, since)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: read invoice mail to clients: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := map[string]reminder.Withheld{}
	for rows.Next() {
		var clientID string
		var wasReminded bool
		if err := rows.Scan(&clientID, &wasReminded); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("payments: scan invoice mail to client: %w", err)
		}
		out[clientID] = reminder.TodayReason(wasReminded)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: iterate invoice mail to clients: %w", err)
	}
	return out, nil
}
