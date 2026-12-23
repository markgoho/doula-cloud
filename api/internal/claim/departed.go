package claim

import (
	"context"
	"database/sql"
	"slices"

	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/programenrollment"
)

// filedAs joins, as filed, the newest sent line for a Visit that named this
// Doula. It holds the name and NPI a deleted login no longer has.
const (
	filedFrom = ` LEFT JOIN LATERAL (
	  SELECT fl.rendering_name AS name, fl.rendering_npi AS npi, fl.payer_id, fl.service_date
	    FROM claim_lines fl JOIN claim_versions fv ON fv.id = fl.version_id AND fv.status = 'frozen'
	   WHERE fl.rendering_npi IS NOT NULL AND fl.rendering_name IS NOT NULL AND `
	filedLast = ` ORDER BY fv.frozen_at DESC LIMIT 1) filed ON true `

	visitFiledAs = filedFrom + `fl.visit_id = v.id AND fl.rendering_staff_id = v.staff_id` + filedLast
	lineFiledAs  = filedFrom + `fl.visit_id = l.visit_id AND fl.rendering_staff_id = doula.id` + filedLast
)

// carryAttestations repeats, on a draft, the attestation a Doula who has left
// gave for the same birth on a Claim already sent: that Doula cannot sign in to
// give it again.
func carryAttestations(ctx context.Context, tx *sql.Tx, versionID string) error {
	_, err := tx.ExecContext(ctx, `
UPDATE claim_lines l SET practitioner_attested_by = was.practitioner_attested_by, practitioner_attested_at = was.practitioner_attested_at
  FROM claim_lines was JOIN claim_versions wv ON wv.id = was.version_id AND wv.status = 'frozen'
 WHERE l.version_id = $1 AND l.service_id = $2 AND l.practitioner_attested_by IS NULL
   AND was.visit_id = l.visit_id AND was.service_id = l.service_id AND was.service_date = l.service_date
   AND was.rendering_staff_id = l.rendering_staff_id AND was.practitioner_attested_by = l.rendering_staff_id
   AND NOT EXISTS (SELECT 1 FROM practice_memberships m WHERE m.practice_id = l.practice_id AND m.staff_id = l.rendering_staff_id)`,
		versionID, serviceBirth)
	return wrap(err)
}

func (r *Result) warn(text string) {
	if !slices.Contains(r.Warnings, text) {
		r.Warnings = append(r.Warnings, text)
	}
}

// addDoulaReasons turns what programenrollment.Ready found into Problems. An
// enrollment that ended after this care was sent is a warning: the send checked
// it, and no end date is on file to compare with the date of service.
func (r *Result) addDoulaReasons(l *Line, payer payerrates.Payer, reasons []programenrollment.Reason, asksToPay bool) {
	who := l.RenderingName
	if l.RenderingHasLeft {
		who += ", no longer on Staff"
		if payer.CertificationStatement != nil {
			r.warn("Certification Statement not checked: " + l.RenderingName + " is no longer on Staff")
		}
	}
	for _, reason := range reasons {
		switch {
		case reason.Code == programenrollment.ReasonNoDoulaNPI, reason.IsGap() && !asksToPay:
		case reason.OfGroup():
			if !slices.ContainsFunc(r.Problems, func(p Problem) bool { return p.Text == reason.Text }) {
				r.add(reason.Code, reason.Text, "")
			}
		case reason.Code == programenrollment.ReasonEnded && l.wasFiled:
			r.warn(l.RenderingName + ": Enrollment ended since this Claim was sent")
		default:
			r.add(codeDoulaPrefix+reason.Code, who+": "+reason.Text, l.LineID)
		}
	}
}

func (l Line) npiMissing() string {
	if l.RenderingHasLeft {
		return l.RenderingName + " is no longer on Staff and has no NPI on file, so this Visit cannot be billed"
	}
	return l.RenderingName + " has no NPI on file. Add it on the Staff account"
}

func (l Line) attestationMissing() string {
	birth := "that a licensed practitioner attended the birth on " + friendlyDay(l.ServiceDate)
	if l.RenderingHasLeft {
		return l.RenderingName + " is no longer on Staff and did not attest " + birth + ", so it cannot be billed"
	}
	return l.RenderingName + " has not attested " + birth
}
