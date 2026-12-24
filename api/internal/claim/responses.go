package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/claimwaiting"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/practicetimezone"
)

const (
	fileAcknowledgment = "acknowledgment"
	fileRemittance     = "remittance"
	fileStatus         = "status"
	diffFile           = "file"
	diffFileID         = "fileId"
)

// RegisterResponses registers the handlers for what a payer sends back: its
// acknowledgment of a Claim (277CA) and its remittance (835). Each fetches the
// file through the port with no transaction open and returns the step that
// applies it in the delivery's own transaction.
func RegisterResponses(events *clearinghouse.Registry, client clearinghouse.Client) {
	events.Register(clearinghouse.KindClaimAcknowledgment, acknowledgmentHandler(client))
	events.Register(clearinghouse.KindRemittance, remittanceHandler(client))
}

// match is the version an answer names. waits is true where DoulaCloud has no
// record yet that the version went to its payer.
type match struct {
	practiceID, claimID, versionID, engagementID string
	waits                                        bool
}

// withdrawnByReversal is whether the payer answered a withdrawal by taking its
// payment back.
func withdrawnByReversal(ctx context.Context, tx *sql.Tx, claimID string) (bool, error) {
	var withdrawn bool
	err := tx.QueryRowContext(ctx, `SELECT `+reversedAfterWithdrawal+` FROM (SELECT $1::uuid AS claim_id) v`, claimID).Scan(&withdrawn)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return withdrawn, wrap(err)
}

// reversalStatus is the 835 claim status code for a claim the payer reversed.
const reversalStatus = "22"

const numbered = `
SELECT v.practice_id, v.claim_id, v.id, NOT ` + claimwaiting.WentOut + ` FROM claim_versions v
 WHERE v.patient_control_number = $1
 ORDER BY ` + claimwaiting.WentOut + ` DESC, v.version DESC LIMIT 1`

// matchVersion finds the version a patient control number names: the newest
// frozen version that was actually sent, never a draft made since, and where
// none was, the one still to be recorded as sent. The webhook has no session,
// so it opens the trusted door for that one read and scopes the transaction to
// the Practice the version belongs to. It reads a version that waits again
// under the Claim's lock, since its mailing may be recorded at that moment, and
// holds the Claim against an Erasure, which would otherwise not see the answer.
func matchVersion(ctx context.Context, tx *sql.Tx, pcn string) (match, bool, error) {
	var m match
	pcn = strings.ToUpper(strings.TrimSpace(pcn))
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.clearinghouse_webhook_trusted', 'true', true)`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return m, false, wrap(err)
	}
	read := func() error {
		return tx.QueryRowContext(ctx, numbered, pcn).Scan(&m.practiceID, &m.claimID, &m.versionID, &m.waits)
	}
	err := read()
	if err == nil && m.waits {
		if err := lockClaimSend(ctx, tx, m.claimID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return m, false, wrap(err)
		}
		err = read()
	}
	if _, closeErr := tx.ExecContext(ctx, `SELECT set_config('app.clearinghouse_webhook_trusted', 'false', true)`); closeErr != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return m, false, wrap(closeErr)
	}
	if errors.Is(err, sql.ErrNoRows) {
		return m, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return m, false, wrap(err)
	}
	if err := scopeTo(ctx, tx, m.practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return m, false, err
	}
	query := `SELECT engagement_id FROM claims WHERE id = $1`
	if m.waits {
		if _, err := tx.ExecContext(ctx, `SELECT 1 FROM claim_submissions WHERE claim_id = $1 AND status = 'dead_lettered' ORDER BY id FOR UPDATE`, m.claimID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return m, false, wrap(err)
		}
		query += ` FOR SHARE`
	}
	if err := tx.QueryRowContext(ctx, query, m.claimID).Scan(&m.engagementID); err != nil {
		// coverage:ignore reason: the version was just read, so its Claim is there
		return m, false, wrap(err)
	}
	return m, true, nil
}

func scopeTo(ctx context.Context, tx *sql.Tx, practiceID string) error {
	_, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, practiceID)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return wrap(err)
}

// storeFile keeps a returned file for the record. fresh is false when this
// Practice already holds the same transaction, so the delivery applies once
// however it is retried.
func storeFile(ctx context.Context, tx *sql.Tx, practiceID, kind, transactionID string, receivedBy *string, contents any, raw []byte) (string, bool, error) {
	body, err := json.Marshal(contents)
	if err != nil {
		// coverage:ignore reason: the contents are plain structs that always marshal
		return "", false, wrap(err)
	}
	var transaction *string
	if transactionID != "" {
		transaction = &transactionID
	}
	var id string
	err = tx.QueryRowContext(ctx,
		`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, received_by, contents, raw)
		 VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
		 ON CONFLICT (practice_id, kind, transaction_id) WHERE transaction_id IS NOT NULL DO NOTHING
		 RETURNING id`,
		practiceID, kind, transaction, clock.Now(ctx), receivedBy, string(body), raw).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", false, wrap(err)
	}
	return id, true, nil
}

// recordReceived records a file's arrival for a Claim, and whether the file was
// emptied on arrival because its Client has been erased (#3491).
func recordReceived(ctx context.Context, tx *sql.Tx, m match, fileID string, diff map[string]any) error {
	fileErased, err := client.EraseArrivedClaimFile(ctx, tx, fileID, clock.Now(ctx))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if err := client.EraseArrivedPayerWords(ctx, tx, m.claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	diff[diffFileID], diff[diffClaimID], diff[diffVersionID], diff[diffFileErased] = fileID, m.claimID, m.versionID, fileErased
	if m.waits {
		diff["waitsForMailing"] = true
	}
	if err := recordFact(ctx, tx, m.practiceID, m.engagementID, activity.SystemActor(), activity.ActionClaimFileReceived, diff); err != nil || !m.waits {
		return err
	}
	return failedSendArrived(ctx, tx, m)
}

type acknowledgmentMessage struct {
	CategoryCode string `json:"categoryCode"`
	StatusCode   string `json:"statusCode"`
	Message      string `json:"message"`
}

// keptAcknowledgment is an acknowledgment as claim_files keeps it.
type keptAcknowledgment struct {
	PatientControlNumber string                  `json:"patientControlNumber"`
	PayerClaimNumber     string                  `json:"payerClaimNumber"`
	FromClearinghouse    bool                    `json:"fromClearinghouse"`
	Rejected             bool                    `json:"rejected"`
	Messages             []acknowledgmentMessage `json:"messages"`
}

func acknowledgmentHandler(client clearinghouse.Client) clearinghouse.Handler {
	return func(ctx context.Context, ev clearinghouse.Event) (clearinghouse.Apply, error) {
		acks, err := client.RetrieveClaimAcknowledgment(ctx, ev.TransactionID)
		if err != nil {
			return nil, fmt.Errorf("claim: retrieve acknowledgment %s: %w", ev.TransactionID, err)
		}
		return func(ctx context.Context, tx *sql.Tx) error {
			for _, ack := range acks {
				if err := applyAcknowledgment(ctx, tx, ev.TransactionID, ack, len(acks) > 1); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return err
				}
			}
			return nil
		}, nil
	}
}

// applyAcknowledgment keeps and applies one claim's answer. A report that names
// several claims is kept as a file for each, so one Client's erasure leaves the
// others' answers.
func applyAcknowledgment(ctx context.Context, tx *sql.Tx, transactionID string, ack clearinghouse.ClaimAcknowledgment, several bool) error {
	m, found, err := matchVersion(ctx, tx, ack.PatientControlNumber)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if !found {
		log.Printf("claim: acknowledgment %s names a patient control number no Claim holds", transactionID)
		return nil
	}
	messages := make([]acknowledgmentMessage, 0, len(ack.Statuses))
	for _, s := range ack.Statuses {
		messages = append(messages, acknowledgmentMessage{CategoryCode: s.CategoryCode, StatusCode: s.StatusCode, Message: s.Message})
	}
	kept := keptAcknowledgment{PatientControlNumber: ack.PatientControlNumber, PayerClaimNumber: ack.PayerClaimNumber,
		FromClearinghouse: ack.FromClearinghouse, Rejected: ack.Rejected(), Messages: messages}
	keptAs := transactionID
	if several {
		keptAs += "/" + ack.PatientControlNumber
	}
	fileID, fresh, err := storeFile(ctx, tx, m.practiceID, fileAcknowledgment, keptAs, nil, kept, ack.Raw)
	if err != nil || !fresh {
		return err
	}
	var visits takenBack
	if !m.waits {
		if err := insertAcknowledgment(ctx, tx, m, fileID, kept, clock.Now(ctx)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		if visits, err = settleVisits(ctx, tx, m); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return recordReceived(ctx, tx, m, fileID, visits.into(map[string]any{diffFile: fileAcknowledgment, "transactionId": transactionID,
		outcomeAccepted: !kept.Rejected, "fromClearinghouse": ack.FromClearinghouse}))
}

func insertAcknowledgment(ctx context.Context, tx *sql.Tx, m match, fileID string, kept keptAcknowledgment, at time.Time) error {
	encoded, err := json.Marshal(kept.Messages)
	if err != nil {
		// coverage:ignore reason: a slice of plain structs always marshals
		return wrap(err)
	}
	_, err = tx.ExecContext(ctx,
		`INSERT INTO claim_acknowledgments (practice_id, claim_id, version_id, file_id, accepted, payer_claim_number, messages, received_at, from_clearinghouse)
		 VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7::jsonb, $8, $9)`,
		m.practiceID, m.claimID, m.versionID, fileID, !kept.Rejected, kept.PayerClaimNumber, string(encoded), at, kept.FromClearinghouse)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return wrap(err)
}

// adjustment is a payer's reduction as kept: its codes, never words, so the
// plain words are read from the rates file when the Claim is read.
type adjustment struct {
	Group       string `json:"group"`
	Code        string `json:"code"`
	AmountCents int64  `json:"amountCents"`
	Description string `json:"description,omitempty"`
}

func adjustmentsOf(in []clearinghouse.Adjustment) []adjustment {
	out := make([]adjustment, 0, len(in))
	for _, a := range in {
		out = append(out, adjustment{Group: a.GroupCode, Code: a.ReasonCode, AmountCents: a.AmountCents, Description: a.Description})
	}
	return out
}

func remittanceHandler(client clearinghouse.Client) clearinghouse.Handler {
	return func(ctx context.Context, ev clearinghouse.Event) (clearinghouse.Apply, error) {
		r, err := client.RetrieveRemittance(ctx, ev.TransactionID)
		if err != nil {
			return nil, fmt.Errorf("claim: retrieve remittance %s: %w", ev.TransactionID, err)
		}
		return func(ctx context.Context, tx *sql.Tx) error { return applyRemittance(ctx, tx, ev.TransactionID, r) }, nil
	}
}

type remitted struct {
	m         match
	claim     clearinghouse.RemittedClaim
	fileID    string
	appliedAt *time.Time
	duplicate bool
}

func applyRemittance(ctx context.Context, tx *sql.Tx, transactionID string, r clearinghouse.Remittance) error {
	var matched []remitted
	for _, c := range r.Claims {
		m, found, err := matchVersion(ctx, tx, c.PatientControlNumber)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		if !found {
			log.Printf("claim: remittance %s names a patient control number no Claim holds", transactionID)
			continue
		}
		matched = append(matched, remitted{m: m, claim: c})
	}
	files := map[string]string{}
	for _, item := range reversalsFirst(matched) {
		practiceID := item.m.practiceID
		if err := scopeTo(ctx, tx, practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		fileID, kept := files[practiceID]
		if !kept {
			var own []clearinghouse.RemittedClaim
			for _, other := range matched {
				if other.m.practiceID == practiceID {
					own = append(own, other.claim)
				}
			}
			var raw []byte
			if len(own) == len(r.Claims) {
				raw = r.Raw
			}
			id, _, err := storeFile(ctx, tx, practiceID, fileRemittance, transactionID, nil,
				clearinghouse.Remittance{TraceNumber: r.TraceNumber, PayerName: r.PayerName, PaidOn: r.PaidOn, Claims: own}, raw)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return err
			}
			fileID = id
			files[practiceID] = id
		}
		if fileID == "" {
			continue
		}
		item.fileID = fileID
		if item.m.waits {
			continue
		}
		if err := applyPayment(ctx, tx, item, r, clock.Now(ctx)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return recordRemitted(ctx, tx, matched, r)
}

// reversalsFirst is a remittance's claims in the payer's order, but with each
// reversal ahead of the payment that replaces it, however the file lists them.
func reversalsFirst(matched []remitted) []*remitted {
	var reversals, others []*remitted
	for i := range matched {
		if matched[i].claim.StatusCode == reversalStatus {
			reversals = append(reversals, &matched[i])
		} else {
			others = append(others, &matched[i])
		}
	}
	return append(reversals, others...)
}

// recordRemitted settles each Claim's Visits once the whole remittance is
// applied, because the payment that replaces a reversed one can follow it in
// the same file.
func recordRemitted(ctx context.Context, tx *sql.Tx, matched []remitted, r clearinghouse.Remittance) error {
	for _, item := range matched {
		if item.fileID == "" {
			continue
		}
		if err := scopeTo(ctx, tx, item.m.practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		var visits takenBack
		if !item.m.waits {
			var err error
			if visits, err = settleVisits(ctx, tx, item.m); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return err
			}
		}
		if err := recordReceived(ctx, tx, item.m, item.fileID, visits.into(map[string]any{diffFile: fileRemittance,
			"traceNumber": r.TraceNumber, "paidCents": item.claim.PaidCents, "duplicate": item.duplicate})); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return nil
}

func applyPayment(ctx context.Context, tx *sql.Tx, item *remitted, r clearinghouse.Remittance, at time.Time) error {
	c, m := item.claim, item.m
	arrivedOn, err := practicetimezone.On(ctx, tx, m.practiceID, at)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return wrap(err)
	}
	adjustments, err := json.Marshal(adjustmentsOf(c.Adjustments))
	if err != nil {
		// coverage:ignore reason: a slice of plain structs always marshals
		return wrap(err)
	}
	remarks, err := json.Marshal(append([]string{}, c.RemarkCodes...))
	if err != nil {
		// coverage:ignore reason: a slice of strings always marshals
		return wrap(err)
	}
	var paymentID string
	err = tx.QueryRowContext(ctx,
		`INSERT INTO claim_payments (practice_id, claim_id, version_id, file_id, trace_number, payer_name, paid_on, payer_claim_number,
		                             status_code, paid_cents, adjustments, remark_codes, received_at, applied_at)
		 VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, '')::date, NULLIF($8, ''), $9, $10, $11::jsonb, $12::jsonb, $13, $14)
		 ON CONFLICT (practice_id, trace_number, version_id, status_code) DO NOTHING
		 RETURNING id`,
		m.practiceID, m.claimID, m.versionID, item.fileID, r.TraceNumber, r.PayerName, string(r.PaidOn), c.PayerClaimNumber,
		c.StatusCode, c.PaidCents, string(adjustments), string(remarks), at, item.appliedAt).Scan(&paymentID)
	item.duplicate = errors.Is(err, sql.ErrNoRows)
	if item.duplicate {
		return nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	for _, l := range c.Lines {
		if err := insertPaymentLine(ctx, tx, m, paymentID, l); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	if c.PaidCents > 0 {
		if _, err := tx.ExecContext(ctx,
			`UPDATE claims SET paid_on = COALESCE(NULLIF($2, '')::date, $3::date) WHERE id = $1`,
			m.claimID, string(r.PaidOn), string(arrivedOn)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	return nil
}

func insertPaymentLine(ctx context.Context, tx *sql.Tx, m match, paymentID string, l clearinghouse.RemittedLine) error {
	adjustments, err := json.Marshal(adjustmentsOf(l.Adjustments))
	if err != nil {
		// coverage:ignore reason: a slice of plain structs always marshals
		return wrap(err)
	}
	remarks, err := json.Marshal(append([]string{}, l.RemarkCodes...))
	if err != nil {
		// coverage:ignore reason: a slice of strings always marshals
		return wrap(err)
	}
	var lineID *string
	if n, convErr := strconv.Atoi(l.ControlNumber); convErr == nil && n > 0 {
		var id string
		err := tx.QueryRowContext(ctx,
			`SELECT id FROM (SELECT id, row_number() OVER (ORDER BY position) AS n FROM claim_lines WHERE version_id = $1) t WHERE n = $2`,
			m.versionID, n).Scan(&id)
		if err == nil {
			lineID = &id
		} else if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	_, err = tx.ExecContext(ctx,
		`INSERT INTO claim_payment_lines (practice_id, payment_id, line_id, control_number, paid_cents, adjustments, remark_codes, allowed_cents)
		 VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
		m.practiceID, paymentID, lineID, l.ControlNumber, l.PaidCents, string(adjustments), string(remarks), l.AllowedCents)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return wrap(err)
}
