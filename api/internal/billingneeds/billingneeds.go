// Package billingneeds is what claims billing asks of the Practice's Owners
// and Admins (#3471, spec #3461): the Overview's "Billing needs you" block,
// derived on every read, and the reminders that go out 60 and 14 days before
// a date the law sets falls due (ADR-0043).
package billingneeds

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// DateKind is which date the law sets a DueDate names.
type DateKind string

// Window is how far ahead a due date is listed: the first reminder's lead.
const Window = FirstReminderDays

const (
	// DateCertificationStatement is a doula's Certification Statement
	// renewal, one year after she signed it.
	DateCertificationStatement DateKind = "certification_statement"
	// DateRevalidation is a Program enrollment's revalidation date.
	DateRevalidation DateKind = "revalidation"
)

const listLimit = 100

// Task is an enrollment task still waiting on someone.
type Task struct {
	ID         string `json:"id"`
	PayerName  string `json:"payerName"`
	AssignedTo string `json:"assignedTo"`
}

// Rejection is a Payer enrollment the payer turned down and nobody has sent
// again.
type Rejection struct {
	ID              string `json:"id"`
	PayerName       string `json:"payerName"`
	TransactionType string `json:"transactionType"`
	Note            string `json:"note"`
}

// DueDate is a date the law sets, coming due within Window days or already
// past. DaysLeft is negative once past.
type DueDate struct {
	Kind      DateKind `json:"kind"`
	StaffID   string   `json:"staffId"`
	DoulaName string   `json:"doulaName"`
	PayerName string   `json:"payerName"`
	DueOn     string   `json:"dueOn"`
	DaysLeft  int      `json:"daysLeft"`
}

// Response is the whole block. Each list is empty, never null, and the app
// draws nothing when all three are.
type Response struct {
	Tasks      []Task      `json:"tasks"`
	Rejections []Rejection `json:"rejections"`
	Dates      []DueDate   `json:"dates"`
}

// Handler serves GET .../billing-needs-you for the Overview. The mount holds
// it to Owners and Admins; nothing is stored, so a task closed or a date
// changed is gone from the next read.
func Handler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		out, err := read(r.Context(), c.Tx, c.PracticeID, clock.Now(r.Context()))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, out)
	})
}

func read(ctx context.Context, tx *sql.Tx, practiceID string, now time.Time) (Response, error) {
	tasks, err := readTasks(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB failure inside readTasks, not exercised by unit tests
		return Response{}, err
	}
	rejections, err := readRejections(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB failure inside readRejections, not exercised by unit tests
		return Response{}, err
	}
	dates, err := readDates(ctx, tx, practiceID, now)
	if err != nil {
		// coverage:ignore reason: DB failure inside readDates, not exercised by unit tests
		return Response{}, err
	}
	return Response{Tasks: tasks, Rejections: rejections, Dates: dates}, nil
}

func payerName(id string) string {
	if p, ok := payerrates.Must().Payer(id); ok {
		return p.Name
	}
	return id
}

func readTasks(ctx context.Context, tx *sql.Tx, practiceID string) ([]Task, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT t.id, COALESCE(e.payer_id, ''), COALESCE(a.name, '')
		   FROM payer_enrollment_tasks t
		   LEFT JOIN payer_enrollments e ON e.practice_id = t.practice_id AND e.enrollment_id = t.enrollment_id
		   LEFT JOIN staff a ON a.id = t.assigned_to
		  WHERE t.practice_id = $1 AND t.responsible_party = 'provider' AND NOT t.complete
		  ORDER BY t.first_seen_at, t.id
		  LIMIT $2`, practiceID, listLimit)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: read tasks: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []Task{}
	for rows.Next() {
		var t Task
		var payerID string
		if err := rows.Scan(&t.ID, &payerID, &t.AssignedTo); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("billingneeds: scan task: %w", err)
		}
		t.PayerName = payerName(payerID)
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: iterate tasks: %w", err)
	}
	return out, nil
}

func readRejections(ctx context.Context, tx *sql.Tx, practiceID string) ([]Rejection, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT e.id, e.payer_id, e.transaction_type, e.note
		   FROM payer_enrollments e
		  WHERE e.practice_id = $1 AND e.status = 'rejected'
		    AND NOT EXISTS (SELECT 1 FROM payer_enrollments later
		                     WHERE later.practice_id = e.practice_id AND later.payer_id = e.payer_id
		                       AND later.transaction_type = e.transaction_type
		                       AND (later.requested_at, later.id) > (e.requested_at, e.id))
		  ORDER BY e.status_since, e.id
		  LIMIT $2`, practiceID, listLimit)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: read rejections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []Rejection{}
	for rows.Next() {
		var r Rejection
		var payerID string
		if err := rows.Scan(&r.ID, &payerID, &r.TransactionType, &r.Note); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("billingneeds: scan rejection: %w", err)
		}
		r.PayerName = payerName(payerID)
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: iterate rejections: %w", err)
	}
	return out, nil
}

// readDates lists, soonest first, every date due within Window days of
// today in the Practice's own zone (ADR-0036), and every one already past.
// A Certification Statement renews one year after it was signed; an ended
// Program enrollment has no revalidation to ask for.
func readDates(ctx context.Context, tx *sql.Tx, practiceID string, now time.Time) ([]DueDate, error) {
	rows, err := tx.QueryContext(ctx,
		`WITH today AS (SELECT timezone(timezone, $2::timestamptz)::date AS d FROM practices WHERE id = $1),
		      dates AS (
		SELECT 'certification_statement' AS kind, pm.staff_id, '' AS payer_id,
		       (pm.certification_statement_signed_on + INTERVAL '1 year')::date AS due_on
		  FROM practice_memberships pm
		 WHERE pm.practice_id = $1 AND pm.certification_statement_signed_on IS NOT NULL
		UNION ALL
		SELECT 'revalidation', pm.staff_id, pe.payer_id, pe.revalidation_due
		  FROM program_enrollments pe
		  JOIN practice_memberships pm ON pm.id = pe.membership_id
		 WHERE pe.practice_id = $1 AND pe.revalidation_due IS NOT NULL AND pe.status <> 'ended')
		SELECT d.kind, d.staff_id, s.name, d.payer_id, to_char(d.due_on, 'YYYY-MM-DD'), d.due_on - today.d
		  FROM dates d CROSS JOIN today
		  JOIN staff s ON s.id = d.staff_id
		 WHERE d.due_on - today.d <= $3::int
		 ORDER BY d.due_on, s.name, d.kind
		 LIMIT $4::int`, practiceID, now, Window, listLimit)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: read dates: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []DueDate{}
	for rows.Next() {
		var d DueDate
		var payerID string
		if err := rows.Scan(&d.Kind, &d.StaffID, &d.DoulaName, &payerID, &d.DueOn, &d.DaysLeft); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("billingneeds: scan date: %w", err)
		}
		if payerID != "" {
			d.PayerName = payerName(payerID)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: iterate dates: %w", err)
	}
	return out, nil
}

// Mount registers the Overview block's read.
func Mount(g *staffauth.GatedRouter) {
	g.Get("/api/practices/{practiceId}/billing-needs-you", staffauth.OwnerAndAdmin, Handler())
}
