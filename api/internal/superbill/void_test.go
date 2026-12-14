package superbill_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

const (
	voidKey  = "33333333-3333-4333-8333-333333333333"
	draftKey = "44444444-4444-4444-8444-444444444444"
	againKey = "55555555-5555-4555-8555-555555555555"
)

func (e *env) voidURL(id string) string { return e.base() + "/" + id + "/void" }

func (e *env) voidWith(id, reason, key string) (int, []byte) {
	e.T.Helper()
	resp := reqtest.Do(e.T, http.MethodPost, e.voidURL(id), e.SignedIn, reqtest.JSON(superbill.VoidRequest{Reason: reason}), reqtest.Header("Idempotency-Key", key)) //nolint:bodyclose // ReadBody closes the body
	status := resp.StatusCode
	return status, reqtest.ReadBody(e.T, resp)
}

func (e *env) void(id, reason string) superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, http.MethodPost, e.voidURL(id), http.StatusOK, e.SignedIn,
		reqtest.JSON(superbill.VoidRequest{Reason: reason}), reqtest.Header("Idempotency-Key", voidKey))
}

func TestVoid_StampsWhoWhenAndWhyAndKeepsTheRecord(t *testing.T) {
	e := newEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)

	got := e.void(draft.SuperbillID, "  Wrong dates of service  ")

	if got.Status != superbill.StatusVoided || got.Reference == nil || *got.Reference != firstReference || len(got.Lines) != 1 {
		t.Fatalf("view = %+v, want a voided SB-0001 that keeps its line", got)
	}
	if got.VoidReason == nil || *got.VoidReason != "Wrong dates of service" || got.VoidedAt == nil || got.VoidedByName == nil || *got.VoidedByName != e.Staff.Name {
		t.Fatalf("void stamp = %v %v %v, want the trimmed reason, an instant and the actor's name", got.VoidReason, got.VoidedAt, got.VoidedByName)
	}
	by := testdb.Scalar[string](t, e.DB.Admin, `SELECT voided_by::text FROM superbills WHERE id = $1`, draft.SuperbillID)
	live := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM superbill_lines WHERE superbill_id = $1 AND live`, draft.SuperbillID)
	if by != e.Staff.ID || live != 0 {
		t.Fatalf("voided_by %s, live lines %d, want the actor and none", by, live)
	}
}

func TestVoid_FreesTheVisitsAndStopsTheChargesCounting(t *testing.T) {
	e := newEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	if again := e.startDraft(); len(again.Lines) != 0 || again.OnOtherSuperbillCents != 5000 {
		t.Fatalf("before the void a new draft = %+v, want no Visits and 5000 on the other Superbill", again)
	}

	e.void(draft.SuperbillID, "Wrong dates")

	next := e.startDraft()
	if len(next.Lines) != 1 || next.OnOtherSuperbillCents != 0 || next.LeftCents != next.AmountPaidCents {
		t.Fatalf("after the void a new draft = %+v, want the Visit back and no charges counted", next)
	}
}

func TestVoid_ACorrectedSuperbillMayChargeWhatTheVoidedOneDid(t *testing.T) {
	e := newEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	e.void(draft.SuperbillID, "Wrong dates")

	next := e.startDraft()
	line := goodLine()
	line.VisitID = next.Lines[0].VisitID
	line.StaffID = next.Lines[0].StaffID
	line.ChargeCents = 10000
	line.Minutes = new(int)
	*line.Minutes = 70
	corrected := e.replace(next.SuperbillID, line)

	got := e.issueWithKey(corrected.SuperbillID, otherKey)
	if got.Status != superbill.StatusIssued || got.Reference == nil || *got.Reference != "SB-0002" {
		t.Fatalf("corrected = %+v, want SB-0002 issued for the whole amount paid", got)
	}
}

func TestVoid_WritesAnActivityEntryWithTheActorAndNoReason(t *testing.T) {
	e := newEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	e.void(draft.SuperbillID, "Nadia Haddad's dates were wrong")

	var actor, diff string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT actor_staff_id::text, diff::text FROM activity WHERE action = 'superbill_voided' AND subject_id = $1`, e.Engagement.ID,
	).Scan(&actor, &diff); err != nil {
		t.Fatal(err)
	}
	if actor != e.Staff.ID || !strings.Contains(diff, "SB-0001") || !strings.Contains(diff, draft.SuperbillID) || strings.Contains(diff, "Haddad") {
		t.Fatalf("actor %s diff %s, want the actor, the reference and no free text", actor, diff)
	}
}

func TestVoid_RefusesADraftAndAVoidedSuperbillAndAMissingReason(t *testing.T) {
	e := newEnv(t)
	e.fillDetails()
	draft := e.paidDraft()

	if status, _ := e.voidWith(draft.SuperbillID, "reason", draftKey); status != http.StatusConflict {
		t.Fatalf("void of a draft = %d, want 409", status)
	}
	e.issue(draft.SuperbillID)
	for i, reason := range []string{"", "   ", strings.Repeat("a", superbill.MaxVoidReasonRunes+1)} {
		if status, _ := e.voidWith(draft.SuperbillID, reason, fmt.Sprintf("66666666-6666-4666-8666-66666666666%d", i)); status != http.StatusBadRequest {
			t.Fatalf("void with reason of %d characters = %d, want 400", len(reason), status)
		}
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(draft.SuperbillID), http.StatusBadRequest, e.SignedIn,
		reqtest.RawJSON([]byte("{")), reqtest.Header("Idempotency-Key", "77777777-7777-4777-8777-777777777777"))
	e.void(draft.SuperbillID, "first")
	if status, _ := e.voidWith(draft.SuperbillID, "again", againKey); status != http.StatusConflict {
		t.Fatalf("second void = %d, want 409", status)
	}
	missing := "00000000-0000-4000-8000-000000000000"
	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(missing), http.StatusNotFound, e.SignedIn,
		reqtest.JSON(superbill.VoidRequest{Reason: "x"}), reqtest.Header("Idempotency-Key", againKey[:len(againKey)-1]+"6"))
	if n := e.activityCount("superbill_voided"); n != 1 {
		t.Fatalf("voided entries = %d, want only the successful void", n)
	}
}

func TestVoid_ARepeatedKeyReplaysTheFirstAnswerAndVoidsOnce(t *testing.T) {
	e := newEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)

	firstStatus, firstBody := e.voidWith(draft.SuperbillID, "typo", voidKey)
	secondStatus, secondBody := e.voidWith(draft.SuperbillID, "typo", voidKey)

	if firstStatus != http.StatusOK || secondStatus != http.StatusOK || string(firstBody) != string(secondBody) {
		t.Fatalf("statuses %d and %d, want 200 twice with one body", firstStatus, secondStatus)
	}
	if n := e.activityCount("superbill_voided"); n != 1 {
		t.Fatalf("voided entries = %d, want 1", n)
	}
}

func TestVoid_AnAdminMayVoid(t *testing.T) {
	e := newEnvAs(t, []fixture.StaffOption{fixture.Admin()})
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	if got := e.void(draft.SuperbillID, "typo"); got.Status != superbill.StatusVoided {
		t.Fatalf("status %q, want voided", got.Status)
	}
}

func TestVoid_StaffSeeTheVoidedSuperbillOnTheEngagementWithItsReason(t *testing.T) {
	e := newEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	e.void(draft.SuperbillID, "Wrong dates")

	list := reqtest.Expect[superbill.ListResponse](t, http.MethodGet, e.base(), http.StatusOK, e.SignedIn)
	if len(list.Items) != 1 || list.Items[0].Status != superbill.StatusVoided || list.Items[0].VoidReason == nil ||
		*list.Items[0].VoidReason != "Wrong dates" || list.Items[0].VoidedAt == nil {
		t.Fatalf("list = %+v, want the voided Superbill with its reason", list.Items)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.pdfURL(draft.SuperbillID), http.StatusNotFound, e.SignedIn)
}

func TestVoid_TheClientNoLongerSeesOrDownloadsTheVoidedSuperbill(t *testing.T) {
	e := newPortalEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	pdf := e.portalURL(e.Engagement.ID, "/"+draft.SuperbillID+"/pdf")
	reqtest.ExpectStatus(t, http.MethodGet, pdf, http.StatusOK, e.AsClient)

	e.void(draft.SuperbillID, "Wrong dates")

	got := reqtest.Expect[superbill.PortalList](t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, e.AsClient)
	if len(got.Items) != 0 {
		t.Fatalf("items = %v, want the voided Superbill gone from her list", got.Items)
	}
	reqtest.ExpectStatus(t, http.MethodGet, pdf, http.StatusNotFound, e.AsClient)
}
