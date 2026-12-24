// Package claimwaiting is the SQL that finds a payer's answers which came
// before a record that the Claim went to the payer (#4375). A Claim's own
// screen and an Erasure's hold read the same ones.
package claimwaiting

// WentOut is whether DoulaCloud has a record that version v went to its payer.
const WentOut = `(v.status = 'frozen'
	AND (EXISTS (SELECT 1 FROM claim_submissions s WHERE s.version_id = v.id AND s.status = 'sent' AND s.outcome IS DISTINCT FROM 'not_sent')
	     OR EXISTS (SELECT 1 FROM claim_paper_filings f WHERE f.version_id = v.id)))`

// KeptAnswers is each answer a that names version own, was not applied to its Claim,
// and names no other version that went.
const KeptAnswers = ` FROM claim_files a
  JOIN claim_versions own ON own.practice_id = a.practice_id AND claim_file_control_numbers(a.contents) && ARRAY[own.patient_control_number]
 WHERE a.kind <> 'status'
   AND NOT EXISTS (SELECT 1 FROM claim_acknowledgments k WHERE k.file_id = a.id AND k.claim_id = own.claim_id)
   AND NOT EXISTS (SELECT 1 FROM claim_payments p WHERE p.file_id = a.id AND p.claim_id = own.claim_id)
   AND NOT EXISTS (SELECT 1 FROM claim_versions v WHERE v.patient_control_number = own.patient_control_number AND v.id <> own.id AND ` + WentOut + `)`
