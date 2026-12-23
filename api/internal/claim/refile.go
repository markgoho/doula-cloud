package claim

import (
	"doula-cloud/api/internal/apierr"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// MsgCannotRefile is the refusal for a Claim that is not waiting on a fix.
const MsgCannotRefile = "Only a Claim the clearinghouse or the payer returned unprocessed can be filed again after a fix"

// refileLines copies a version's lines onto the next, leaving behind a Visit
// that has gone to another Payer. A withdrawal ($3) repeats every line.
const refileLines = `
INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
                         procedure_code, modifiers, units, place_of_service, diagnosis_code, rendering_staff_id, rendering_npi, rendering_name, minutes,
                         region, region_place, rate_cents, expected_cents, charge_cents, rate_effective_from, limits, practitioner_attested_by, practitioner_attested_at)
SELECT practice_id, $2, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
       procedure_code, modifiers, units, place_of_service, diagnosis_code, rendering_staff_id, rendering_npi, rendering_name, minutes,
       region, region_place, rate_cents, expected_cents, charge_cents, rate_effective_from, limits, practitioner_attested_by, practitioner_attested_at
  FROM claim_lines l WHERE version_id = $1
   AND ($3 OR EXISTS (SELECT 1 FROM claim_versions v JOIN claim_visits cv ON cv.claim_id = v.claim_id AND cv.live
                       WHERE v.id = l.version_id AND cv.visit_id = l.visit_id))`

// RefileHandler makes a Claim the clearinghouse refused, or the payer returned
// unprocessed, ready to file again after a fix: a new draft version with the
// same lines and the same patient control number, because no payer ever
// adjudicated the first. The person sends it the way she sends any draft, with
// a new Idempotency-Key. A repeat finds the draft already made.
func RefileHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		if !lockClaim(ctx, w, c) {
			// coverage:ignore reason: lockClaim has written the failure; a failed lock query is not exercised by unit tests
			return
		}
		view, ok := loadForSend(ctx, w, c)
		if !ok {
			return
		}
		if view.Status == StatusDraft && view.Version > 1 {
			writeView(w, r, c)
			return
		}
		if view.ClaimStatus.Action == nil || view.ClaimStatus.Action.Code != ActionRefile {
			refuse(w, MsgCannotRefile)
			return
		}
		var versionID string
		if err := c.Tx.QueryRowContext(ctx,
			`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, created_by, created_at,
			                             corrects_version_id, payer_claim_number)
			 SELECT practice_id, claim_id, $2, frequency_code, patient_control_number, $3, $4, corrects_version_id, payer_claim_number
			   FROM claim_versions WHERE id = $1 RETURNING id`,
			view.VersionID, view.Version+1, c.StaffID, clock.Now(ctx)).Scan(&versionID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if _, err := c.Tx.ExecContext(ctx, refileLines, view.VersionID, versionID, view.FrequencyCode == FrequencyVoid); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimRefiled,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: versionID, diffVersion: view.Version + 1, diffFrom: view.VersionID}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"))
}
