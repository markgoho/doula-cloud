package engagement_test

import (
	"encoding/json/v2"
	"io"
	"maps"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *env) recordAndEndPayer() {
	e.T.Helper()
	e.recordPayer(medicaid("2027-01-01"), http.StatusCreated)
	changed := medicaid("2027-03-01")
	changed.Kind, changed.Plan = engagement.PayerMedicaidManaged, nyPlan
	second := e.recordPayer(changed, http.StatusCreated)
	e.endPayer(second.ID, "2027-06-30", http.StatusOK)
}

// payerFacts is the values each Payer entry in body carries, by action, and
// fails on a body that holds what is sealed.
func payerFacts(t *testing.T, body []byte) map[string]map[string]any {
	t.Helper()
	for _, sealed := range []string{memberID, `"memberId"`, `"sex"`, `"enc"`} {
		if strings.Contains(string(body), sealed) {
			t.Errorf("the feed holds %s: %s", sealed, body)
		}
	}
	var page activityfeed.PracticeListResponse
	if err := json.Unmarshal(body, &page); err != nil {
		t.Fatal(err)
	}
	got := map[string]map[string]any{}
	for _, item := range page.Items {
		if !strings.HasPrefix(item.Action, "payer_") {
			continue
		}
		got[item.Action] = map[string]any{}
		if item.Facts != nil {
			if item.Facts.Kind != activity.DetailPayer {
				t.Errorf("%s facts kind = %q", item.Action, item.Facts.Kind)
			}
			for key, value := range item.Facts.Values {
				got[item.Action][key] = value
			}
		}
	}
	return got
}

func (e *env) readBody(url string, want int, session reqtest.Option) []byte {
	e.T.Helper()
	resp := reqtest.Get(e.T, url, session)
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	if err != nil || resp.StatusCode != want {
		e.T.Fatalf("status = %d (%v), want %d: %s", resp.StatusCode, err, want, body)
	}
	return body
}

// Who reads a sealed Payer entry's values is who reaches the Engagement:
// everyone inside the Practice, and a contractor Doula only while attached
// (ADR-0008), as ListPayerHandler decides for the Payer itself.
func TestPayerActivity_OnlyWhoReachesTheCareReadsItsValues(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.recordAndEndPayer()

	attached := e.Colleague(fixture.Contractor())
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, attached.ID)
	ended := e.Colleague(fixture.Contractor())
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, ended.ID)
	e.Exec(`UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = 'taken_off' WHERE staff_id = $1`, ended.ID)

	want := map[string]map[string]any{
		"payer_recorded": {"payer": "New York Medicaid", "effectiveFrom": "2027-01-01"},
		"payer_changed":  {"payerBefore": "New York Medicaid", "payer": "Fidelis Care", "effectiveFrom": "2027-03-01"},
		"payer_ended":    {"payer": "Fidelis Care", "effectiveTo": "2027-06-30"},
	}
	for name, tc := range map[string]struct {
		who   fixture.StaffRecord
		reads bool
	}{
		"the Owner":                          {e.Staff, true},
		"an Admin":                           {e.Colleague(fixture.AdminCase.Opts...), true},
		"an employed Doula":                  {e.Colleague(fixture.EmployeeDoulaCase.Opts...), true},
		"Staff with no role":                 {e.Colleague(fixture.NoRoleCase.Opts...), true},
		"a contractor on this care":          {attached, true},
		"a contractor whose work here ended": {ended, false},
		"a contractor who was never on it":   {e.Colleague(fixture.Contractor()), false},
	} {
		t.Run(name, func(t *testing.T) {
			wantLedger := http.StatusNotFound
			if tc.reads {
				wantLedger = http.StatusOK
			}
			_ = e.readBody(e.engagementURL("/activity"), wantLedger, e.As(tc.who))
			for _, query := range []string{"?engagement=" + e.Engagement.ID, "?client=" + e.Engagement.Client.ID, ""} {
				got := payerFacts(t, e.readBody(e.PracticeURL("/activity"+query), http.StatusOK, e.As(tc.who)))
				if !tc.reads {
					if len(got) != 0 {
						t.Errorf("%q: got %v, want no Payer entry", query, got)
					}
					continue
				}
				if !maps.EqualFunc(got, want, maps.Equal[map[string]any, map[string]any]) {
					t.Errorf("%q: got %v, want %v", query, got, want)
				}
			}
		})
	}
}

func TestPayerActivity_StaffOfAnotherPracticeReadNothing(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.recordAndEndPayer()
	other := fixture.Practice(t, e.DB)
	stranger := fixture.Staff(t, e.DB, other, fixture.Owner())

	base := strings.TrimSuffix(e.PracticeURL(""), e.Practice.ID)
	query := "/activity?engagement=" + e.Engagement.ID
	if got := payerFacts(t, e.readBody(base+other.ID+query, http.StatusOK, e.As(stranger))); len(got) != 0 {
		t.Errorf("through their own Practice they read %v", got)
	}
	if got := payerFacts(t, e.readBody(base+e.Practice.ID+query, http.StatusForbidden, e.As(stranger))); len(got) != 0 {
		t.Errorf("through this Practice they read %v", got)
	}
}

func TestPayerActivity_AnErasedClientsEntryStaysAndSaysNothing(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.recordPayer(medicaid("2027-01-01"), http.StatusCreated)
	read := func() map[string]any {
		return payerFacts(t, e.readBody(e.PracticeURL("/activity?engagement="+e.Engagement.ID), http.StatusOK, e.SignedIn))["payer_recorded"]
	}

	e.Exec(`DELETE FROM client_data_keys WHERE client_id = $1`, e.Engagement.Client.ID)
	if got := read(); got == nil || len(got) != 0 {
		t.Errorf("with the key gone the entry reads %v, want it there with no values", got)
	}
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	if got := read(); got == nil || len(got) != 0 {
		t.Errorf("after the Erasure the entry reads %v, want it there with no values", got)
	}
}
