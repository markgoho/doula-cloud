package claimmoney

// PaperCounts is whether answer a came on paper and still says what the payer
// did: the newest entry, with no payment from the payer for its version. A
// later status answer that says otherwise ends it. A reversal alone does not:
// it takes back what the entry says was paid (#4274).
const PaperCounts = `(a.given_by = 'paper'
	AND NOT EXISTS (SELECT 1 FROM claim_payer_answers b WHERE b.version_id = a.version_id AND b.given_by = a.given_by AND (b.recorded_at, b.id) > (a.recorded_at, a.id))
	AND NOT EXISTS (SELECT 1 FROM claim_payments q WHERE q.version_id = a.version_id AND q.status_code IS DISTINCT FROM '22')
	AND (EXISTS (SELECT 1 FROM claim_payments q WHERE q.version_id = a.version_id)
	     OR NOT EXISTS (SELECT 1 FROM claim_status_checks o WHERE o.version_id = a.version_id AND o.checked_at > a.recorded_at AND o.category_code = ` + PaperDenies + `)))`

// PaperStands is PaperCounts with nothing from the payer beside it, so the
// Claim stands on the entry alone.
const PaperStands = `(` + PaperCounts + ` AND NOT EXISTS (SELECT 1 FROM claim_payments q WHERE q.version_id = a.version_id))`

// PaperDenies is the status answer that contradicts paper answer a.
const PaperDenies = `CASE WHEN a.answer = 'paid' THEN 'F2' ELSE 'F1' END`

// replacedPayment is what stood paid on the Claim before the correction v: the
// newest earlier version money moved on.
const replacedPayment = `(SELECT o.id, moved.cents FROM claim_versions o
	  JOIN LATERAL (SELECT SUM(m.cents) AS cents FROM (
	         SELECT q.paid_cents AS cents FROM claim_payments q WHERE q.version_id = o.id AND q.paid_cents <> 0
	         UNION ALL
	         SELECT a.paid_cents FROM claim_payer_answers a WHERE a.version_id = o.id AND a.answer = 'paid' AND ` + PaperCounts + `) m) moved ON moved.cents IS NOT NULL
	 WHERE o.claim_id = v.claim_id AND o.version < v.version ORDER BY o.version DESC LIMIT 1)`

const paidOnPaper = `a.practice_id = $1 AND a.answer = 'paid' AND ` + PaperCounts

// payments is every movement of payer money in the Practice ($1): what the
// payers sent, and what a person entered from paper. A payer pays a correction
// by taking back the payment it replaces, so an entry on a correction takes
// that back too, unless the payer already has.
const payments = `(
	SELECT p.trace_number AS deposit, p.trace_number, NULL::uuid AS entry, p.claim_id, p.version_id, p.payer_name, p.paid_cents,
	       ` + PaymentDay + ` AS day, p.received_at AS at, p.status_code IS DISTINCT FROM '22' AS is_payment, p.id
	  FROM claim_payments p WHERE p.practice_id = $1
	UNION ALL
	SELECT 'paper:' || a.id, '', a.id, a.claim_id, a.version_id, '', a.paid_cents, a.answered_on, a.recorded_at, true, a.id
	  FROM claim_payer_answers a WHERE ` + paidOnPaper + `
	UNION ALL
	SELECT 'paper:' || a.id, '', a.id, a.claim_id, replaced.id, '', -replaced.cents, a.answered_on, a.recorded_at, false, a.id
	  FROM claim_payer_answers a
	  JOIN claim_versions v ON v.id = a.version_id AND v.frequency_code = '7'
	  JOIN LATERAL ` + replacedPayment + ` replaced ON replaced.cents > 0
	 WHERE ` + paidOnPaper + `) p`
