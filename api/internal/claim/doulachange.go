package claim

import (
	"context"
	"database/sql"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/payerrates"
)

const (
	msgDoulaOnNewClaim = " takes a change of Doula or NPI on a paid Claim only as a new Claim. "
	msgWithdrawIt      = "Withdraw this Claim first."
	msgDropAndWithdraw = "Drop this correction and withdraw the Claim first."
)

// DoulaChange is a Visit the payer paid under one NPI and that is with another
// now, on a payer that takes no correction of that (#4148).
type DoulaChange struct {
	PaidName string  `json:"paidName"`
	PaidNPI  string  `json:"paidNpi"`
	NowName  string  `json:"nowName"`
	NowNPI   *string `json:"nowNpi,omitempty"`
}

const changedDoulas = `
SELECT l.visit_id, COALESCE(was.name, $2), COALESCE(l.rendering_npi, ''), COALESCE(s.name, $2), s.npi
  FROM claim_lines l
  JOIN claim_versions v ON v.id = l.version_id
  JOIN visits vis ON vis.id = l.visit_id
  JOIN visit_billing_claims held ON held.visit_id = l.visit_id AND held.kind = 'claim' AND held.record_id = v.claim_id
  LEFT JOIN staff s ON s.id = vis.staff_id AND s.deleted_at IS NULL
  LEFT JOIN staff was ON was.id = l.rendering_staff_id AND was.deleted_at IS NULL
 WHERE l.version_id = $1 AND COALESCE(s.npi <> l.rendering_npi, vis.staff_id <> l.rendering_staff_id)`

// doulaChanges is each Visit of a Claim's last paid version that is with
// another NPI now, by Visit, empty where the payer has no rule against
// correcting that.
func doulaChanges(ctx context.Context, tx *sql.Tx, in statusInput, decisions []decision) (map[string]DoulaChange, error) {
	paid, ok := lastPaid(decisions)
	if !ok || in.frequency == FrequencyVoid || !withdrawsForDoula(in.lines) {
		return map[string]DoulaChange{}, nil
	}
	rows, err := tx.QueryContext(ctx, changedDoulas, paid.versionID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	changes := map[string]DoulaChange{}
	for rows.Next() {
		var visitID string
		var change DoulaChange
		if err := rows.Scan(&visitID, &change.PaidName, &change.PaidNPI, &change.NowName, &change.NowNPI); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		changes[visitID] = change
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return changes, wrap(rows.Err())
}

func withdrawsForDoula(lines []Line) bool {
	if len(lines) == 0 {
		return false
	}
	payer, _ := payerrates.Must().Payer(lines[0].PayerID)
	return payer.WithdrawToChangeDoula != nil
}

// afterDoulaChange is the standing of a paid Claim that has to be withdrawn
// before the right Doula is billed: it takes no correction, open or new.
func afterDoulaChange(in statusInput, st Standing) Standing {
	if len(st.doulaChanges) == 0 {
		return st
	}
	why := in.lines[0].PayerName + msgDoulaOnNewClaim
	switch {
	case in.versionStatus == StatusDraft && st.State != StateCannotSend:
		st.TriesLeft = nil
		return cannotSend(st, labelCannotSendYet, why+msgDropAndWithdraw, nil)
	case in.versionStatus == StatusFrozen && st.CanVoid:
		st.Reason += " " + why + msgWithdrawIt
		st.Action, st.Deadline, st.TriesLeft = nil, nil, nil
	}
	return st
}
