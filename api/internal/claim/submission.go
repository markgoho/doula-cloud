package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicebilling"
)

// TaxonomyDoula is the billing provider taxonomy code sent with every Claim:
// NUCC's code for a doula. A build check of #3474, recorded on the ticket.
const TaxonomyDoula = "374J00000X"

// TableSubmissions is the outbox table the send queues into.
const TableSubmissions = "claim_submissions"

// Submission states a Claim's screen reads.
const (
	SubmissionSending = "sending"
	SubmissionSent    = "sent"
	SubmissionNotSent = "not_sent"
	SubmissionFailed  = "failed"
)

// Submission is what became of the newest version's send. NotSentReasons are
// the clearinghouse's own words when its edits refused the Claim; TimelyBy is
// the earliest filing deadline among the lines. CanSendAgain is true when the
// send never got through, so nothing was filed.
type Submission struct {
	Status         string     `json:"status"`
	RequestedAt    time.Time  `json:"requestedAt"`
	RequestedBy    string     `json:"requestedByName,omitempty"`
	AnsweredAt     *time.Time `json:"answeredAt,omitempty"`
	NotSentReasons []string   `json:"notSentReasons,omitempty"`
	TimelyBy       *string    `json:"timelyBy,omitempty"`
	CanSendAgain   bool       `json:"canSendAgain"`
	OverriddenBy   string     `json:"eligibilityOverriddenByName,omitempty"`
	OverriddenAt   *time.Time `json:"eligibilityOverriddenAt,omitempty"`
}

func loadSubmission(ctx context.Context, tx *sql.Tx, versionID string, lines []Line) (Submission, bool, error) {
	var s Submission
	var status string
	var outcome sql.NullString
	var problems []byte
	var by, overrideBy sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT o.status::text, o.outcome, o.created_at, o.answered_at, o.problems, rs.name, os.name, o.override_at
		   FROM claim_submissions o
		   LEFT JOIN staff rs ON rs.id = o.requested_by
		   LEFT JOIN staff os ON os.id = o.override_by
		  WHERE o.version_id = $1 ORDER BY o.created_at DESC, (o.status::text = 'dead_lettered'), o.id DESC LIMIT 1`, versionID,
	).Scan(&status, &outcome, &s.RequestedAt, &s.AnsweredAt, &problems, &by, &overrideBy, &s.OverriddenAt)
	if errors.Is(err, sql.ErrNoRows) {
		return s, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, false, wrap(err)
	}
	s.RequestedBy, s.OverriddenBy = by.String, overrideBy.String
	switch {
	case status == "dead_lettered":
		s.Status, s.CanSendAgain = SubmissionFailed, true
	case outcome.String == "not_sent":
		s.Status = SubmissionNotSent
		if err := json.Unmarshal(problems, &s.NotSentReasons); err != nil {
			// coverage:ignore reason: the column is written by this package as a JSON array
			return s, false, wrap(err)
		}
	case outcome.String == "accepted":
		s.Status = SubmissionSent
	default:
		s.Status = SubmissionSending
	}
	for _, l := range lines {
		if l.TimelyBy != nil && (s.TimelyBy == nil || *l.TimelyBy < *s.TimelyBy) {
			by := *l.TimelyBy
			s.TimelyBy = &by
		}
	}
	return s, true, nil
}

// Worker files each queued Claim version with the clearinghouse. It retries a
// transport failure on the outbox's schedule and nothing else: a refusal by
// the clearinghouse's own edits is an answer, recorded as Not sent.
type Worker struct {
	Client clearinghouse.Client
	Now    func() time.Time
}

func (w Worker) inner() outbox.Worker {
	return outbox.Worker{Now: w.Now, Table: TableSubmissions}
}

type pendingSubmission struct {
	id, practiceID, claimID, versionID string
	attemptCount                       int
}

const submissionClaimQuery = `SELECT o.id, o.practice_id, o.claim_id, o.version_id, o.attempt_count
	   FROM claim_submissions o
	  WHERE ` + outbox.ClaimDueAliasO + `
	  ORDER BY o.next_attempt_at
	  LIMIT $1
	  FOR UPDATE OF o SKIP LOCKED`

func scanSubmission(rows *sql.Rows) (pendingSubmission, error) {
	var p pendingSubmission
	err := rows.Scan(&p.id, &p.practiceID, &p.claimID, &p.versionID, &p.attemptCount)
	// coverage:ignore reason: DB scan failure, not exercised by unit tests
	return p, wrap(err)
}

// ProcessPending files every due submission, each within tx.
func (w Worker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	// coverage:ignore reason: only reached by a DB failure inside the outbox package
	return wrap(w.inner().HandlePending(ctx, tx, submissionClaimQuery, scanSubmission, w.perform))
}

func (w Worker) perform(ctx context.Context, tx *sql.Tx, inner outbox.Worker, p pendingSubmission, now time.Time) error {
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, p.practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	var engagementID string
	if err := tx.QueryRowContext(ctx, `SELECT engagement_id FROM claims WHERE id = $1`, p.claimID).Scan(&engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	req, err := buildSubmission(ctx, tx, p.practiceID, p.versionID)
	if err != nil {
		return w.giveUp(ctx, tx, inner, p, engagementID, err)
	}
	receipt, err := w.Client.SubmitClaim(ctx, req)
	if err != nil {
		if !clearinghouse.IsRetryable(err) {
			return w.giveUp(ctx, tx, inner, p, engagementID, err)
		}
		if err := inner.MarkFailed(ctx, tx, p.id, p.attemptCount, err, now); err != nil {
			// coverage:ignore reason: DB failure inside the outbox package
			return wrap(err)
		}
		if p.attemptCount+1 >= len(outbox.BackoffSchedule) {
			return w.recordFailed(ctx, tx, p, engagementID)
		}
		return nil
	}
	outcome := "accepted"
	if !receipt.Accepted {
		outcome = "not_sent"
	}
	problems, err := json.Marshal(append([]string{}, receipt.Problems...))
	if err != nil {
		// coverage:ignore reason: a slice of strings always marshals
		return wrap(err)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE claim_submissions SET outcome = $1, clearinghouse_claim_id = NULLIF($2, ''), clearinghouse_submission_id = NULLIF($3, ''),
		        problems = $4, answered_at = $5 WHERE id = $6`,
		outcome, receipt.ClaimID, receipt.SubmissionID, problems, now, p.id); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if err := inner.MarkSent(ctx, tx, p.id, now); err != nil {
		// coverage:ignore reason: DB failure inside the outbox package
		return wrap(err)
	}
	if receipt.Accepted {
		return nil
	}
	return wrap(engagement.RecordSealedFact(ctx, tx, p.practiceID, engagementID, activity.SystemActor(), activity.ActionClaimNotSent,
		map[string]any{diffClaimID: p.claimID, diffVersionID: p.versionID, "problems": receipt.Problems}))
}

func (w Worker) giveUp(ctx context.Context, tx *sql.Tx, inner outbox.Worker, p pendingSubmission, engagementID string, cause error) error {
	if err := inner.MarkDeadLetteredNow(ctx, tx, p.id, cause.Error()); err != nil {
		// coverage:ignore reason: DB failure inside the outbox package
		return wrap(err)
	}
	return w.recordFailed(ctx, tx, p, engagementID)
}

func (Worker) recordFailed(ctx context.Context, tx *sql.Tx, p pendingSubmission, engagementID string) error {
	return wrap(engagement.RecordSealedFact(ctx, tx, p.practiceID, engagementID, activity.SystemActor(), activity.ActionClaimSendFailed,
		map[string]any{diffClaimID: p.claimID, diffVersionID: p.versionID}))
}

var errNoClearinghousePayer = errors.New("claim: this Payer has no clearinghouse id for claims")

// buildSubmission is the clearinghouse request for a frozen version: the
// lines as frozen, the Practice as the billing provider, and the Client as the
// subscriber, spelled as the payer last spelled her when a check said.
func buildSubmission(ctx context.Context, tx *sql.Tx, practiceID, versionID string) (clearinghouse.ClaimSubmission, error) {
	var req clearinghouse.ClaimSubmission
	var clientID string
	if err := tx.QueryRowContext(ctx,
		`SELECT v.patient_control_number, e.client_id
		   FROM claim_versions v JOIN claims c ON c.id = v.claim_id JOIN engagements e ON e.id = c.engagement_id
		  WHERE v.id = $1`, versionID).Scan(&req.PatientControlNumber, &clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	lines, err := loadLines(ctx, tx, versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, err
	}
	if len(lines) == 0 {
		// coverage:ignore reason: a version is drafted from at least one Visit
		return req, wrap(errors.New("no lines"))
	}
	payer, _ := payerrates.Must().Payer(lines[0].PayerID)
	if payer.Clearinghouse == nil {
		return req, errNoClearinghousePayer
	}
	req.IdempotencyKey = req.PatientControlNumber
	req.PayerID, req.PayerName = payer.Clearinghouse.Claims, payer.Name
	req.Taxonomy = TaxonomyDoula

	billing, err := practicebilling.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	req.BillingProvider = clearinghouse.Provider{Name: billing.BillingName, NPI: billing.NPI, TaxID: billing.EIN,
		Contact: clearinghouse.Contact{Phone: billing.Phone}}
	req.BillingAddress = clearinghouse.Address{Line1: billing.AddressLine1, Line2: billing.AddressLine2, City: billing.AddressLocality,
		State: billing.AddressRegion, PostalCode: billing.AddressPostalCode}

	var memberID, sex sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT member_id, sex FROM payer_periods WHERE id = $1`, lines[0].periodID).Scan(&memberID, &sex); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	req.MemberID, req.Gender = memberID.String, sex.String

	var first, last, dob, line1, line2, city, region, postal sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT given_name, family_name, date_of_birth::text, address_line1, address_line2, address_locality, address_region, address_postal_code
		   FROM clients WHERE id = $1`, clientID).Scan(&first, &last, &dob, &line1, &line2, &city, &region, &postal); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	req.Subscriber = clearinghouse.Person{FirstName: first.String, LastName: last.String}
	req.DateOfBirth = clearinghouse.Date(dob.String)
	req.SubscriberAddress = clearinghouse.Address{Line1: line1.String, Line2: line2.String, City: city.String, State: region.String, PostalCode: postal.String}
	var reportedFirst, reportedLast, reportedDOB sql.NullString
	err = tx.QueryRowContext(ctx,
		`SELECT reported_first_name, reported_last_name, reported_date_of_birth::text FROM eligibility_checks
		  WHERE payer_period_id = $1 AND reported_last_name IS NOT NULL ORDER BY checked_at DESC LIMIT 1`, lines[0].periodID,
	).Scan(&reportedFirst, &reportedLast, &reportedDOB)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	if err == nil {
		req.Subscriber = clearinghouse.Person{FirstName: reportedFirst.String, LastName: reportedLast.String}
		if reportedDOB.Valid {
			req.DateOfBirth = clearinghouse.Date(reportedDOB.String)
		}
	}

	for i, l := range lines {
		charge := 0
		if l.ExpectedCents != nil {
			charge = *l.ExpectedCents
		}
		npi := ""
		if l.RenderingNPI != nil {
			npi = strings.TrimSpace(*l.RenderingNPI)
		}
		req.Lines = append(req.Lines, clearinghouse.ClaimLine{
			ControlNumber: strconv.Itoa(i + 1), ProcedureCode: l.ProcedureCode, Modifiers: l.Modifiers, Units: l.Units,
			ChargeCents: int64(charge), ServiceDate: clearinghouse.Date(l.ServiceDate), PlaceOfService: l.PlaceOfService,
			RenderingNPI: npi, Diagnoses: []string{l.DiagnosisCode},
		})
		req.TotalChargeCents += int64(charge)
		if !slices.Contains(req.Diagnoses, l.DiagnosisCode) {
			req.Diagnoses = append(req.Diagnoses, l.DiagnosisCode)
		}
	}
	return req, nil
}
