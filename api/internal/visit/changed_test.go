package visit_test

import (
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/devicetime"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

const (
	heldAt        = "2027-01-05T14:14:00Z"
	scheduleField = "schedule"
)

var held = reqtest.Header(devicetime.Header, heldAt)

func (e *env) patchVisit(field, body string, want int, opts ...reqtest.Option) []byte {
	e.T.Helper()
	id := testdb.Scalar[string](e.T, e.DB.Admin, `SELECT id::text FROM visits WHERE engagement_id = $1`, e.Engagement.ID)
	method := http.MethodPatch
	if field == "type" {
		method = http.MethodPut
	}
	return reqtest.ExpectBody(e.T, method, e.visitsURL("/"+id+"/"+field), want, append(opts, e.SignedIn, reqtest.RawJSON([]byte(body)))...)
}

func (e *env) entries() int {
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM activity WHERE subject_id = $1`, e.Engagement.ID)
}

func decode[T any](t *testing.T, body []byte) (out T) {
	t.Helper()
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func newEnvWithAVisit(t *testing.T, opts ...envOption) *env {
	t.Helper()
	e := newEnv(t, opts...)
	e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, '2027-01-04T18:00:00Z')`, e.Engagement.ID, e.Staff.ID)
	return e
}

// A change made with no signal, for each field a Visit has. `was` is what the
// screen showed; `other` is what somebody else has saved since.
var heldChanges = []struct{ field, body, other, picked string }{
	{"notes", `{"notes":"Mine","was":{}}`, `{"notes":"Theirs"}`, `{"notes":"Mine","was":{"notes":"Theirs"}}`},
	{"timing", `{"startedAt":"2027-01-04T18:05:00Z","was":{}}`, `{"startedAt":"2027-01-04T17:55:00Z"}`, `{"startedAt":"2027-01-04T18:05:00Z","was":{"startedAt":"2027-01-04T17:55:00Z"}}`},
	{"timing", `{"durationMinutes":60,"was":{}}`, `{"durationMinutes":90}`, `{"durationMinutes":60,"was":{"durationMinutes":90}}`},
	{"type", `{"type":"birth","was":{"type":"prenatal"}}`, `{"type":"postpartum"}`, `{"type":"birth","was":{"type":"postpartum"}}`},
	{"place", `{"place":"home","was":{}}`, `{"place":"office"}`, `{"place":"home","was":{"place":"office"}}`},
	{scheduleField, `{"scheduledAt":"2027-01-06T18:00:00Z","was":{"scheduledAt":"2027-01-04T18:00:00Z"}}`, `{"scheduledAt":"2027-01-07T18:00:00Z"}`, `{"scheduledAt":"2027-01-06T18:00:00Z","was":{"scheduledAt":"2027-01-07T18:00:00Z"}}`},
}

func TestHeldChange_ToAFieldSomebodyElseChangedSavesNothingUntilOneIsPicked(t *testing.T) {
	for _, tc := range heldChanges {
		t.Run(tc.field, func(t *testing.T) {
			e := newEnvWithAVisit(t)
			e.patchVisit(tc.field, tc.other, http.StatusOK)
			before := e.entries()

			refused := decode[visit.ChangedResponse](t, e.patchVisit(tc.field, tc.body, http.StatusConflict, held))
			if refused.Code != apierr.CodeChangedSince || refused.Now == nil {
				t.Fatalf("refusal = %+v, want what the field holds now", refused)
			}
			if e.entries() != before {
				t.Fatal("a change that was not saved is Activity")
			}
			e.patchVisit(tc.field, tc.picked, http.StatusOK, held)
			if got := e.entries(); got != before+1 {
				t.Fatalf("entries = %d, want one more than %d", got, before)
			}
			e.patchVisit(tc.field, tc.body, http.StatusOK, held)
			if got := e.entries(); got != before+1 {
				t.Fatalf("the same change sent twice left %d entries, want %d", got, before+1)
			}
		})
	}
}

// What the field holds now is nothing, which is an answer and not a missing one
// (#3712).
func TestHeldChange_ToAFieldSomebodyElseClearedSaysItIsEmptyNow(t *testing.T) {
	e := newEnvWithAVisit(t)
	e.patchVisit("notes", `{"notes":"First"}`, http.StatusOK)
	e.patchVisit("notes", `{"notes":""}`, http.StatusOK)

	refused := decode[visit.ChangedResponse](t, e.patchVisit("notes", `{"notes":"Mine","was":{"notes":"First"}}`, http.StatusConflict, held))
	if refused.Now == nil || refused.Now.Notes != nil {
		t.Fatalf("now = %+v, want it there with no notes", refused.Now)
	}
}

func TestHeldChange_MergesWithAChangeToAnotherField(t *testing.T) {
	e := newEnvWithAVisit(t)
	e.patchVisit("timing", `{"durationMinutes":90}`, http.StatusOK)
	e.patchVisit(scheduleField, `{"scheduledAt":"2027-01-07T18:00:00Z"}`, http.StatusOK)

	e.patchVisit("notes", `{"notes":"Slept well","was":{}}`, http.StatusOK, held)
	e.patchVisit("timing", `{"startedAt":"2027-01-07T18:05:00Z","was":{}}`, http.StatusOK, held)

	list := reqtest.Expect[visit.ListResponse](t, http.MethodGet, e.visitsURL(""), http.StatusOK, e.SignedIn)
	got := allVisits(list)[0]
	if got.Notes == nil || *got.Notes != "Slept well" || got.DurationMinutes == nil || *got.DurationMinutes != 90 || got.StartedAt == nil || got.ScheduledAt.Day() != 7 {
		t.Fatalf("Visit = %+v, want both people's changes", got)
	}
}

func TestChange_SentAsItWasMadeSavesOverWhateverIsThere(t *testing.T) {
	e := newEnvWithAVisit(t)
	e.patchVisit("notes", `{"notes":"Theirs"}`, http.StatusOK)
	e.patchVisit("notes", `{"notes":"Mine","was":{}}`, http.StatusOK)
	e.patchVisit("notes", `{"notes":"Mine again"}`, http.StatusOK, held)
}

func TestHeldChange_RecordsTheDevicesTimeAndTheServers(t *testing.T) {
	now := time.Date(2027, 1, 5, 17, 0, 0, 0, time.UTC)
	e := newEnvWithAVisit(t, fixture.At(now))
	e.patchVisit("notes", `{"notes":"Slept well","was":{}}`, http.StatusOK, held)

	var onDevice, received time.Time
	var actor string
	if err := e.DB.Admin.QueryRowContext(t.Context(), `SELECT written_on_device_at, created_at, actor_staff_id::text FROM activity WHERE action = $1`,
		activity.ActionVisitNotesEdited).Scan(&onDevice, &received, &actor); err != nil {
		t.Fatal(err)
	}
	if onDevice.UTC().Format(time.RFC3339) != heldAt || !received.Equal(now) || actor != e.Staff.ID {
		t.Fatalf("entry = made %s, received %s, by %s", onDevice, received, actor)
	}
}

func TestHeldChange_SaysInTheActivityWhenItWasMade(t *testing.T) {
	e := newEnvWithAVisit(t, fixture.AlsoMounting(func(g *staffauth.GatedRouter, _ *idempotency.Router, _ *sql.DB) { activityfeed.Mount(g) }))
	e.patchVisit("timing", `{"durationMinutes":90}`, http.StatusOK)
	e.patchVisit("notes", `{"notes":"Slept well","was":{}}`, http.StatusOK, held)

	feed := reqtest.Expect[activityfeed.PracticeListResponse](t, http.MethodGet, e.PracticeURL("/activity"), http.StatusOK, e.SignedIn)
	for _, entry := range feed.Items {
		isHeld := entry.Action == string(activity.ActionVisitNotesEdited)
		if (entry.WrittenAt != nil) != isHeld || (isHeld && entry.WrittenAt.UTC().Format(time.RFC3339) != heldAt) {
			t.Fatalf("%s was made on the device at %v", entry.Action, entry.WrittenAt)
		}
	}
}

func TestHeldVisit_SentTwiceIsAddedOnce(t *testing.T) {
	e := newEnv(t)
	send := func() visit.CreateResponse {
		return reqtest.Expect[visit.CreateResponse](t, http.MethodPost, e.visitsURL(""), http.StatusCreated, e.SignedIn, held,
			reqtest.Header("Idempotency-Key", "made-on-the-device"), reqtest.RawJSON([]byte(`{"scheduledAt":"2027-01-06T18:00:00Z"}`)))
	}
	if first, second := send(), send(); first.VisitID != second.VisitID {
		t.Fatalf("two Visits, %s and %s", first.VisitID, second.VisitID)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM visits WHERE engagement_id = $1`, e.Engagement.ID); n != 1 {
		t.Fatalf("Visits = %d, want 1", n)
	}
}
