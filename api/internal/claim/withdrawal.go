package claim

import (
	"context"
	"database/sql"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
)

// RefusedWithdrawal is a withdrawal the payer did not accept, in its own words.
type RefusedWithdrawal struct {
	SentOn     string `json:"sentOn"`
	SentByName string `json:"sentByName"`
	AnsweredOn string `json:"answeredOn"`
	PayerSays  string `json:"payerSays"`
}

// reversedAfterWithdrawal is whether the payer answered a withdrawal of the
// Claim of v by taking its payment back. A payer also reverses a payment it is
// replacing, so a Claim nobody withdrew, or one with money still paid on it,
// is not withdrawn.
const reversedAfterWithdrawal = `(SELECT COALESCE(sum(p.paid_cents), 0) <= 0
	        AND COALESCE(bool_or(p.status_code = '` + reversalStatus + `' AND EXISTS (
	              SELECT 1 FROM claim_versions w JOIN claim_submissions s ON s.version_id = w.id AND s.outcome = '` + outcomeAccepted + `'
	               WHERE w.claim_id = v.claim_id AND w.frequency_code = '` + FrequencyVoid + `' AND w.frozen_at <= p.received_at)), false)
	   FROM claim_payments p WHERE p.claim_id = v.claim_id)`

// refusedWithdrawal is whether version v is a withdrawal whose last answer from
// the payer was no. A withdrawal filed again after the clearinghouse refused it
// keeps its patient control number, so the answer is to every filing of it.
const refusedWithdrawal = `(v.frequency_code = '` + FrequencyVoid + `' AND COALESCE((
	 SELECT NOT answer.took FROM (
	   SELECT a.accepted AS took, a.received_at FROM claim_acknowledgments a JOIN claim_versions w ON w.id = a.version_id
	    WHERE w.claim_id = v.claim_id AND w.patient_control_number = v.patient_control_number
	   UNION ALL
	   SELECT p.status_code <> '` + remittedDenied + `', p.received_at FROM claim_payments p JOIN claim_versions w ON w.id = p.version_id
	    WHERE w.claim_id = v.claim_id AND w.patient_control_number = v.patient_control_number) answer
	  ORDER BY answer.received_at DESC, answer.took DESC LIMIT 1), false)
	AND NOT ` + reversedAfterWithdrawal + `)`

// standingVersion is the version the Claim of c stands on: its newest, passing
// over a withdrawal the payer refused, which left the Claim as it was.
const standingVersion = `(SELECT v.version FROM claim_versions v WHERE v.claim_id = c.id AND NOT ` + refusedWithdrawal + `
	  ORDER BY v.version DESC LIMIT 1)`

func loadRefusedWithdrawals(ctx context.Context, tx *sql.Tx, practiceID, claimID string) ([]RefusedWithdrawal, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return nil, wrap(err)
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT v.id, v.frozen_at, COALESCE(s.name, $2), answer.at
		   FROM claim_versions v
		   LEFT JOIN staff s ON s.id = v.frozen_by AND s.deleted_at IS NULL
		   JOIN LATERAL (SELECT max(t.received_at) AS at FROM (
		          SELECT received_at FROM claim_acknowledgments WHERE version_id = v.id
		          UNION ALL SELECT received_at FROM claim_payments WHERE version_id = v.id) t) answer ON answer.at IS NOT NULL
		  WHERE v.claim_id = $1 AND `+refusedWithdrawal+` ORDER BY v.version DESC`, claimID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var out []RefusedWithdrawal
	var versions []string
	for rows.Next() {
		var versionID string
		var sent, answered time.Time
		var refused RefusedWithdrawal
		if err := rows.Scan(&versionID, &sent, &refused.SentByName, &answered); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		refused.SentOn = string(practicetimezone.DayOf(sent, zone))
		refused.AnsweredOn = string(practicetimezone.DayOf(answered, zone))
		out, versions = append(out, refused), append(versions, versionID)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, wrap(err)
	}
	_ = rows.Close()
	for i, versionID := range versions {
		got, err := loadReturned(ctx, tx, practiceID, versionID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		for _, words := range []string{reasonFor(payerrates.Must(), got), payerWords(got.ackMessages), msgNoReason} {
			if words != "" {
				out[i].PayerSays = words
				break
			}
		}
	}
	return out, nil
}
