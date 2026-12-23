package claim_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func (e *env) visitOptions() []claim.VisitOption {
	e.T.Helper()
	return reqtest.Expect[claim.VisitsResponse](e.T, http.MethodGet, e.base()+"/visits", http.StatusOK, e.SignedIn).Items
}

func TestVisits_SaysWhichVisitsCanBePickedAndWhyNot(t *testing.T) {
	e := newEnv(t)
	free := e.visit("2027-03-05", 45)
	onClaim := e.visit("2027-03-01", 45)
	e.draft(onClaim)
	onSuperbill := e.visit("2027-03-02", 45)
	e.Exec(`INSERT INTO visit_billing_claims (practice_id, visit_id, kind, record_id, line_id) VALUES ($1, $2, 'superbill', gen_random_uuid(), gen_random_uuid())`,
		e.Practice.ID, onSuperbill)
	beforePayer := e.visit("2026-12-20", 45)
	notYet := e.visit("2027-04-30", 45)

	items := e.visitOptions()
	byID := map[string]claim.VisitOption{}
	for _, o := range items {
		byID[o.VisitID] = o
	}
	want := map[string]claim.ReasonCode{free: "", onClaim: claim.ReasonOnClaim, onSuperbill: claim.ReasonOnSuperbill, beforePayer: claim.ReasonNoPayer, notYet: claim.ReasonNotYet}
	for id, reason := range want {
		o := byID[id]
		if o.ReasonCode != reason || o.Pickable != (reason == "") || (reason != "") != (o.Reason != nil) {
			t.Errorf("visit %s = %+v, want reason %q", id, o, reason)
		}
	}
	if o := byID[free]; o.ServiceDate != "2027-03-05" || o.PayerName == "" || o.RenderingName != doulaName || o.Minutes == nil || *o.Minutes != 45 {
		t.Errorf("free visit = %+v", o)
	}
	if items[0].VisitID != notYet || items[1].VisitID != free {
		t.Errorf("newest first: got %s then %s", items[0].VisitID, items[1].VisitID)
	}
}

func TestVisits_ADoulaCannotPickAnotherDoulasVisitOrOneWithAPayerWeCannotSendTo(t *testing.T) {
	e := newEnvAs(t, []fixture.StaffOption{fixture.Doula()}, fixture.Attached())
	colleague := e.Colleague(fixture.Doula())
	theirs := e.visitBy(e.Engagement.ID, colleague.ID, visitDay, 45)
	items := e.visitOptions()
	if len(items) != 1 || items[0].VisitID != theirs || items[0].ReasonCode != claim.ReasonNotYours {
		t.Fatalf("items = %+v", items)
	}

	e.clearPayers()
	e.payer("medicaid_managed_care", "no-such-plan", "2027-01-01", false)
	mine := e.visit("2027-03-11", 45)
	for _, o := range e.visitOptions() {
		if o.VisitID == mine && o.ReasonCode != claim.ReasonPayerNotBillable {
			t.Fatalf("mine = %+v", o)
		}
	}
}

func TestVisits_ANoRoleStaffMemberIsRefused(t *testing.T) {
	e := newEnvAs(t, []fixture.StaffOption{fixture.NoRole()})
	reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/visits", http.StatusForbidden, e.SignedIn)
}

func TestDraft_RefusesAVisitThatHasNotHappenedYet(t *testing.T) {
	e := newEnv(t)
	e.draftRefused(http.StatusConflict, e.visit("2027-04-30", 45))
}

var twoAM = today.Add(-10 * time.Hour)

// goesOn moves a Visit to 10pm to 6am, with no length recorded.
func (e *env) goesOn(visitID string) {
	e.T.Helper()
	e.Exec(`UPDATE visits SET started_at = NULL, duration_minutes = NULL, scheduled_at = $2, scheduled_end_at = $3 WHERE id = $1`,
		visitID, twoAM.Add(-4*time.Hour), twoAM.Add(4*time.Hour))
}

func TestSend_At2amRefusesAVisitMovedSinceTheClaimWasDrafted(t *testing.T) {
	e := newEnv(t, fixture.At(twoAM))
	id := e.visit(visitDay, 45)
	v := e.draft(id)
	e.goesOn(id)

	if got := codes(e.read(v.ClaimID)); !slices.Contains(got, string(claim.ReasonNotYet)) || slices.Contains(got, claim.CodeVisitChanged) {
		t.Fatalf("problems = %v, want not_yet and no offer to fill the line again", got)
	}
	e.refill(v, 0, http.StatusOK)
	if got := e.read(v.ClaimID).Lines[0].ServiceDate; got != visitDay {
		t.Fatalf("the line was filled again to %s while its Visit goes on", got)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})

	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 180 WHERE id = $1`, id)
	if got := codes(e.read(v.ClaimID)); slices.Contains(got, string(claim.ReasonNotYet)) {
		t.Fatalf("problems = %v, want the Visit over once its length is recorded", got)
	}
}

func TestSend_At2amRefusesToSendAgainAVisitMovedSinceItWasFrozen(t *testing.T) {
	e := newEnv(t, fixture.At(twoAM))
	id := e.visit(visitDay, 45)
	v := e.draft(id)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Refused, Status: 401, Message: msgDown})
	e.drain()
	e.goesOn(id)

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	if n := e.submissions("pending"); n != 0 {
		t.Fatalf("pending = %d, want nothing queued while the Visit goes on", n)
	}

	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 180 WHERE id = $1`, id)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
}

func TestSend_AWithdrawalIsSentAgainWhateverItsVisitSaysNow(t *testing.T) {
	e := newEnv(t)
	v := e.partlyPaid()
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Refused, Status: 401, Message: msgDown})
	e.drain()
	e.Exec(`UPDATE visits SET started_at = NULL, duration_minutes = NULL, scheduled_at = $2 WHERE id = $1`, v.Lines[0].VisitID, today.Add(time.Hour))

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})

	if n := e.submissions("pending"); n != 1 {
		t.Fatalf("pending = %d, want the withdrawal queued again", n)
	}
}

func TestDraft_RefusesAVisitStillGoingOnUntilItsLengthIsRecorded(t *testing.T) {
	e := newEnv(t)
	goingOn := e.visit("2027-03-05", 0)
	e.Exec(`UPDATE visits SET started_at = NULL, scheduled_at = $2, scheduled_end_at = $3 WHERE id = $1`,
		goingOn, today.Add(-4*time.Hour), today.Add(4*time.Hour))

	if o := e.visitOptions()[0]; o.ReasonCode != claim.ReasonNotYet || *o.Reason != "This Visit is not over yet" {
		t.Fatalf("option = %+v, want it held until it is over", o)
	}
	e.draftRefused(http.StatusConflict, goingOn)

	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 60 WHERE id = $1`, goingOn)
	if o := e.visitOptions()[0]; !o.Pickable {
		t.Fatalf("option = %+v, want it offered once its length is recorded", o)
	}
	e.draft(goingOn)
}
