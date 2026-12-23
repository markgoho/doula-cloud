package engagement_test

import (
	"fmt"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

const (
	fieldKind   = "kind"
	fieldPlan   = "plan"
	fieldMember = "memberId"
	memberID    = "AB12345C"
	fieldFrom   = "effectiveFrom"
	factPayer   = "payer"
	marchFirst  = "2027-03-01"
	nyMedicaid  = "New York Medicaid"
	nyFFSPlan   = "medicaid-ny"
	nyPlan      = "mmc-ny-fidelis"
)

var payerKeys atomic.Int64

func nextPayerKey() string {
	return fmt.Sprintf("00000000-0000-4000-8000-%012d", payerKeys.Add(1))
}

func medicaid(from string) engagement.PayerRequest {
	return engagement.PayerRequest{Kind: engagement.PayerMedicaidFFS, Jurisdiction: "NY", MemberID: memberID, Sex: "F", EffectiveFrom: from}
}

func (e *env) postPayer(engagementID string, req engagement.PayerRequest, want int) engagement.PayerPeriod {
	e.T.Helper()
	return reqtest.Expect[engagement.PayerPeriod](e.T, http.MethodPost, e.urlOf(engagementID, "/payer-periods"), want, e.SignedIn,
		reqtest.JSON(req), reqtest.Header("Idempotency-Key", nextPayerKey()))
}

func (e *env) recordPayer(req engagement.PayerRequest, want int) engagement.PayerPeriod {
	e.T.Helper()
	return e.postPayer(e.Engagement.ID, req, want)
}

func (e *env) endPayer(periodID, day string, want int) engagement.PayerPeriod {
	e.T.Helper()
	return reqtest.Expect[engagement.PayerPeriod](e.T, http.MethodPost, e.engagementURL("/payer-periods/"+periodID+"/end"), want, e.SignedIn,
		reqtest.JSON(engagement.PayerEndRequest{EffectiveTo: day}), reqtest.Header("Idempotency-Key", nextPayerKey()))
}

func (e *env) payers() []engagement.PayerPeriod {
	e.T.Helper()
	return reqtest.Expect[engagement.PayerListResponse](e.T, http.MethodGet, e.engagementURL("/payer-periods"), http.StatusOK, e.SignedIn).Items
}

func TestRecordPayerHandler_RolesMayRecord(t *testing.T) {
	eachFactWriter(t, func(t *testing.T, e *env, wantOK bool) {
		e.recordPayer(medicaid(periodStart), okOrCreated(wantOK))
		wantRows, wantEntries := 0, 0
		if wantOK {
			wantRows, wantEntries = 1, 1
		}
		var rows int
		if err := e.DB.Admin.QueryRowContext(t.Context(), `SELECT count(*) FROM payer_periods WHERE engagement_id = $1`, e.Engagement.ID).Scan(&rows); err != nil {
			t.Fatal(err)
		}
		if rows != wantRows || e.countActivity("payer_recorded") != wantEntries {
			t.Fatalf("rows = %d, entries = %d, want %d of each", rows, e.countActivity("payer_recorded"), wantRows)
		}
	})
}

func okOrCreated(allowed bool) int {
	if allowed {
		return http.StatusCreated
	}
	return http.StatusForbidden
}

func TestRecordPayerHandler_TheClientWritesNothing(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.WithPortalLogin()))
	reqtest.ExpectStatus(t, http.MethodPost, e.engagementURL("/payer-periods"), http.StatusUnauthorized,
		e.As(e.Engagement.Client), reqtest.JSON(medicaid(periodStart)), reqtest.Header("Idempotency-Key", nextPayerKey()))
}

func TestRecordPayerHandler_SealsTheDiffAndKeepsTheMemberIDOutOfThePlaintext(t *testing.T) {
	e := newEnv(t)
	p := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	if p.Plan != nyFFSPlan || p.PlanName == "" || p.MemberID != memberID || p.Confirmed {
		t.Fatalf("period = %+v, want the NY fee-for-service plan, unconfirmed", p)
	}

	var stored []byte
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT diff FROM activity WHERE subject_id = $1 AND action = 'payer_recorded'`, e.Engagement.ID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if !clientkey.IsSealed(stored) || strings.Contains(string(stored), memberID) {
		t.Fatalf("stored diff = %s, want a sealed envelope without the member ID", stored)
	}

	if entry := e.entryOf(e.Staff, activity.ActionPayerRecorded, e.Staff.Name); entry.Facts.Values[factPayer] != nyMedicaid {
		t.Fatalf("entry says %v, want who pays", entry.Facts.Values)
	}
}

func TestRecordPayerHandler_ChangeFromADateClosesTheLastDayBefore(t *testing.T) {
	e := newEnv(t)
	first := e.recordPayer(medicaid(periodStart), http.StatusCreated)

	changed := medicaid(marchFirst)
	changed.Kind, changed.Plan = engagement.PayerMedicaidManaged, nyPlan
	second := e.recordPayer(changed, http.StatusCreated)

	got := e.payers()
	if len(got) != 2 || got[0].ID != first.ID || got[0].EffectiveTo != "2027-02-28" || got[1].ID != second.ID || got[1].EffectiveTo != "" {
		t.Fatalf("periods = %+v, want the first closed on 2027-02-28 and the second open", got)
	}
	if e.countActivity("payer_recorded") != 1 || e.countActivity("payer_changed") != 1 {
		t.Fatal("want one payer_recorded and one payer_changed entry")
	}
}

func TestRecordPayerHandler_RefusesAnOverlapInTheHandlerAndTheDatabase(t *testing.T) {
	e := newEnv(t)
	first := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	e.endPayer(first.ID, "2027-06-30", http.StatusOK)

	for _, from := range []string{marchFirst, periodStart, "2026-12-01"} {
		if body := e.recordPayer(medicaid(from), http.StatusConflict); body.ID != "" {
			t.Fatalf("from %s recorded %+v", from, body)
		}
	}
	e.recordPayer(medicaid("2027-07-01"), http.StatusCreated)

	_, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO payer_periods (practice_id, engagement_id, kind, effective_from, effective_to)
		 VALUES ($1, $2, 'private_pay', '2027-02-01', '2027-02-10')`, e.Practice.ID, e.Engagement.ID)
	if err == nil || !strings.Contains(err.Error(), "payer_periods_never_overlap") {
		t.Fatalf("direct insert err = %v, want the EXCLUDE constraint to refuse it", err)
	}
}

func TestRecordPayerHandler_RefusesWhatItCannotRecord(t *testing.T) {
	e := newEnv(t)
	cases := map[string]struct {
		mutate func(*engagement.PayerRequest)
		field  string
	}{
		"unknown kind":          {func(r *engagement.PayerRequest) { r.Kind = "cash" }, fieldKind},
		"no date":               {func(r *engagement.PayerRequest) { r.EffectiveFrom = "" }, fieldFrom},
		"no state":              {func(r *engagement.PayerRequest) { r.Jurisdiction = "" }, "jurisdiction"},
		"plan of another kind":  {func(r *engagement.PayerRequest) { r.Plan = nyPlan }, fieldPlan},
		"managed care unknown":  {func(r *engagement.PayerRequest) { r.Kind, r.Plan = engagement.PayerMedicaidManaged, "nope" }, fieldPlan},
		"no member id":          {func(r *engagement.PayerRequest) { r.MemberID = "" }, fieldMember},
		"member id with spaces": {func(r *engagement.PayerRequest) { r.MemberID = "AB 123" }, fieldMember},
		"member id too long":    {func(r *engagement.PayerRequest) { r.MemberID = strings.Repeat("1", 65) }, fieldMember},
		"no sex":                {func(r *engagement.PayerRequest) { r.Sex = "" }, "sex"},
		"commercial plan unknown": {func(r *engagement.PayerRequest) {
			r.Kind, r.Plan = engagement.PayerCommercial, "medicaid-ny"
		}, fieldPlan},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			req := medicaid(periodStart)
			tc.mutate(&req)
			body := reqtest.Expect[struct {
				Code    apierr.Code       `json:"code"`
				Details map[string]string `json:"details"`
			}](t, http.MethodPost, e.engagementURL("/payer-periods"), http.StatusBadRequest, e.SignedIn,
				reqtest.JSON(req), reqtest.Header("Idempotency-Key", nextPayerKey()))
			if _, ok := body.Details[tc.field]; !ok {
				t.Fatalf("details = %v, want a refusal on %s", body.Details, tc.field)
			}
		})
	}
	if len(e.payers()) != 0 {
		t.Fatal("a refused Payer was recorded")
	}
}

func TestRecordPayerHandler_RecordsTheOtherKinds(t *testing.T) {
	e := newEnv(t)
	e.recordPayer(engagement.PayerRequest{Kind: engagement.PayerPrivatePay, Plan: "ignored", MemberID: "ignored", EffectiveFrom: periodStart}, http.StatusCreated)
	tricare := e.recordPayer(engagement.PayerRequest{Kind: engagement.PayerTricare, MemberID: "123456789", Sex: "M", EffectiveFrom: "2027-02-01"}, http.StatusCreated)
	if tricare.Plan != "" {
		t.Fatalf("tricare = %+v", tricare)
	}
	e.recordPayer(engagement.PayerRequest{Kind: engagement.PayerCommercial, MemberID: "X1", Sex: "U", EffectiveFrom: marchFirst}, http.StatusCreated)
	got := e.payers()
	if len(got) != 3 || got[0].MemberID != "" || got[0].Plan != "" {
		t.Fatalf("periods = %+v, want private pay to hold nothing", got)
	}
}

func TestRecordPayerHandler_RefusesAnErasedClient(t *testing.T) {
	e := newEnv(t)
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	e.recordPayer(medicaid(periodStart), http.StatusConflict)
}

func TestRecordPayerHandler_RefusesAnUnreadableRequest(t *testing.T) {
	e := newEnv(t)
	e.refusesAnUnreadableRequest(t, http.MethodPost, "/payer-periods", reqtest.JSON(medicaid(periodStart)))
}

func TestEndPayerHandler(t *testing.T) {
	e := newEnv(t)
	p := e.recordPayer(medicaid(periodStart), http.StatusCreated)

	e.endPayer(p.ID, "not a day", http.StatusBadRequest)
	e.endPayer(p.ID, "2026-12-31", http.StatusBadRequest)
	e.endPayer("00000000-0000-0000-0000-000000000000", "2027-02-01", http.StatusNotFound)
	ended := e.endPayer(p.ID, "2027-02-01", http.StatusOK)
	if ended.EffectiveTo != "2027-02-01" {
		t.Fatalf("ended = %+v", ended)
	}
	e.endPayer(p.ID, marchFirst, http.StatusConflict)
	if e.countActivity("payer_ended") != 1 {
		t.Fatal("want one payer_ended entry")
	}
}

func TestEndPayerHandler_ContractorAndErasedAreRefused(t *testing.T) {
	eachFactWriter(t, func(t *testing.T, e *env, wantOK bool) {
		e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, member_id, sex, effective_from)
		        VALUES ($1, $2, 'tricare', 'M1', 'F', '2027-01-01')`, e.Practice.ID, e.Engagement.ID)
		var id string
		if err := e.DB.Admin.QueryRowContext(t.Context(), `SELECT id FROM payer_periods WHERE engagement_id = $1`, e.Engagement.ID).Scan(&id); err != nil {
			t.Fatal(err)
		}
		want := http.StatusForbidden
		if wantOK {
			want = http.StatusOK
		}
		e.endPayer(id, "2027-02-01", want)
	})
	e := newEnv(t)
	p := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	e.endPayer(p.ID, "2027-02-01", http.StatusConflict)
}

func TestPayerOfferHandler(t *testing.T) {
	e := newEnv(t)
	offer := func(engagementID string) *engagement.PayerOffer {
		return reqtest.Expect[engagement.PayerOfferResponse](t, http.MethodGet, e.urlOf(engagementID, "/payer-offer"), http.StatusOK, e.SignedIn).Offer
	}
	next := e.AnotherEngagement(fixture.ForClient(e.Engagement.Client))
	if offer(next.ID) != nil {
		t.Fatal("offered a Payer before the Client had one")
	}

	e.recordPayer(medicaid(periodStart), http.StatusCreated)
	got := offer(next.ID)
	if got == nil || got.MemberID != memberID || got.Plan != nyFFSPlan || got.Sex != "F" {
		t.Fatalf("offer = %+v", got)
	}
	if n := len(reqtest.Expect[engagement.PayerListResponse](t, http.MethodGet, e.urlOf(next.ID, "/payer-periods"), http.StatusOK, e.SignedIn).Items); n != 0 {
		t.Fatalf("the offer copied %d periods silently", n)
	}
	if offer(e.Engagement.ID) != nil {
		t.Fatal("an Engagement was offered its own Payer")
	}
	other := e.AnotherEngagement()
	if offer(other.ID) != nil {
		t.Fatal("another Client's Payer was offered")
	}
}

func TestPayerOfferHandler_RefusesAContractor(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.ContractorDoulaCase.Opts...))
	reqtest.ExpectStatus(t, http.MethodGet, e.engagementURL("/payer-offer"), http.StatusForbidden, e.SignedIn)
}

func TestPayerPeriodsHoldNoPrivatePayDetail(t *testing.T) {
	e := newEnv(t)
	_, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO payer_periods (practice_id, engagement_id, kind, member_id, effective_from) VALUES ($1, $2, 'private_pay', 'X', '2027-01-01')`,
		e.Practice.ID, e.Engagement.ID)
	if err == nil {
		t.Fatal("private pay with a member ID was stored")
	}
}

func TestRecordSealedFact_SealsAFactFromAnotherPackageUnderTheClientsKey(t *testing.T) {
	e := newEnv(t)
	tx, err := e.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := engagement.RecordSealedFact(t.Context(), tx, e.Practice.ID, e.Engagement.ID, activity.StaffActor(e.Staff.ID),
		activity.ActionClaimSubmitted, map[string]any{fieldMember: memberID, activity.DiffKeyClaimID: "claim-1"}); err != nil {
		_ = tx.Rollback()
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}

	var stored []byte
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT diff FROM activity WHERE subject_id = $1 AND action = 'claim_submitted'`, e.Engagement.ID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if !clientkey.IsSealed(stored) || strings.Contains(string(stored), memberID) {
		t.Fatalf("stored diff = %s, want a sealed envelope", stored)
	}
}
