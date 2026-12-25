package claim

import (
	"context"
	"database/sql"

	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/payerrates"
)

type verdict string

const (
	verdictPaid      verdict = "paid"
	verdictDenied    verdict = "denied"
	verdictUnsaid    verdict = "unsaid"
	verdictTakenBack verdict = "taken_back"

	remittedDenied = "4"
	checkedPaid    = "F1"
	checkedDenied  = "F2"
)

// decision is what a payer's remittances and status answers say about one
// version of a Claim.
type decision struct {
	versionID   string
	verdict     verdict
	payerNumber string
	// spoken is a verdict that rests on what the payer said by phone alone.
	spoken bool
	// checkedSince is a status check tried since the last remittance.
	checkedSince bool
}

// verdictOf never reads a denial from an amount of zero: a payer files most
// denials under the same "processed" codes as a payment, so only code 4 or
// the claim status answer says which one a zero is (#3863). What the payer said
// by phone counts only where neither does (#3929).
func verdictOf(netCents int64, remitted, checked string, said PayerAnswer) verdict {
	switch {
	case netCents > 0:
		return verdictPaid
	case remitted == remittedDenied, checked == checkedDenied:
		return verdictDenied
	case checked == checkedPaid:
		return verdictPaid
	case said == AnswerDenied:
		return verdictDenied
	case said == AnswerPaidAtZero:
		return verdictPaid
	case remitted == reversalStatus:
		return verdictTakenBack
	}
	return verdictUnsaid
}

const answeredVersions = `
SELECT v.id, COALESCE(n.net, 0) + COALESCE(paper.paid_cents, 0), COALESCE(last.status_code, CASE WHEN paper.answer <> 'paid' THEN '` + remittedDenied + `' END, ''), COALESCE(num.payer_claim_number, paper.payer_claim_number, ''), COALESCE(chk.category_code, ''), COALESCE(say.answer, ''),
        EXISTS (SELECT 1 FROM claim_status_checks s WHERE s.version_id = v.id AND s.checked_at >= n.at)
   FROM claim_versions v
   JOIN LATERAL (SELECT sum(p.paid_cents)::bigint AS net, max(p.received_at) AS at FROM claim_payments p WHERE p.version_id = v.id) n ON true
   LEFT JOIN claim_payer_answers paper ON paper.id = (SELECT a.id FROM claim_payer_answers a WHERE a.version_id = v.id AND ` + claimmoney.PaperCounts + `)
   LEFT JOIN LATERAL (SELECT p.status_code FROM claim_payments p WHERE p.version_id = v.id
                  ORDER BY p.received_at DESC, p.status_code = '` + reversalStatus + `', p.id DESC LIMIT 1) last ON true
   LEFT JOIN LATERAL (SELECT p.payer_claim_number FROM claim_payments p
                       WHERE p.version_id = v.id AND p.status_code <> '` + reversalStatus + `' AND COALESCE(p.payer_claim_number, '') <> ''
                       ORDER BY p.received_at DESC, p.id DESC LIMIT 1) num ON true
   LEFT JOIN LATERAL (SELECT s.category_code FROM claim_status_checks s
                       WHERE s.version_id = v.id AND s.checked_at >= n.at AND s.category_code IN ('` + checkedPaid + `', '` + checkedDenied + `')
                       ORDER BY s.checked_at DESC, s.id DESC LIMIT 1) chk ON true
   LEFT JOIN LATERAL (SELECT a.answer FROM claim_payer_answers a
                       WHERE a.version_id = v.id AND a.given_by = 'phone' AND a.recorded_at >= n.at
                       ORDER BY a.recorded_at DESC, a.id DESC LIMIT 1) say ON true
  WHERE v.claim_id = $1 AND v.frequency_code <> '` + FrequencyVoid + `' AND (n.at IS NOT NULL OR paper.id IS NOT NULL)
  ORDER BY v.version DESC`

// loadDecisions reads the versions of a Claim a payer has answered with a
// remittance, or on paper as a person typed it, newest first. A reversal and its replacement arrive in one
// remittance, so the reversal sorts first of the two.
func loadDecisions(ctx context.Context, tx *sql.Tx, claimID string) ([]decision, error) {
	rows, err := tx.QueryContext(ctx,
		answeredVersions, claimID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var all []decision
	for rows.Next() {
		var d decision
		var net int64
		var remitted, checked string
		var said PayerAnswer
		if err := rows.Scan(&d.versionID, &net, &remitted, &d.payerNumber, &checked, &said, &d.checkedSince); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		sent := verdictOf(net, remitted, checked, "")
		d.verdict = verdictOf(net, remitted, checked, said)
		d.spoken = said != "" && (sent == verdictUnsaid || sent == verdictTakenBack)
		all = append(all, d)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return all, wrap(rows.Err())
}

// lastPaid is the newest version the payer's payment stands on: the only one
// a correction or a withdrawal may name.
func lastPaid(all []decision) (decision, bool) {
	for _, d := range all {
		if d.verdict == verdictPaid {
			return d, true
		}
	}
	return decision{}, false
}

type resend struct {
	frequency, payerNumber, refusal string
}

func replacing(number string) resend {
	if number == "" {
		return resend{refusal: MsgNoPayerNumber}
	}
	return resend{frequency: FrequencyCorrection, payerNumber: number}
}

// resendOf is how a Claim the payer decided goes again. A payment that still
// stands is replaced. With none standing, the Claim was denied, and the
// payer's own rule in the rates file says whether it goes as an original.
func resendOf(payer payerrates.Payer, all []decision) resend {
	if paid, ok := lastPaid(all); ok {
		return replacing(paid.payerNumber)
	}
	switch {
	case payer.AfterDenial == nil:
		return resend{refusal: "DoulaCloud does not know yet how " + payer.Name +
			" wants a denied Claim sent again. Ask " + payer.Name + " if it goes as a new claim or as a replacement, then choose Tell us what you think in your account menu and send us the answer"}
	case payer.AfterDenial.Send == payerrates.SendOriginal:
		return resend{frequency: FrequencyOriginal}
	}
	return replacing(all[0].payerNumber)
}

func canVoid(in statusInput, st Standing, all []decision) bool {
	if in.versionStatus == StatusDraft || (in.frequency == FrequencyVoid && !st.isUnsettled) || len(all) == 0 {
		return false
	}
	paid, ok := lastPaid(all)
	if !ok || paid.payerNumber == "" {
		return false
	}
	if st.isUnsettled {
		return true
	}
	if all[0].versionID != in.versionID {
		return wasReturnedUndecided(in, st, all)
	}
	return all[0].verdict == verdictPaid || all[0].verdict == verdictDenied
}
