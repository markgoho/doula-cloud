package visit_test

import (
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

type timingFixture struct {
	db           *testdb.DB
	url          string
	session      string
	practiceID   string
	engagementID string
	staffID      string
	visitID      string
}

func newTimingFixture(t *testing.T, uid string) timingFixture {
	t.Helper()
	db := testdb.New(t)
	practiceID, staffID := testdb.SeedStaffAtNewPractice(t, db, uid, []string{doulaRole}, "employee")
	_, engagementID := testdb.SeedEngagement(t, db, practiceID)
	visitID := seedVisit(t, db, engagementID, staffID)
	srv, session := newServer(t, db, uid)
	t.Cleanup(srv.Close)
	return timingFixture{db, srv.URL + "/api/practices/" + practiceID + "/engagements/" + engagementID + "/visits", session, practiceID, engagementID, staffID, visitID}
}

func (f timingFixture) patch(t *testing.T, visitID, body string) *http.Response {
	t.Helper()
	return authedPatch(t, f.session, f.url+"/"+visitID+"/timing", []byte(body))
}

func (f timingFixture) stored(t *testing.T) (startedAt sql.NullTime, duration sql.NullInt32) {
	t.Helper()
	if err := f.db.Admin.QueryRowContext(t.Context(), `SELECT started_at, duration_minutes FROM visits WHERE id = $1`, f.visitID).Scan(&startedAt, &duration); err != nil {
		t.Fatalf("read stored timing: %v", err)
	}
	return startedAt, duration
}

func (f timingFixture) activityCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM activity WHERE subject_kind = 'engagement' AND subject_id = $1 AND action = 'visit_timing_recorded' AND diff ? 'visitId'`,
		f.engagementID).Scan(&n); err != nil {
		t.Fatalf("count activity: %v", err)
	}
	return n
}

func TestTimingHandler_RecordsStartAndDurationWithItsActivityEntry(t *testing.T) {
	f := newTimingFixture(t, "doula-recording-timing")

	resp := f.patch(t, f.visitID, `{"startedAt":"2027-02-03T14:30:00Z","durationMinutes":45}`)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	out := reqtest.Decode[visit.TimingResponse](t, resp)
	want := time.Date(2027, 2, 3, 14, 30, 0, 0, time.UTC)
	if out.VisitID != f.visitID || out.StartedAt == nil || !out.StartedAt.Equal(want) || out.DurationMinutes == nil || *out.DurationMinutes != 45 {
		t.Fatalf("response = %+v", out)
	}

	startedAt, duration := f.stored(t)
	if !startedAt.Valid || !startedAt.Time.Equal(want) || !duration.Valid || duration.Int32 != 45 {
		t.Fatalf("stored = %+v %+v", startedAt, duration)
	}

	var actorStaffID string
	var diffJSON []byte
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT actor_staff_id::text, diff FROM activity WHERE subject_kind = 'engagement' AND subject_id = $1 AND action = 'visit_timing_recorded' AND diff ? 'visitId'`,
		f.engagementID).Scan(&actorStaffID, &diffJSON); err != nil {
		t.Fatalf("read activity row: %v", err)
	}
	if actorStaffID != f.staffID {
		t.Fatalf("actor = %q, want %q", actorStaffID, f.staffID)
	}
	var diff struct {
		VisitID               string  `json:"visitId"`
		StartedAtBefore       *string `json:"startedAtBefore"`
		StartedAtAfter        *string `json:"startedAtAfter"`
		DurationMinutesBefore *int    `json:"durationMinutesBefore"`
		DurationMinutesAfter  *int    `json:"durationMinutesAfter"`
	}
	if err := json.Unmarshal(diffJSON, &diff); err != nil {
		t.Fatalf("unmarshal diff: %v", err)
	}
	if diff.VisitID != f.visitID || diff.StartedAtBefore != nil || diff.StartedAtAfter == nil || diff.DurationMinutesBefore != nil || diff.DurationMinutesAfter == nil || *diff.DurationMinutesAfter != 45 {
		t.Fatalf("diff = %s", diffJSON)
	}

	listResp := authedGet(t, f.session, f.url)
	defer listResp.Body.Close()
	for _, v := range allVisits(reqtest.Decode[visit.ListResponse](t, listResp)) {
		if v.VisitID == f.visitID {
			if v.StartedAt == nil || !v.StartedAt.Equal(want) || v.DurationMinutes == nil || *v.DurationMinutes != 45 {
				t.Fatalf("listed timing = %+v %v", v.StartedAt, v.DurationMinutes)
			}
			return
		}
	}
	t.Fatal("visit not listed")
}

func TestTimingHandler_AFieldLeftOutKeepsItsValueAndNullClearsIt(t *testing.T) {
	f := newTimingFixture(t, "doula-merging-timing")
	for _, body := range []string{
		`{"startedAt":"2027-02-03T14:30:00Z","durationMinutes":45}`,
		`{"durationMinutes":60}`,
	} {
		resp := f.patch(t, f.visitID, body)
		reqtest.RequireStatus(t, resp, http.StatusOK)
		_ = resp.Body.Close()
	}
	startedAt, duration := f.stored(t)
	if !startedAt.Valid || !duration.Valid || duration.Int32 != 60 {
		t.Fatalf("after a duration-only write: %+v %+v", startedAt, duration)
	}

	resp := f.patch(t, f.visitID, `{"startedAt":null}`)
	reqtest.RequireStatus(t, resp, http.StatusOK)
	out := reqtest.Decode[visit.TimingResponse](t, resp)
	_ = resp.Body.Close()
	if out.StartedAt != nil || out.DurationMinutes == nil || *out.DurationMinutes != 60 {
		t.Fatalf("response = %+v", out)
	}
	startedAt, duration = f.stored(t)
	if startedAt.Valid || !duration.Valid || duration.Int32 != 60 {
		t.Fatalf("after clearing startedAt: %+v %+v", startedAt, duration)
	}
	if got := f.activityCount(t); got != 3 {
		t.Fatalf("activity entries = %d, want 3", got)
	}
}

func TestTimingHandler_ASendThatChangesNothingRecordsNothing(t *testing.T) {
	f := newTimingFixture(t, "doula-replaying-timing")
	for range 2 {
		resp := f.patch(t, f.visitID, `{"startedAt":"2027-02-03T14:30:00Z","durationMinutes":45}`)
		reqtest.RequireStatus(t, resp, http.StatusOK)
		_ = resp.Body.Close()
	}
	if got := f.activityCount(t); got != 1 {
		t.Fatalf("activity entries = %d, want 1", got)
	}
}

const fieldDuration = "durationMinutes"

func TestTimingHandler_Refusals(t *testing.T) {
	f := newTimingFixture(t, "doula-refused-timing")
	for name, c := range map[string]struct{ body, field string }{
		"empty object":      {`{}`, ""},
		"bad startedAt":     {`{"startedAt":"yesterday"}`, "startedAt"},
		"numeric startedAt": {`{"startedAt":5}`, "startedAt"},
		"zero duration":     {`{"durationMinutes":0}`, fieldDuration},
		"over three days":   {`{"durationMinutes":4321}`, fieldDuration},
		"fractional":        {`{"durationMinutes":30.5}`, fieldDuration},
		"string duration":   {`{"durationMinutes":"30"}`, fieldDuration},
	} {
		t.Run(name, func(t *testing.T) {
			resp := f.patch(t, f.visitID, c.body)
			defer resp.Body.Close()
			reqtest.RequireStatus(t, resp, http.StatusBadRequest)
			var got apierr.APIError
			if err := json.UnmarshalRead(resp.Body, &got); err != nil {
				t.Fatal(err)
			}
			if c.field == "" {
				if got.Details != nil {
					t.Errorf("details = %v, want none", got.Details)
				}
				return
			}
			if got.Details[c.field] == "" || got.Details[c.field] != got.Message {
				t.Errorf("details = %v, want %q keyed to the message %q", got.Details, c.field, got.Message)
			}
			if strings.Contains(got.Message, "RFC3339") {
				t.Errorf("message = %q, want words for a person", got.Message)
			}
		})
	}
	if got := f.activityCount(t); got != 0 {
		t.Fatalf("activity entries = %d, want 0", got)
	}
}

func TestTimingHandler_ClearingADurationRecordsOnceAndAJSONErrorIsRefused(t *testing.T) {
	f := newTimingFixture(t, "doula-clearing-timing")
	for _, body := range []string{`{"durationMinutes":30}`, `{"durationMinutes":null}`, `{"durationMinutes":null}`} {
		resp := f.patch(t, f.visitID, body)
		reqtest.RequireStatus(t, resp, http.StatusOK)
		_ = resp.Body.Close()
	}
	if got := f.activityCount(t); got != 2 {
		t.Fatalf("activity entries = %d, want 2", got)
	}
	resp := f.patch(t, f.visitID, `{`)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

func TestTimingHandler_UnknownVisitIsNotFound(t *testing.T) {
	f := newTimingFixture(t, "doula-missing-visit-timing")
	resp := f.patch(t, "00000000-0000-0000-0000-000000000000", `{"durationMinutes":30}`)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}
