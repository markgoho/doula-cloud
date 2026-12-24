package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicebilling"
)

// TaxonomyDoula is the billing provider taxonomy code sent with every Claim:
// NUCC's code for a doula. A build check of #3474, recorded on the ticket.
const TaxonomyDoula = "374J00000X"

// insuranceType is the coverage a payer's claims are filed under: Medicaid,
// including its managed care plans, or any other.
func insuranceType(kind payerrates.Kind) string {
	if kind == payerrates.KindMedicaid || kind == payerrates.KindManagedCare {
		return clearinghouse.InsuranceMedicaid
	}
	return clearinghouse.InsuranceOther
}

// TableSubmissions is the outbox table the send queues into.
const TableSubmissions = "claim_submissions"

const outcomeAccepted = "accepted"

// SubmissionStatus is where the newest version's send stands.
type SubmissionStatus string

// Submission states a Claim's screen reads.
const (
	SubmissionSending SubmissionStatus = "sending"
	SubmissionSent    SubmissionStatus = "sent"
	SubmissionNotSent SubmissionStatus = "not_sent"
	SubmissionFailed  SubmissionStatus = "failed"
)

// Submission is what became of the newest version's send. NotSentReasons are
// the clearinghouse's own words when its edits refused the Claim; TimelyBy is
// the earliest filing deadline among the lines. CanSendAgain is true when the
// send never got through, so nothing was filed.
type Submission struct {
	Status         SubmissionStatus `json:"status"`
	RequestedAt    time.Time        `json:"requestedAt"`
	RequestedBy    string           `json:"requestedByName,omitempty"`
	AnsweredAt     *time.Time       `json:"answeredAt,omitempty"`
	NotSentReasons []string         `json:"notSentReasons,omitempty"`
	TimelyBy       *string          `json:"timelyBy,omitempty"`
	CanSendAgain   bool             `json:"canSendAgain"`
	OverriddenBy   string           `json:"eligibilityOverriddenByName,omitempty"`
	OverriddenAt   *time.Time       `json:"eligibilityOverriddenAt,omitempty"`
	// DelayReason is the reason a late Claim went with, in plain words.
	DelayReason string `json:"delayReason,omitempty"`
	// ReviewCause is what caused the delay of a Claim sent for the payer's
	// review, and ReviewCauseOn its date (#4041).
	ReviewCause   string `json:"reviewCause,omitempty"`
	ReviewCauseOn string `json:"reviewCauseOn,omitempty"`
	// MailedOn is the day the Practice mailed the Claim itself, present only on
	// one that went on paper. RequestedBy then recorded that, on RecordedOn
	// (#4040).
	MailedOn   string `json:"mailedOn,omitempty"`
	RecordedOn string `json:"recordedOn,omitempty"`
	// Mailings is every time the Practice mailed this version, the newest
	// first. The fields above are the first one's (#4232).
	Mailings []Mailing `json:"mailings,omitempty"`
}

func (s *Submission) nameCause(payer payerrates.Payer, code, on string) {
	if cause, ok := payer.LateReview.Cause(code); ok {
		s.ReviewCause, s.ReviewCauseOn = cause.Label, on
	}
}

// loadSubmission is a version's newest send, or its newest mailing on paper,
// which is recorded only for one that did not go electronically.
func loadSubmission(ctx context.Context, tx *sql.Tx, versionID string, lines []Line) (Submission, bool, error) {
	if mailed, found, err := loadMailing(ctx, tx, versionID, lines); err != nil || found {
		return mailed, found, err
	}
	var s Submission
	var status string
	var outcome sql.NullString
	var problems []byte
	var by, overrideBy, late, cause, endedOn sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT o.status::text, o.outcome, o.created_at, o.answered_at, o.problems,
		        CASE WHEN o.requested_by IS NOT NULL THEN COALESCE(rs.name, $2) END,
		        CASE WHEN o.override_by IS NOT NULL THEN COALESCE(os.name, $2) END, o.override_at, o.delay_reason, o.review_cause, o.delay_ended_on::text
		   FROM claim_submissions o
		   LEFT JOIN staff rs ON rs.id = o.requested_by AND rs.deleted_at IS NULL
		   LEFT JOIN staff os ON os.id = o.override_by AND os.deleted_at IS NULL
		  WHERE o.version_id = $1 ORDER BY (o.outcome IS NOT DISTINCT FROM 'accepted') DESC, o.created_at DESC, (o.status::text = 'dead_lettered'), o.id DESC LIMIT 1`, versionID, activity.DepartedStaffName,
	).Scan(&status, &outcome, &s.RequestedAt, &s.AnsweredAt, &problems, &by, &overrideBy, &s.OverriddenAt, &late, &cause, &endedOn)
	if errors.Is(err, sql.ErrNoRows) {
		return s, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, false, wrap(err)
	}
	s.RequestedBy, s.OverriddenBy = by.String, overrideBy.String
	if late.Valid && len(lines) > 0 {
		payer, _ := payerrates.Must().Payer(lines[0].PayerID)
		reason, _ := payer.LateClaims.Electronic(late.String)
		s.DelayReason = reason.Label
		s.nameCause(payer, cause.String, endedOn.String)
	}
	switch {
	case status == "dead_lettered" && !outcome.Valid:
		s.Status, s.CanSendAgain = SubmissionFailed, true
	case outcome.String == "not_sent":
		s.Status = SubmissionNotSent
		if err := json.Unmarshal(problems, &s.NotSentReasons); err != nil {
			// coverage:ignore reason: the column is written by this package as a JSON array
			return s, false, wrap(err)
		}
	case outcome.String == outcomeAccepted:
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

// Worker files each queued Claim version with the clearinghouse. It retries
// what another try could cure, on the outbox's schedule: a refusal by
// the clearinghouse's own edits is an answer, recorded as Not sent.
type Worker struct {
	Client clearinghouse.Client
	Now    func() time.Time
}

func (w Worker) inner() outbox.Worker {
	return outbox.Worker{Now: w.Now, Table: TableSubmissions, OnDeadLettered: recordFailed}
}

type pendingSubmission struct {
	id, practiceID, claimID, versionID string
	attemptCount                       int
	delay                              delay
}

const submissionClaimQuery = `SELECT o.id, o.practice_id, o.claim_id, o.version_id, o.attempt_count,
	          COALESCE(o.delay_reason, ''), COALESCE(o.delay_ended_on::text, ''), COALESCE(o.review_cause, '')
	   FROM claim_submissions o
	  WHERE ` + outbox.ClaimDueAliasO + `
	  ORDER BY o.next_attempt_at
	  LIMIT $1
	  FOR UPDATE OF o SKIP LOCKED`

func scanSubmission(rows *sql.Rows) (pendingSubmission, error) {
	var p pendingSubmission
	err := rows.Scan(&p.id, &p.practiceID, &p.claimID, &p.versionID, &p.attemptCount, &p.delay.code, &p.delay.endedOn, &p.delay.cause)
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
		return giveUp(ctx, tx, inner, p, err)
	}
	lines, err := loadLines(ctx, tx, p.versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	at := clock.Into(ctx, func() time.Time { return now })
	if err := filingHold(at, tx, statusInput{practiceID: p.practiceID, claimID: p.claimID, versionID: p.versionID, lines: lines}, p.delay); err != nil {
		return giveUp(ctx, tx, inner, p, err)
	}
	req.DelayReasonCode = p.delay.code
	refusal, err := statementRefusal(at, tx, p.practiceID, lines, req.Resubmission == nil || !req.Resubmission.Void)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if refusal != "" {
		return giveUp(ctx, tx, inner, p, errStatementLapsed)
	}
	receipt, err := w.Client.SubmitClaim(ctx, req)
	if err != nil {
		if !clearinghouse.IsRetryable(err) && !accountRefused(err) {
			if _, countErr := tx.ExecContext(ctx, `UPDATE claim_submissions SET attempt_count = attempt_count + 1 WHERE id = $1`, p.id); countErr != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return wrap(countErr)
			}
			return wrap(inner.MarkDeadLetteredNow(ctx, tx, p.id, err.Error()))
		}
		return wrap(inner.MarkFailed(ctx, tx, p.id, p.attemptCount, err, now))
	}
	outcome := outcomeAccepted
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
		answered, err := applyWaiting(ctx, tx, match{practiceID: p.practiceID, claimID: p.claimID, versionID: p.versionID, engagementID: engagementID}, req.PatientControlNumber)
		if err != nil || len(answered) == 0 {
			return err
		}
		answered[diffClaimID], answered[diffVersionID] = p.claimID, p.versionID
		return recordFact(ctx, tx, p.practiceID, engagementID, activity.SystemActor(), activity.ActionClaimFileReceived, answered)
	}
	if err := client.EraseArrivedPayerWords(ctx, tx, p.claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	return recordFact(ctx, tx, p.practiceID, engagementID, activity.SystemActor(), activity.ActionClaimNotSent,
		map[string]any{diffClaimID: p.claimID, diffVersionID: p.versionID, "problems": receipt.Problems})
}

// accountRefused reports a failure of DoulaCloud's own key: every Claim meets
// it until the key is put right, so none is given up on for it.
func accountRefused(err error) bool {
	var e *clearinghouse.Error
	return errors.As(err, &e) &&
		(e.Kind == clearinghouse.NotConfigured || e.Status == http.StatusUnauthorized || e.Status == http.StatusForbidden)
}

// unfileable are the Claim's own faults, which no retry cures. Any other
// error before the send is a failed read, and is tried again.
var unfileable = []error{
	errNoClearinghousePayer, errNoCharge, errNoRenderingNPI, errNoRenderingName, errNoLines, errStatementLapsed,
	errWindowClosed, errLate, errClientErased, errVisitStillPaid,
}

func giveUp(ctx context.Context, tx *sql.Tx, inner outbox.Worker, p pendingSubmission, cause error) error {
	if !slices.ContainsFunc(unfileable, func(fault error) bool { return errors.Is(cause, fault) }) {
		return cause
	}
	return wrap(inner.MarkDeadLetteredNow(ctx, tx, p.id, cause.Error()))
}

func recordFailed(ctx context.Context, tx *sql.Tx, id string) error {
	var practiceID, engagementID, claimID, versionID string
	if err := tx.QueryRowContext(ctx, `SELECT practice_id, claim_id, version_id FROM claim_submissions WHERE id = $1`, id).Scan(&practiceID, &claimID, &versionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if err := tx.QueryRowContext(ctx, `SELECT engagement_id FROM claims WHERE id = $1`, claimID).Scan(&engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if err := recordFact(ctx, tx, practiceID, engagementID, activity.SystemActor(), activity.ActionClaimSendFailed,
		map[string]any{diffClaimID: claimID, diffVersionID: versionID}); err != nil {
		return err
	}
	return failedSendArrived(ctx, tx, match{practiceID: practiceID, claimID: claimID, versionID: versionID, engagementID: engagementID})
}

var (
	errNoClearinghousePayer = errors.New("claim: this Payer has no clearinghouse id for claims")
	errNoCharge             = errors.New("claim: a line has no charge")
	errNoRenderingNPI       = errors.New("claim: a line has no NPI for its Doula")
	errNoRenderingName      = errors.New("claim: a line has no name for its Doula")
	errNoLines              = errors.New("claim: a version has no lines")
	errVisitStillPaid       = errors.New("claim: an earlier Claim for a Visit is still paid")
	errStatementLapsed      = errors.New("claim: a Certification Statement is not on file for this Claim")
)

// buildSubmission is the clearinghouse request for a frozen version: the
// lines as frozen, the Practice as the billing provider, and the Client as the
// subscriber, spelled as the payer last spelled her when a check said. A Doula
// who bills as an individual is the billing provider by name, and that Doula's
// lines name no rendering provider.
func buildSubmission(ctx context.Context, tx *sql.Tx, practiceID, versionID string) (clearinghouse.ClaimSubmission, error) {
	var req clearinghouse.ClaimSubmission
	var claimID, frequency, payerNumber string
	var version int
	if err := tx.QueryRowContext(ctx,
		`SELECT v.patient_control_number, v.version, v.claim_id, v.frequency_code, COALESCE(v.payer_claim_number, '')
		   FROM claim_versions v
		  WHERE v.id = $1`, versionID).Scan(&req.PatientControlNumber, &version, &claimID, &frequency, &payerNumber); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	lines, err := loadLines(ctx, tx, versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, err
	}
	if len(lines) == 0 {
		return req, errNoLines
	}
	payer, _ := payerrates.Must().Payer(lines[0].PayerID)
	if payer.Clearinghouse == nil {
		return req, errNoClearinghousePayer
	}
	req.IdempotencyKey = idempotencyKey(req.PatientControlNumber, version)
	if frequency != FrequencyOriginal {
		req.Resubmission = &clearinghouse.Resubmission{Void: frequency == FrequencyVoid, PayerClaimNumber: payerNumber}
	}
	req.PayerID, req.PayerName = payer.Clearinghouse.Claims, payer.Name
	req.Taxonomy = TaxonomyDoula
	req.InsuranceType = insuranceType(payer.Kind)

	billing, err := practicebilling.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	req.BillingProvider = clearinghouse.Provider{Name: billing.BillingName, NPI: billing.NPI, TaxID: billing.EIN,
		Contact: clearinghouse.Contact{Phone: billing.Phone}}
	req.BillingAddress = clearinghouse.Address{Line1: billing.AddressLine1, Line2: billing.AddressLine2, City: billing.AddressLocality,
		State: billing.AddressRegion, PostalCode: billing.AddressPostalCode}

	sub, err := loadSubscriber(ctx, tx, claimID, lines[0].periodID)
	if err != nil {
		return req, err
	}
	req.MemberID, req.Gender, req.Subscriber, req.DateOfBirth, req.SubscriberAddress = sub.memberID, sub.gender, sub.name, sub.dateOfBirth, sub.address

	for i, l := range lines {
		if l.PaidOnClaimID != nil && frequency != FrequencyVoid {
			return req, errVisitStillPaid
		}
		if l.ChargeCents == nil {
			return req, errNoCharge
		}
		charge := int64(*l.ChargeCents)
		if l.RenderingNPI == nil {
			return req, errNoRenderingNPI
		}
		if l.filingName == "" {
			return req, errNoRenderingName
		}
		npi, name := strings.TrimSpace(*l.RenderingNPI), l.filingName
		if npi == billing.NPI {
			req.BillingProvider.Person = name
			npi, name = "", ""
		}
		req.Lines = append(req.Lines, clearinghouse.ClaimLine{
			ControlNumber: strconv.Itoa(i + 1), ProcedureCode: l.ProcedureCode, Modifiers: l.Modifiers, Units: l.Units,
			ChargeCents: charge, ServiceDate: clearinghouse.Date(l.ServiceDate), PlaceOfService: l.PlaceOfService,
			RenderingNPI: npi, RenderingName: name, Diagnoses: []string{l.DiagnosisCode},
		})
		req.TotalChargeCents += charge
		if !slices.Contains(req.Diagnoses, l.DiagnosisCode) {
			req.Diagnoses = append(req.Diagnoses, l.DiagnosisCode)
		}
	}
	return req, nil
}
