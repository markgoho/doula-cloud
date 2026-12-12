package client

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/overdue"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// EngagementDoula is one Doula on an Engagement.
type EngagementDoula struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// EngagementContract is an Engagement's Contract and the instant each state was reached.
type EngagementContract struct {
	State           string     `json:"state"`
	DraftedAt       time.Time  `json:"draftedAt"`
	SentAt          *time.Time `json:"sentAt,omitempty"`
	SignedAt        *time.Time `json:"signedAt,omitempty"`
	VoidedAt        *time.Time `json:"voidedAt,omitempty"`
	VoidedByErasure bool       `json:"voidedByErasure,omitempty"`
}

// RecordEngagement is one Engagement on the detail read, with its standing.
type RecordEngagement struct {
	EngagementSummary
	DueDate          *string             `json:"dueDate,omitempty"`
	BirthOutcome     *string             `json:"birthOutcome,omitempty"`
	PregnancyEndedOn *string             `json:"pregnancyEndedOn,omitempty"`
	Doulas           []EngagementDoula   `json:"doulas"`
	Contract         *EngagementContract `json:"contract,omitempty"`

	OwedCents          *int64     `json:"owedCents,omitempty"`
	OverdueCents       *int64     `json:"overdueCents,omitempty"`
	OldestOverdueDays  *int       `json:"oldestOverdueDays,omitempty"`
	OldestOverdueDueAt *time.Time `json:"oldestOverdueDueAt,omitempty"`
	OwedDueAt          *time.Time `json:"owedDueAt,omitempty"`
}

// OwedTotal is what a Client owes across every Engagement.
type OwedTotal struct {
	Cents             int64 `json:"cents"`
	InvoiceCount      int   `json:"invoiceCount"`
	OldestOverdueDays int   `json:"oldestOverdueDays"`
}

const standingQuery = `
	SELECT e.id, to_char(e.due_date, 'YYYY-MM-DD'), e.birth_outcome::text, to_char(e.pregnancy_ended_on, 'YYYY-MM-DD'),
	       (SELECT ` + DoulaAgg + `
	        FROM engagement_attachments ea
	        JOIN staff s ON s.id = ea.staff_id
	        WHERE ea.engagement_id = e.id
	          AND CASE WHEN e.status = 'completed'
	                   THEN ea.origin = 'granted' AND ea.state = 'ended' AND ea.ended_reason = 'engagement_completed'
	                   ELSE ea.state = 'granted' END),
	       ct.status::text, ct.created_at, ct.sent_at, ct.signed_at, ct.voided_at, ct.voided_by_erasure,
	       CASE WHEN e.status = 'completed' THEN (
	           SELECT max(ea.ended_at) FROM engagement_attachments ea
	            WHERE ea.engagement_id = e.id AND ea.origin = 'granted' AND ea.ended_reason = 'engagement_completed')
	       END
	FROM engagements e
	LEFT JOIN LATERAL (
	    SELECT c.status, c.created_at, c.sent_at, c.signed_at, c.voided_at, c.voided_by_erasure FROM contracts c
	    WHERE c.engagement_id = e.id
	    ORDER BY (c.status = 'voided'), c.created_at DESC LIMIT 1
	) ct ON true
	WHERE e.client_id = $1
	  AND (NOT $2 OR EXISTS (
	      SELECT 1 FROM engagement_attachments att
	       WHERE att.engagement_id = e.id AND att.staff_id = $3 AND att.state = 'granted'))`

const owedRowsQuery = `SELECT ge.id, gi.amount_cents, gi.due_at` + owedInvoicesFrom + `
	 WHERE ge.client_id = $1 AND ` + owedInvoiceIsOwed

// RecordEngagements reads a Client's Engagements with their standing, and the owed total.
func RecordEngagements(ctx context.Context, tx *sql.Tx, practiceID, clientID string, reader staffauth.Reader, staffID string) ([]RecordEngagement, *OwedTotal, error) {
	summaries, err := ListEngagementsForClient(ctx, tx, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	rows, err := tx.QueryContext(ctx, standingQuery, clientID, reader.IsAmbientContractor(), staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, fmt.Errorf("client: read engagement standing: %w", err)
	}
	defer func() { _ = rows.Close() }()

	standing := map[string]RecordEngagement{}
	for rows.Next() {
		var id string
		var e RecordEngagement
		var dueDate, outcome, endedOn, doulas, state sql.NullString
		var drafted, sent, signed, voided, doulasLeft sql.NullTime
		var byErasure sql.NullBool
		if err := rows.Scan(&id, &dueDate, &outcome, &endedOn, &doulas, &state, &drafted, &sent, &signed, &voided, &byErasure, &doulasLeft); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, nil, fmt.Errorf("client: scan engagement standing: %w", err)
		}
		e.DueDate = nullStringPtr(dueDate)
		e.BirthOutcome = nullStringPtr(outcome)
		e.PregnancyEndedOn = nullStringPtr(endedOn)
		e.Doulas = []EngagementDoula{}
		if doulas.Valid {
			names, ids := SplitDoulas(doulas.String)
			for i := range names {
				e.Doulas = append(e.Doulas, EngagementDoula{ID: ids[i], Name: names[i]})
			}
		}
		if state.Valid {
			e.Contract = &EngagementContract{
				State:           state.String,
				DraftedAt:       drafted.Time,
				SentAt:          nullTimePtr(sent),
				SignedAt:        nullTimePtr(signed),
				VoidedAt:        nullTimePtr(voided),
				VoidedByErasure: byErasure.Bool,
			}
		}
		e.EndedAt = nullTimePtr(doulasLeft)
		standing[id] = e
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, nil, fmt.Errorf("client: iterate engagement standing: %w", err)
	}
	_ = rows.Close()

	list := make([]RecordEngagement, 0, len(standing))
	for _, summary := range summaries {
		e, ok := standing[summary.EngagementID]
		if !ok {
			continue
		}
		if summary.EndedAt == nil {
			summary.EndedAt = e.EndedAt
		}
		e.EngagementSummary = summary
		list = append(list, e)
	}

	if reader.IsAmbientContractor() {
		return list, nil, nil
	}
	total, err := shapeOwed(ctx, tx, practiceID, clientID, list)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	return list, total, nil
}

func shapeOwed(ctx context.Context, tx *sql.Tx, practiceID, clientID string, list []RecordEngagement) (*OwedTotal, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure or a stored zone that will not load, not exercised by unit tests
		return nil, fmt.Errorf("client: load practice timezone: %w", err)
	}
	rows, err := tx.QueryContext(ctx, owedRowsQuery, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read owed invoices: %w", err)
	}
	defer func() { _ = rows.Close() }()

	now := clock.Now(ctx)
	byEngagement := map[string]*RecordEngagement{}
	for i := range list {
		list[i].OwedCents, list[i].OverdueCents = new(int64), new(int64)
		byEngagement[list[i].EngagementID] = &list[i]
	}

	total := &OwedTotal{}
	for rows.Next() {
		var engagementID string
		var cents int64
		var dueAt time.Time
		if err := rows.Scan(&engagementID, &cents, &dueAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan owed invoice: %w", err)
		}
		late := overdue.Days(string(invoicestatus.Open), false, dueAt, now, zone)
		total.Cents += cents
		total.InvoiceCount++
		total.OldestOverdueDays = max(total.OldestOverdueDays, late)

		e := byEngagement[engagementID]
		// coverage:ignore reason: owedRowsQuery reads this Client's own Engagements and list holds every one of them for a reader this function serves, so no Invoice names an Engagement that is not in list; the guard keeps a future narrowing from panicking
		if e == nil {
			continue
		}
		*e.OwedCents += cents
		if late == 0 {
			if e.OwedDueAt == nil || dueAt.Before(*e.OwedDueAt) {
				due := dueAt
				e.OwedDueAt = &due
			}
			continue
		}
		*e.OverdueCents += cents
		if e.OldestOverdueDays == nil || late > *e.OldestOverdueDays {
			days := late
			e.OldestOverdueDays = &days
			due := dueAt
			e.OldestOverdueDueAt = &due
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate owed invoices: %w", err)
	}
	return total, nil
}

func nullStringPtr(s sql.NullString) *string {
	if !s.Valid {
		return nil
	}
	return &s.String
}

func nullTimePtr(t sql.NullTime) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

// RecordRequests is a Client's waiting and still-standing refused Engagement Requests.
type RecordRequests struct {
	Waiting []RequestSummary `json:"waiting"`
	Refused []RequestSummary `json:"refused"`
}

func recordRequestsFor(ctx context.Context, tx *sql.Tx, clientID string, reader staffauth.Reader) (RecordRequests, error) {
	requests, err := listRequestsForClient(ctx, tx, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RecordRequests{}, err
	}
	engagements, err := ListEngagementsForClient(ctx, tx, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RecordRequests{}, err
	}
	return recordRequests(reader, requests, engagements), nil
}

func recordRequests(reader staffauth.Reader, requests []RequestSummary, engagements []EngagementSummary) RecordRequests {
	out := RecordRequests{Waiting: []RequestSummary{}, Refused: []RequestSummary{}}
	if reader.IsAmbientContractor() {
		return out
	}
	for _, req := range slices.Backward(requests) {
		switch req.State {
		case "pending":
			out.Waiting = append(out.Waiting, req)
		case "refused":
			if !refusalSuperseded(req, requests, engagements) {
				out.Refused = append(out.Refused, req)
			}
		}
	}
	return out
}

func refusalSuperseded(refused RequestSummary, requests []RequestSummary, engagements []EngagementSummary) bool {
	for _, other := range requests {
		if other.RequestID != refused.RequestID && other.Kind == refused.Kind && other.RequestedAt.After(refused.RequestedAt) {
			return true
		}
	}
	for _, e := range engagements {
		if e.Kind == refused.Kind && e.CreatedAt.After(refused.RequestedAt) {
			return true
		}
	}
	return false
}
