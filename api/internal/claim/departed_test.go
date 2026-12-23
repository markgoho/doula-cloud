package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

const medicaidNY = "medicaid-ny"

// departures are the two ways a Doula leaves a Practice, each through its own
// route, with the name the Claim screen then shows.
var departures = map[string]struct {
	leave func(*env, fixture.StaffRecord)
	shown string
}{
	"the Membership ended":  {func(e *env, who fixture.StaffRecord) { e.EndMembership(who) }, secondName},
	"the login was deleted": {func(e *env, who fixture.StaffRecord) { e.DeleteLogin(who) }, activity.DepartedStaffName},
}

func (e *env) sentFor(second fixture.StaffRecord) claim.View {
	e.T.Helper()
	v := e.draft(e.visitBy(e.Engagement.ID, second.ID, visitDay, 45))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	return e.read(v.ClaimID)
}

func (e *env) wantFiledUnderSecond() clearinghouse.ClaimSubmission {
	e.T.Helper()
	filed := e.lastSubmission()
	if len(filed.Lines) != 1 || filed.Lines[0].RenderingName != secondName || filed.Lines[0].RenderingNPI != secondNPI {
		e.T.Fatalf("filed lines = %+v, want %s under %s", filed.Lines, secondName, secondNPI)
	}
	return filed
}

func problemTexts(v claim.View) string {
	var out []string
	for _, p := range v.Problems {
		out = append(out, p.Text)
	}
	return strings.Join(out, "\n")
}

func TestDepartedDoula_AFollowUpGoesUnderTheDoulaWhoGaveTheCare(t *testing.T) {
	followUps := map[string]struct {
		returned func(*env, claim.View)
		open     string
		replaces bool
	}{
		"a correction of a Claim paid in part": {
			func(e *env, v claim.View) { e.remit("TRN-1", paying(v.PatientControlNumber, 5000)) }, "correct", true},
		"a denied Claim": {
			func(e *env, v claim.View) {
				e.remit("TRN-1", remitted("4", v.PatientControlNumber, payerNumber, 0, deniedCode))
			}, "correct", false},
		"a Claim the payer returned": {
			func(e *env, v claim.View) { e.acknowledge(v.PatientControlNumber, rejected("Invalid address")) }, "refile", false},
	}
	for how, departure := range departures {
		for name, tc := range followUps {
			t.Run(name+", "+how, func(t *testing.T) {
				e := newEnv(t)
				second := e.secondDoula()
				v := e.sentFor(second)
				tc.returned(e, v)
				departure.leave(e, second)

				e.act(v.ClaimID, tc.open, http.StatusOK)

				got := e.read(v.ClaimID)
				e.wantCodes(got)
				l := got.Lines[0]
				if l.RenderingStaffID != second.ID || l.RenderingName != departure.shown || l.RenderingNPI == nil || *l.RenderingNPI != secondNPI || !l.RenderingHasLeft {
					t.Fatalf("line = %+v, want the Doula who gave the care", l)
				}
				if !slices.Contains(got.Warnings, "Certification Statement not checked: "+departure.shown+" is no longer on Staff") {
					t.Fatalf("warnings = %v", got.Warnings)
				}

				e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
				e.drain()

				if filed := e.wantFiledUnderSecond(); tc.replaces != (filed.Resubmission != nil) {
					t.Fatalf("resubmission = %+v", filed.Resubmission)
				}
				if stored := e.storedDoula(got.VersionID); stored != secondNPI+" "+secondName {
					t.Fatalf("stored = %q", stored)
				}
			})
		}
	}
}

func TestDepartedDoula_AWithdrawalAndAResendGoAsTheyWereSent(t *testing.T) {
	for how, departure := range departures {
		t.Run(how, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			stuck := e.sendGaveUp(e.draft(e.visitBy(e.Engagement.ID, second.ID, visitDay, 45)))
			departure.leave(e, second)

			e.send(stuck.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			e.wantFiledUnderSecond()

			e.remit("TRN-1", paying(stuck.PatientControlNumber, 8437))
			e.void(stuck.ClaimID, http.StatusOK, reasonWithdraw)
			e.drain()
			if filed := e.wantFiledUnderSecond(); filed.Resubmission == nil || !filed.Resubmission.Void {
				t.Fatalf("submission = %+v, want the withdrawal", filed)
			}
		})
	}
}

func TestDepartedDoula_TheEnrollmentIsJudgedOnTheDateOfService(t *testing.T) {
	cases := map[string]struct {
		change string
		want   []string
		text   string
	}{
		"it began after the care": {`UPDATE program_enrollments SET effective_from = '2027-03-15' WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`,
			[]string{"doula_not_started"}, "Enrollment starts March 15, 2027"},
		"revalidation fell due after the care":          {`UPDATE program_enrollments SET revalidation_due = '2027-03-12' WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`, nil, ""},
		"the enrollment ended after the Claim was sent": {`UPDATE program_enrollments SET status = 'ended' WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`, nil, ""},
		"the Certification Statement lapsed":            {`UPDATE certification_statements SET signed_on = '2026-01-05' WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`, nil, ""},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			v := e.sentFor(second)
			e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
			e.Exec(tc.change, second.ID)
			e.EndMembership(second)

			got := e.correct(v.ClaimID)

			e.wantCodes(got, tc.want...)
			if !strings.Contains(problemTexts(got), tc.text) {
				t.Fatalf("problems = %q", problemTexts(got))
			}
		})
	}
}

func TestEnrollmentEndedSinceTheClaimWasSent_IsAWarningOnACorrection(t *testing.T) {
	e := newEnv(t)
	v := e.partlyPaid()
	e.Exec(`UPDATE program_enrollments SET status = 'ended'`)

	got := e.correct(v.ClaimID)

	e.wantCodes(got)
	if !slices.Contains(got.Warnings, doulaName+": Enrollment ended since this Claim was sent") {
		t.Fatalf("warnings = %v", got.Warnings)
	}
	e.wantCodes(e.draft(e.visit("2027-03-12", 45)), "doula_ended")
}

func TestDepartedDoula_AFirstClaimAfterTheMembershipEndedCanBeSent(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	visit := e.visitBy(e.Engagement.ID, second.ID, visitDay, 45)
	e.EndMembership(second)

	if items := e.visitOptions(); !items[0].Pickable {
		t.Fatalf("visit = %+v, want it offered", items[0])
	}
	v := e.draft(visit)

	e.wantCodes(v)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.wantFiledUnderSecond()
}

func TestDepartedDoula_WhatNobodyCanAddAnyMoreIsSaidPlainly(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	e.Exec(`UPDATE staff SET npi = NULL WHERE id = $1`, second.ID)
	e.Exec(`DELETE FROM program_enrollments WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`, second.ID)
	e.endPregnancy(visitDay)
	birth := e.visitBy(e.Engagement.ID, second.ID, visitDay, 300)
	e.EndMembership(second)

	v := e.draft(birth)

	e.wantCodes(v, claim.CodeRenderingNPIMissing, claim.CodeBirthAttestationNeeded, "doula_not_enrolled")
	texts := problemTexts(v)
	for _, want := range []string{
		secondName + " is no longer on Staff and has no NPI on file, so this Visit cannot be billed",
		secondName + " is no longer on Staff and did not attest that a licensed practitioner attended the birth on Mar 10, 2027, so it cannot be billed",
	} {
		if !strings.Contains(texts, want) {
			t.Fatalf("problems = %q, want %q", texts, want)
		}
	}
	if strings.Contains(texts, "billing NPI") {
		t.Fatalf("problems = %q, and the Practice's billing NPI is on file", texts)
	}
}

func TestDepartedDoula_OneBackOnStaffIsStillJudgedByTheEnrollmentOfThatDay(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.sentFor(second)
	e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
	e.EndMembership(second)
	e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type) VALUES ($1, $2, '{doula}', 'employee')`, e.Practice.ID, second.ID)
	e.enrollDoula(second.ID, medicaidNY)
	e.Exec(`UPDATE program_enrollments SET effective_from = '2027-03-18' WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`, second.ID)

	got := e.correct(v.ClaimID)

	e.wantCodes(got)
	if got.Lines[0].RenderingHasLeft {
		t.Fatal("the Doula is back on Staff")
	}
}

func TestDepartedDoula_AnIndividualsOwnClaimIsCorrectedUnderThatNPI(t *testing.T) {
	for how, departure := range departures {
		t.Run(how, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			e.Exec(`UPDATE practices SET billing_npi = $1 WHERE id = $2`, secondNPI, e.Practice.ID)
			v := e.sentFor(second)
			e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
			departure.leave(e, second)

			e.wantCodes(e.correct(v.ClaimID))
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()

			if filed := e.lastSubmission(); filed.BillingProvider.NPI != secondNPI || filed.BillingProvider.Person != secondName || filed.Lines[0].RenderingNPI != "" {
				t.Fatalf("submission = %+v, want the Doula as the billing provider", filed)
			}
		})
	}
}

func TestDepartedDoula_AWithdrawnClaimsVisitCanBeBilledAgain(t *testing.T) {
	for how, departure := range departures {
		t.Run(how, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			v := e.paidFor(second)
			departure.leave(e, second)
			e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
			e.drain()
			e.acknowledge(e.lastSubmission().PatientControlNumber, accepted())

			if items := e.visitOptions(); !items[0].Pickable {
				t.Fatalf("visit = %+v, want it offered", items[0])
			}
			again := e.draft(v.Lines[0].VisitID)

			e.wantCodes(again)
			e.send(again.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			if filed := e.wantFiledUnderSecond(); filed.Resubmission != nil || filed.PatientControlNumber != again.PatientControlNumber {
				t.Fatalf("submission = %+v, want a new Claim", filed)
			}
		})
	}
}

func TestDepartedDoula_AChangedVisitStillUpdatesItsCorrection(t *testing.T) {
	for how, departure := range departures {
		t.Run(how, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			v := e.sentFor(second)
			e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
			departure.leave(e, second)
			draft := e.correct(v.ClaimID)
			e.Exec(`UPDATE visits SET started_at = '2027-03-11T15:00:00Z' WHERE id = $1`, draft.Lines[0].VisitID)
			e.wantCodes(e.read(v.ClaimID), claim.CodeVisitChanged)

			reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+draft.Lines[0].LineID+"/from-visit", http.StatusOK, e.SignedIn)

			got := e.read(v.ClaimID)
			e.wantCodes(got)
			if got.Lines[0].ServiceDate != dayAfter {
				t.Fatalf("line = %+v", got.Lines[0])
			}
		})
	}
}

func TestDepartedDoula_ABirthAttestedOnASentClaimStaysAttested(t *testing.T) {
	for how, departure := range departures {
		t.Run(how, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			e.endPregnancy(visitDay)
			birth := e.visitBy(e.Engagement.ID, second.ID, visitDay, 300)
			e.setType(birth, typeBirth)
			v := e.draft(birth)
			reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+v.Lines[0].LineID+"/practitioner-attestation", http.StatusOK, e.As(second))
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
			departure.leave(e, second)

			draft := e.correct(v.ClaimID)
			e.wantCodes(draft)
			e.Exec(`UPDATE claim_lines SET service_date = $1 WHERE id = $2`, dayAfter, draft.Lines[0].LineID)
			e.refill(draft, 0, http.StatusOK)
			e.wantCodes(e.read(v.ClaimID))
			reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)

			e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
			e.drain()
			e.acknowledge(e.lastSubmission().PatientControlNumber, accepted())
			again := e.draft(birth)
			e.wantCodes(again)
			if by := again.Lines[0].AttestedByName; by == nil || *by != departure.shown {
				t.Fatalf("attested by = %v", by)
			}
		})
	}
}

func TestDepartedDoula_TheGroupsOwnStatementIsStillAskedFor(t *testing.T) {
	for how, departure := range departures {
		t.Run(how, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			v := e.sentFor(second)
			e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
			departure.leave(e, second)

			e.signGroupStatement("2026-03-15")
			e.wantCodes(e.correct(v.ClaimID), codeGroupExpired)
			e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})

			e.signGroupStatement(signedAfter)
			e.wantCodes(e.read(v.ClaimID), codeGroupGap)

			e.signGroupStatement("2027-01-05")
			e.wantCodes(e.read(v.ClaimID))
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			e.wantFiledUnderSecond()
		})
	}
}
