package clearinghouse_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
)

func seamDo(t *testing.T, h http.Handler, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), method, path, strings.NewReader(body)))
	return rec
}

func TestSeam_ScriptsEveryMethodAndReadsTheCallLog(t *testing.T) {
	f := clearinghouse.NewFake()
	h := clearinghouse.Seam(f)
	for method, value := range map[string]string{
		clearinghouse.MethodCheckEligibility:            `{"Plans":[{"Name":"X","Active":true}]}`,
		clearinghouse.MethodCreateEnrollment:            `{"ID":"e1"}`,
		clearinghouse.MethodFindProvider:                `{"ID":"p1","PracticeID":"practice-1"}`,
		clearinghouse.MethodRegisterProvider:            `{"ID":"p1"}`,
		clearinghouse.MethodSubmitEnrollment:            `{"ID":"e1"}`,
		clearinghouse.MethodRetrieveEnrollment:          `{"ID":"e1","Status":"live"}`,
		clearinghouse.MethodCompleteEnrollmentTask:      `{"DocumentID":"d"}`,
		clearinghouse.MethodDownloadEnrollmentDocument:  `"JVBERg=="`,
		clearinghouse.MethodSubmitClaim:                 `{"Accepted":true}`,
		clearinghouse.MethodCheckClaimStatus:            `{}`,
		clearinghouse.MethodRetrieveClaimAcknowledgment: `[{"PatientControlNumber":"p"}]`,
		clearinghouse.MethodRetrieveRemittance:          `{"TraceNumber":"t"}`,
	} {
		rec := seamDo(t, h, http.MethodPost, clearinghouse.SeamPrefix+"script", `{"Method":"`+method+`","Value":`+value+`}`)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("%s: %d %s", method, rec.Code, rec.Body)
		}
	}
	got, err := f.RetrieveEnrollment(context.Background(), "e1")
	if err != nil || got.Status != clearinghouse.EnrollmentLive {
		t.Fatalf("scripted answer = %+v, %v", got, err)
	}
	if rec := seamDo(t, h, http.MethodGet, clearinghouse.SeamPrefix+"calls?method="+clearinghouse.MethodRetrieveEnrollment, ""); !strings.Contains(rec.Body.String(), "e1") {
		t.Errorf("filtered calls = %s", rec.Body)
	}
	if rec := seamDo(t, h, http.MethodGet, clearinghouse.SeamPrefix+"calls", ""); rec.Code != http.StatusOK {
		t.Errorf("calls = %d", rec.Code)
	}
}

func TestSeam_ScriptsAFailureAndRefusesWhatItCannotRead(t *testing.T) {
	f := clearinghouse.NewFake()
	h := clearinghouse.Seam(f)
	if rec := seamDo(t, h, http.MethodPost, clearinghouse.SeamPrefix+"script",
		`{"Method":"SubmitClaim","Error":{"Kind":"unavailable","Message":"down"}}`); rec.Code != http.StatusNoContent {
		t.Fatalf("error script = %d", rec.Code)
	}
	if _, err := f.SubmitClaim(context.Background(), clearinghouse.ClaimSubmission{}); !clearinghouse.IsRetryable(err) {
		t.Errorf("err = %v, want the scripted retryable failure", err)
	}
	for _, body := range []string{`not json`, `{"Method":"Nope","Value":{}}`, `{"Method":"SubmitClaim","Value":"x"}`} {
		if rec := seamDo(t, h, http.MethodPost, clearinghouse.SeamPrefix+"script", body); rec.Code != http.StatusBadRequest {
			t.Errorf("%s = %d, want 400", body, rec.Code)
		}
	}
}
