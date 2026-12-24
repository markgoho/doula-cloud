package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/claimwaiting"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/outbox"
)

// The refusals a Claim gives while its payer's answer waits for the record that
// it was mailed.
const (
	MsgAnswerWaiting      = "The payer has answered this Claim, so it must have gone to the payer. Keep it, and record the day it was mailed"
	MsgRecordMailingFirst = "The payer has answered this Claim, so it must not be sent again. Record the day you mailed it"

	labelAnswered    = "Answered by the payer"
	noRecordItWent   = "There is no record of this Claim going to the payer."
	recordTheMailing = "Record the day you mailed this Claim to see the answer."
)

// waitingFiles is the answers kept for the version $1.
const waitingFiles = claimwaiting.KeptAnswers + ` AND own.id = $1`

func lockClaimSend(ctx context.Context, tx *sql.Tx, claimID string) error {
	_, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "claim-send:"+claimID)
	return wrap(err)
}

func (v *View) markWaiting(ctx context.Context, tx *sql.Tx) error {
	if v.Submission != nil && (v.Submission.Status == SubmissionSent || v.Submission.MailedOn != "") {
		return nil
	}
	st := &v.ClaimStatus
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1`+waitingFiles+`)`, v.VersionID).Scan(&st.AnswerWaits); err != nil || !st.AnswerWaits {
		return wrap(err)
	}
	v.NextPayers, v.Removable = nil, nil
	st.Label, st.Reason = labelAnswered, strings.TrimSpace(noRecordItWent+" "+st.Reason)
	if v.canRecordMailing() {
		st.Reason, st.Action = recordTheMailing, nil
	}
	if v.Late != nil && v.Late.Paper != nil {
		v.Late.Reasons = slices.DeleteFunc(v.Late.Reasons, func(r LateReason) bool { return !r.OnPaper })
	}
	return nil
}

func (v *View) canRecordMailing() bool {
	return v.Mailing != nil || (v.Late != nil && v.Late.Paper != nil)
}

// applyWaiting applies the answers kept for a version now that it is known to
// have gone, each as of the moment it came. It returns what an Activity entry
// says of them, empty where none waited.
func applyWaiting(ctx context.Context, tx *sql.Tx, m match, pcn string) (map[string]any, error) {
	if err := lockClaimSend(ctx, tx, m.claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	files, err := loadWaiting(ctx, tx, m.versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	var applied []string
	for _, f := range files {
		apply := applyKeptRemittance
		if f.kind == fileAcknowledgment {
			apply = applyKeptAcknowledgment
		}
		if err := apply(ctx, tx, m, pcn, f); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		applied = append(applied, f.id)
	}
	if len(applied) == 0 {
		return map[string]any{}, nil
	}
	visits, err := settleVisits(ctx, tx, m)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	return visits.into(map[string]any{diffAnswerFileIDs: applied}), nil
}

// failedSendArrived applies the answers kept for a version whose send DoulaCloud
// gave up on, since the payer could only answer what reached it (#4439). It does
// nothing for a send the clearinghouse was never asked to take, or while another
// is going: that one applies them.
func failedSendArrived(ctx context.Context, tx *sql.Tx, m match) error {
	if err := lockClaimSend(ctx, tx, m.claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	var answered, queued bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1`+waitingFiles+`),
		EXISTS (SELECT 1 FROM claim_submissions WHERE version_id = $1 AND status = 'pending')`, m.versionID).Scan(&answered, &queued); err != nil || !answered {
		return wrap(err)
	}
	now := clock.Now(ctx)
	worker := outbox.Worker{Table: TableSubmissions}
	again, err := worker.LockPending(ctx, tx, `SELECT id FROM claim_submissions WHERE version_id = $1 AND status = 'pending' FOR UPDATE SKIP LOCKED`, m.versionID)
	if err != nil || queued != (len(again) > 0) {
		return wrap(err)
	}
	var pcn string
	err = tx.QueryRowContext(ctx,
		`UPDATE claim_submissions s SET outcome = $2, answered_at = $3 FROM claim_versions v
		  WHERE v.id = s.version_id AND s.id = (
		        SELECT id FROM claim_submissions WHERE version_id = $1 AND status = 'dead_lettered' AND attempt_count > 0
		         ORDER BY created_at DESC, id DESC LIMIT 1)
		RETURNING v.patient_control_number`, m.versionID, outcomeAccepted, now).Scan(&pcn)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	for _, id := range again {
		if err := worker.MarkSkipped(ctx, tx, id, outbox.SkipAlreadyResolved, now); err != nil {
			// coverage:ignore reason: DB failure inside the outbox package
			return wrap(err)
		}
	}
	diff, err := applyWaiting(ctx, tx, m, pcn)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	diff[diffClaimID], diff[diffVersionID] = m.claimID, m.versionID
	return recordFact(ctx, tx, m.practiceID, m.engagementID, activity.SystemActor(), activity.ActionClaimSendArrived, diff)
}

type keptFile struct {
	id, kind string
	at       time.Time
	contents []byte
}

func loadWaiting(ctx context.Context, tx *sql.Tx, versionID string) ([]keptFile, error) {
	rows, err := tx.QueryContext(ctx, `SELECT a.id, a.kind, a.received_at, a.contents`+waitingFiles+` ORDER BY a.received_at, a.id`, versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var files []keptFile
	for rows.Next() {
		var f keptFile
		if err := rows.Scan(&f.id, &f.kind, &f.at, &f.contents); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		files = append(files, f)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return files, wrap(rows.Err())
}

func applyKeptAcknowledgment(ctx context.Context, tx *sql.Tx, m match, _ string, f keptFile) error {
	var kept keptAcknowledgment
	if err := json.Unmarshal(f.contents, &kept); err != nil {
		// coverage:ignore reason: the column is written by this package from the same struct
		return wrap(err)
	}
	return insertAcknowledgment(ctx, tx, m, f.id, kept, f.at)
}

func applyKeptRemittance(ctx context.Context, tx *sql.Tx, m match, pcn string, f keptFile) error {
	var r clearinghouse.Remittance
	if err := json.Unmarshal(f.contents, &r); err != nil {
		// coverage:ignore reason: the column is written by this package from the same struct
		return wrap(err)
	}
	own := slices.DeleteFunc(slices.Clone(r.Claims), func(c clearinghouse.RemittedClaim) bool {
		return !strings.EqualFold(strings.TrimSpace(c.PatientControlNumber), pcn)
	})
	matched, now := make([]remitted, len(own)), clock.Now(ctx)
	for i, c := range own {
		matched[i] = remitted{m: m, claim: c, fileID: f.id, appliedAt: &now}
	}
	for _, item := range reversalsFirst(matched) {
		if err := applyPayment(ctx, tx, item, r, f.at); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return nil
}
