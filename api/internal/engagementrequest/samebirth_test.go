package engagementrequest_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagementrequest"
	"doula-cloud/api/internal/engagementstatus"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// One Client and one birth is one Engagement and one Credit (ADR-0090), so
// asking for more care for the same birth names the care that is there.
func TestRequestHandler_CareForTheSameBirth(t *testing.T) {
	const completed = `status = 'completed', ending_reason = 'care_complete', birth_outcome = 'live_birth', `
	for _, tc := range []struct {
		name   string
		care   string
		due    string
		isSame bool
	}{
		{"postpartum care while the birth is ahead", `due_date = current_date + 90`, "", true},
		{"postpartum care after the birth care ended", completed + `due_date = current_date - 60, pregnancy_ended_on = current_date - 58`, "", true},
		{"almost a year after the birth", completed + `pregnancy_ended_on = current_date - 360`, "", true},
		{"more than a year after the birth", completed + `pregnancy_ended_on = current_date - 368`, "", false},
		{"the same birth, dated a little apart", `due_date = date '2027-01-20'`, testDueDate, true},
		{"the next baby", completed + `pregnancy_ended_on = date '2026-02-01'`, testDueDate, false},
		{"care with no date, begun this month", `due_date = NULL`, "", true},
		{"an entry made in error", `status = 'completed', ending_reason = 'entered_in_error', birth_outcome = 'unknown', due_date = current_date`, "", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Owner()), funded)
			care := e.AnotherEngagement(fixture.ForClient(e.Client), fixture.Status(fixture.StatusActive))
			e.Exec(`UPDATE engagements SET due_date = NULL WHERE id = $1`, care.ID)
			e.Exec(`UPDATE engagements SET `+tc.care+` WHERE id = $1`, care.ID)
			status := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM engagements WHERE id = $1`, care.ID)
			body := engagementrequest.RequestBody{Kind: testKindPostpartum, DueDate: tc.due}
			if !tc.isSame {
				e.ask(body)
				return
			}

			before := creditLedgerCount(t, e.DB, e.Practice.ID)
			got := reqtest.Expect[engagementrequest.SameBirthResponse](t, http.MethodPost, e.askURL(e.Client.ID), http.StatusConflict, e.SignedIn, reqtest.JSON(body))

			if got.Code != apierr.CodeSameBirth || got.EngagementID != care.ID || got.Kind != testKindBirth || got.Status != engagementstatus.Status(status) || got.Message == "" {
				t.Errorf("answer = %+v, want the %s birth care %s", got, status, care.ID)
			}
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM engagement_requests`); n != 0 || creditLedgerCount(t, e.DB, e.Practice.ID) != before {
				t.Errorf("requests = %d, want none and no Credit spent", n)
			}

			body.DifferentBirth = true
			if out := e.ask(body); out.EngagementID == "" {
				t.Errorf("a different birth = %+v, want its own Engagement", out)
			}
		})
	}
}

// Two asks can wait at once, and approving the first makes the second a repeat.
func TestApproveHandler_CareForTheSameBirth(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Admin()), funded)
	asker := e.Colleague()
	birth, postpartum := e.pendingFor(e.Client, testKindBirth, asker), e.pendingFor(e.Client, testKindPostpartum, asker)
	first := e.approve(birth)

	got := reqtest.Expect[engagementrequest.SameBirthResponse](t, http.MethodPost, e.requestURL(postpartum, "/approve"), http.StatusConflict, e.SignedIn)

	if got.Code != apierr.CodeSameBirth || got.EngagementID != first.EngagementID {
		t.Errorf("answer = %+v, want the care just started", got)
	}
	if row := readRequest(t, e.DB, postpartum); row.state != testStatePending {
		t.Errorf("request is %s, want it still pending", row.state)
	}
}
