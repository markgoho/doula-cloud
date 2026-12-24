package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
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

// wentOut is whether DoulaCloud has a record that version v went to its payer.
const wentOut = `(v.status = 'frozen'
	AND (EXISTS (SELECT 1 FROM claim_submissions s WHERE s.version_id = v.id AND s.status = 'sent' AND s.outcome IS DISTINCT FROM 'not_sent')
	     OR EXISTS (SELECT 1 FROM claim_paper_filings f WHERE f.version_id = v.id)))`

// waitingFiles is the payer's answers kept for the version $1 with the control
// number $2, which came before a record that it went.
const waitingFiles = ` FROM claim_files a JOIN claim_versions own ON own.id = $1 AND own.practice_id = a.practice_id
 WHERE claim_file_control_numbers(a.contents) && ARRAY[$2::text] AND a.kind <> '` + fileStatus + `'
   AND NOT EXISTS (SELECT 1 FROM claim_acknowledgments k WHERE k.file_id = a.id AND k.claim_id = own.claim_id)
   AND NOT EXISTS (SELECT 1 FROM claim_payments p WHERE p.file_id = a.id AND p.claim_id = own.claim_id)
   AND NOT EXISTS (SELECT 1 FROM claim_versions v WHERE v.patient_control_number = $2 AND v.id <> own.id AND ` + wentOut + `)`

func lockClaimSend(ctx context.Context, tx *sql.Tx, claimID string) error {
	_, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "claim-send:"+claimID)
	return wrap(err)
}

func (v *View) markWaiting(ctx context.Context, tx *sql.Tx) error {
	if v.Submission != nil && (v.Submission.Status == SubmissionSent || v.Submission.MailedOn != "") {
		return nil
	}
	st := &v.ClaimStatus
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1`+waitingFiles+`)`, v.VersionID, v.PatientControlNumber).Scan(&st.AnswerWaits); err != nil || !st.AnswerWaits {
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
	files, err := loadWaiting(ctx, tx, m.versionID, pcn)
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
	return visits.into(map[string]any{"answerFileIds": applied}), nil
}

type keptFile struct {
	id, kind string
	at       time.Time
	contents []byte
}

func loadWaiting(ctx context.Context, tx *sql.Tx, versionID, pcn string) ([]keptFile, error) {
	rows, err := tx.QueryContext(ctx, `SELECT a.id, a.kind, a.received_at, a.contents`+waitingFiles+` ORDER BY a.received_at, a.id`, versionID, pcn)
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
