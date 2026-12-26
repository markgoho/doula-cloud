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
	"doula-cloud/api/internal/invoicereminder"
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
//
// Reminded is the last one sent by hand. Reminders are the two set for a day
// (package invoicereminder), each either still to come or already dealt with.
type InvoiceReminding struct {
	Reminded  *InvoiceReminder           `json:"reminded,omitzero"`
	Reminders []invoicereminder.Reminder `json:"reminders,omitempty"`
	CanRemind bool                       `json:"canRemind,omitzero"`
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
		engagementID, zone, ok := requireRemindable(w, r, c, invoiceID)
		if !ok {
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

		writeReminding(w, r, c, invoiceID, zone)
	}, staffauth.PathID("Invoice", "invoiceId"))
}

// requireRemindable answers for an Invoice that isn't this Practice's or isn't
// open, and otherwise returns its Engagement and the Practice's zone.
func requireRemindable(w http.ResponseWriter, r *http.Request, c staffauth.Call, invoiceID string) (engagementID string, zone *time.Location, ok bool) {
	status, _, billingMode, engagementID, ok := requireInvoiceAtPractice(w, r, c.Tx, c.PracticeID, invoiceID)
	if !ok {
		return "", nil, false
	}
	if ok, refusal := TransitionRemind.Check(status, billingMode); !ok {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refusal, nil)
		return "", nil, false
	}
	zone, err := practicetimezone.Load(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", nil, false
	}
	return engagementID, zone, true
}

// writeReminding answers with the Invoice's reminders as they now stand.
func writeReminding(w apierr.Reply[InvoiceReminding], r *http.Request, c staffauth.Call, invoiceID string, zone *time.Location) {
	after, err := remindingOf(r.Context(), c.Tx, invoiceID, zone)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, after)
}

// lockedReminding is remindingOf behind a transaction-scoped lock keyed on
// the Client, so a second request waits for this one to commit and then sees
// its queued mail.
func lockedReminding(ctx context.Context, tx *sql.Tx, engagementID, invoiceID string, zone *time.Location) (InvoiceReminding, error) {
	var clientID string
	err := tx.QueryRowContext(ctx, `SELECT client_id::text FROM engagements WHERE id = $1`, engagementID).Scan(&clientID)
	if err == nil {
		err = invoicenotice.LockClient(ctx, tx, clientID)
	}
	if err != nil {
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
	isQueued            bool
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
	clientIDs, invoiceIDs := make([]string, len(targets)), make([]string, len(targets))
	for i, t := range targets {
		clientIDs[i], invoiceIDs[i] = t.clientID, t.invoiceID
	}
	set, err := invoicereminder.Read(ctx, tx, invoiceIDs, zone)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: %w", err)
	}
	now := clock.Now(ctx)
	today := practicetimezone.DayOf(now, zone)
	reached, err := reminder.ClientsReach(ctx, tx, clientIDs, now, clientstanding.ActRemindInvoice.Check)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: %w", err)
	}
	emailed, err := invoicenotice.AskedToPaySince(ctx, tx, clientIDs, today.Start(zone))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: %w", err)
	}
	for _, t := range targets {
		out := page[t.invoiceID]
		out.Reminders = set[t.invoiceID]
		reach := reached[t.clientID].OnceJoined()
		switch {
		case t.isBeingPaid:
			out.refusal = msgRemindBeingPaid
		case reach.Withheld != "":
			out.RemindWithheld, out.refusal = reach.Withheld, reach.Refusal
		case emailed[t.clientID] != "":
			out.RemindWithheld, out.CanRemindOn, out.refusal = emailed[t.clientID], string(today.AddDays(1)), msgRemindEmailedToday
		case t.isQueued:
			out.RemindWithheld, out.refusal = reminder.OnItsWay, msgRemindOnItsWay
		default:
			out.CanRemind = true
		}
	}
	return nil
}

// remindTargetsQuery is each open Invoice among $1 with the last reminder sent
// by hand, and whether any is still queued; $2 stands in for the name of a
// sender who has left.
const remindTargetsQuery = `SELECT i.id::text, e.client_id::text, ` + invoicestatus.PaymentOnItsWayExpr + `,
	        EXISTS (SELECT 1 FROM invoice_notice_outbox q WHERE q.invoice_id = i.id AND q.kind = 'reminder' AND q.status = 'pending'),
	        last.created_at, last.status, last.by
	   FROM invoices i
	   JOIN contracts ct ON ct.id = i.contract_id
	   JOIN engagements e ON e.id = ct.engagement_id
	   LEFT JOIN LATERAL (
	        SELECT o.created_at, o.status::text AS status, COALESCE(s.name, $2) AS by
	          FROM invoice_notice_outbox o
	          LEFT JOIN staff s ON s.id = o.triggered_by_staff_id AND s.deleted_at IS NULL
	         WHERE o.invoice_id = i.id AND o.kind = 'reminder' AND o.triggered_by_staff_id IS NOT NULL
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
		if err := rows.Scan(&t.invoiceID, &t.clientID, &t.isBeingPaid, &t.isQueued, &at, &status, &by); err != nil {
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
