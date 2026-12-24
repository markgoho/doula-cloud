package main

import (
	"maps"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/medicaidbilling"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"

	"github.com/google/uuid"
)

// medicaidBillingWrite matches every write of the claims work (#335).
var medicaidBillingWrite = regexp.MustCompile(`/(claims|billing-setup|enrollment-tasks|program-enrollments|certification-statements?|claim-charges|payer-periods|payer-payments|billing-details|written-recommendations|telehealth-consents)(/|$)`)

const reasonRecordOnly = "a record DoulaCloud keeps; nothing is sent to a payer"

const practicePath = "/api/practices/{practiceId}/"

// openMedicaidBillingWrites are the ones that go through with the Flag off, each after practicePath.
var openMedicaidBillingWrites = map[string]string{
	"DELETE billing-setup/certification-statement/{signedOn}":      reasonRecordOnly,
	"DELETE engagements/{engagementId}/claims/{claimId}":           "removes a draft no payer has seen",
	"DELETE staff/{staffId}/certification-statement/{signedOn}":    reasonRecordOnly,
	"POST billing-setup/npi-checks/{checkId}/acceptance":           reasonRecordOnly,
	"POST billing-setup/signing-consent/withdraw":                  "takes back permission to sign; an Owner can always do that",
	"POST engagements/{engagementId}/payer-periods":                "any Practice records who pays; the eligibility check it would ask for is skipped",
	"POST engagements/{engagementId}/payer-periods/{periodId}/end": reasonRecordOnly,
	"POST clients/{clientId}/telehealth-consents":                  reasonRecordOnly,
	"POST clients/{clientId}/written-recommendations":              reasonRecordOnly,
	"PUT billing-details":                                          "a Superbill prints these",
	"PUT billing-setup/certification-statement":                    reasonRecordOnly,
	"PUT claim-charges":                                            reasonRecordOnly,
	"PUT enrollment-tasks/{taskId}/assignee":                       reasonRecordOnly,
	"PUT staff/{staffId}/certification-statement":                  reasonRecordOnly,
	"PUT staff/{staffId}/program-enrollments/{payerId}":            reasonRecordOnly,
}

// refusedMedicaidBillingWrites are the ones the Flag holds back.
var refusedMedicaidBillingWrites = []string{
	"POST billing-setup/agreement",
	"POST billing-setup/payer-enrollments",
	"POST billing-setup/payer-enrollments/send",
	"POST billing-setup/payer-enrollments/{enrollmentId}/send-again",
	"POST engagements/{engagementId}/claims",
	"POST engagements/{engagementId}/claims/{claimId}/check-status",
	"POST engagements/{engagementId}/claims/{claimId}/correct",
	"POST engagements/{engagementId}/claims/{claimId}/mailed",
	"POST engagements/{engagementId}/claims/{claimId}/mailed-again",
	"POST engagements/{engagementId}/claims/{claimId}/mailings/{mailingId}/correct",
	"POST engagements/{engagementId}/claims/{claimId}/next-payer",
	"POST engagements/{engagementId}/claims/{claimId}/paper-answer",
	"POST engagements/{engagementId}/claims/{claimId}/payer-answer",
	"POST engagements/{engagementId}/claims/{claimId}/refile",
	"POST engagements/{engagementId}/claims/{claimId}/remove-visits",
	"POST engagements/{engagementId}/claims/{claimId}/review-answer",
	"POST engagements/{engagementId}/claims/{claimId}/review-request",
	"POST engagements/{engagementId}/claims/{claimId}/send",
	"POST engagements/{engagementId}/claims/{claimId}/void",
	"POST engagements/{engagementId}/payer-periods/{periodId}/eligibility-check",
	"POST enrollment-tasks/{taskId}/completion",
	"PUT engagements/{engagementId}/claims/{claimId}/lines/{lineId}",
	"PUT engagements/{engagementId}/claims/{claimId}/lines/{lineId}/from-visit",
	"PUT engagements/{engagementId}/claims/{claimId}/lines/{lineId}/in-person-exception",
	"PUT engagements/{engagementId}/claims/{claimId}/lines/{lineId}/practitioner-attestation",
}

func TestMedicaidBillingFlag_EveryClaimsWriteIsHeldBackOrNamedAsOpen(t *testing.T) {
	_, _, writes := routes(testDeps())
	var held, open []string
	for _, route := range writes {
		switch pattern := strings.Replace(route.Pattern, practicePath, "", 1); {
		case route.Flag == flag.KeyMedicaidBilling:
			held = append(held, pattern)
		case medicaidBillingWrite.MatchString(route.Pattern):
			open = append(open, pattern)
		}
	}
	slices.Sort(held)
	slices.Sort(open)
	if want := slices.Sorted(slices.Values(refusedMedicaidBillingWrites)); !slices.Equal(held, want) {
		t.Errorf("held back =\n%q\nwant\n%q", held, want)
	}
	if want := slices.Sorted(maps.Keys(openMedicaidBillingWrites)); !slices.Equal(open, want) {
		t.Errorf("open =\n%q\nwant\n%q", open, want)
	}
}

// TestMedicaidBillingFlag_RefusesEachWriteWhileOff sends each held-back write
// through the real route table, as an Owner whose Practice has the Flag off,
// then on: off is one answer everywhere, and on is never that answer.
func TestMedicaidBillingFlag_RefusesEachWriteWhileOff(t *testing.T) {
	db, practice, origin, as := gatedPractice(t, fixture.Credits(1))
	engagement := fixture.Engagement(t, db, practice)
	path := func(pattern string) string {
		path := strings.NewReplacer("{practiceId}", practice.ID, "{engagementId}", engagement.ID).Replace(pattern)
		return regexp.MustCompile(`{\w+}`).ReplaceAllStringFunc(path, func(string) string { return uuid.NewString() })
	}
	keys := map[string]string{}
	for _, pattern := range refusedMedicaidBillingWrites {
		keys[pattern] = uuid.NewString()
	}
	send := func(t *testing.T, pattern string) (int, apierr.APIError) {
		t.Helper()
		method, route, _ := strings.Cut(pattern, " ")
		route = practicePath + route
		resp := reqtest.Do(t, method, origin+path(route), as, reqtest.RawJSON([]byte(`{}`)), reqtest.Header("Idempotency-Key", keys[pattern]))
		defer resp.Body.Close()
		if resp.StatusCode < http.StatusBadRequest {
			return resp.StatusCode, apierr.APIError{}
		}
		return resp.StatusCode, apierrtest.Decode(t, resp)
	}
	for _, pattern := range refusedMedicaidBillingWrites {
		t.Run("off/"+pattern, func(t *testing.T) {
			status, refusal := send(t, pattern)
			if status != http.StatusConflict || refusal.Code != apierr.CodeMedicaidBillingOff || refusal.Message != medicaidbilling.MsgOff {
				t.Fatalf("%d %+v, want 409 %s", status, refusal, apierr.CodeMedicaidBillingOff)
			}
		})
	}
	if got := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM engagement_attachments WHERE engagement_id = $1`, engagement.ID); got != 0 {
		t.Errorf("a refused write attached %d Doulas", got)
	}

	if _, err := db.Admin.ExecContext(t.Context(), `INSERT INTO flag_practices (flag_key, practice_id) VALUES ($1, $2)`, flag.KeyMedicaidBilling, practice.ID); err != nil {
		t.Fatal(err)
	}
	for _, pattern := range refusedMedicaidBillingWrites {
		t.Run("on/"+pattern, func(t *testing.T) {
			if status, refusal := send(t, pattern); refusal.Code == apierr.CodeMedicaidBillingOff {
				t.Fatalf("%d %+v with the Flag on and the key the refusal was sent under", status, refusal)
			}
		})
	}
}
