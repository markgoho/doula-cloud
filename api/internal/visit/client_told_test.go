package visit_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

// seen is the hour every request in this file is served at.
const seen = 12

func newEnvWithAClientWhoSignsIn(t *testing.T) *env {
	t.Helper()
	return newEnv(t, fixture.At(planned(seen)), fixture.WithClient(fixture.WithPortalLogin()))
}

func (e *env) move(visitID string, start, end *time.Time) visit.ScheduleResponse {
	e.T.Helper()
	var req visit.ScheduleRequest
	if start != nil {
		req.ScheduledAt = rfc3339(*start)
	}
	if end != nil {
		req.ScheduledEndAt = rfc3339(*end)
	}
	return reqtest.Expect[visit.ScheduleResponse](e.T, http.MethodPatch, e.visitsURL("/"+visitID+"/schedule"), http.StatusOK, e.SignedIn, reqtest.JSON(req))
}

// requireClientTold proves the answer, the Visit's newest entry and the
// outbox agree on whether the Client is emailed.
func (e *env) requireClientTold(told bool, action activity.EngagementAction, want bool) {
	e.T.Helper()
	rows := 0
	if want {
		rows = 1
	}
	if n := testdb.Scalar[int](e.T, e.DB.Admin, pendingSets, e.Engagement.ID); told != want || n != rows {
		e.T.Fatalf("answered %t with %d emails waiting, want %t", told, n, want)
	}
	if isNoted := e.lastDiff(action)[activity.DiffKeyClientEmailed] == true; isNoted != want {
		e.T.Fatalf("the entry says the Client was emailed: %t, want %t", isNoted, want)
	}
}

func TestCreateHandler_EmailsTheClientOfAVisitStillToCome(t *testing.T) {
	for name, c := range map[string]struct {
		at   *time.Time
		want bool
	}{
		"to come": {new(planned(seen + 1)), true},
		"over":    {new(planned(seen - 1)), false},
		"no day":  {nil, false},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnvWithAClientWhoSignsIn(t)
			var req visit.CreateRequest
			if c.at != nil {
				req.ScheduledAt = rfc3339(*c.at)
			}

			made := e.create(req)

			e.requireClientTold(made.ClientEmailed, activity.ActionVisitLogged, c.want)
		})
	}
}

func TestCreateBatch_SaysTheClientIsEmailedOnlyOfVisitsStillToCome(t *testing.T) {
	e := newEnvWithAClientWhoSignsIn(t)

	if e.addSeveral(batch(night(-3, ""), night(-2, ""))).ClientEmailed {
		t.Fatal("every Visit is over and the answer says the Client was emailed")
	}

	made := e.addSeveral(batch(night(-1, ""), night(1, "")))
	if !made.ClientEmailed {
		t.Fatal("a Visit is still to come and the answer says nobody emailed the Client")
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, loggedEntries+` AND diff->>'clientEmailed' = 'true'`, e.Engagement.ID); n != 1 {
		t.Fatalf("entries that say the Client was emailed = %d, want the one still to come", n)
	}
}

func TestScheduleHandler_EmailsTheClientOfAChangeToAVisitStillToCome(t *testing.T) {
	ahead, later, over := planned(seen+1), planned(seen+3), planned(seen-3)
	for name, c := range map[string]struct {
		before, after *time.Time
		want          bool
	}{
		"moved":                     {&ahead, &later, true},
		"day cleared":               {&ahead, nil, true},
		"given its first day":       {nil, &ahead, true},
		"saved as it was":           {&ahead, &ahead, false},
		"over, moved to come":       {&over, &ahead, false},
		"over, its day cleared":     {&over, nil, false},
		"to come, moved to be over": {&ahead, &over, false},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnvWithAClientWhoSignsIn(t)
			visitID := testdb.Scalar[string](t, e.DB.Admin,
				`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3) RETURNING id`, e.Engagement.ID, e.Staff.ID, c.before)

			saved := e.move(visitID, c.after, nil)

			e.requireClientTold(saved.ClientEmailed, activity.ActionVisitScheduled, c.want)
		})
	}
}

func TestScheduleHandler_ALengthAloneIsAChangeTheClientIsEmailed(t *testing.T) {
	e := newEnvWithAClientWhoSignsIn(t)
	start := planned(seen + 1)
	visitID := e.seedPlanned(e.Engagement.ID, e.Staff.ID, start, nil)

	saved := e.move(visitID, &start, new(start.Add(time.Hour)))

	e.requireClientTold(saved.ClientEmailed, activity.ActionVisitScheduled, true)
}
