package visit_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

func TestHoursKind(t *testing.T) {
	yes, no := true, false
	night := time.Date(2026, 12, 12, 4, 0, 0, 0, time.UTC)
	zone := seededPracticeZone(t)
	for _, tt := range []struct {
		name     string
		at       *time.Time
		recorded *bool
		want     carehours.Kind
	}{
		{"the rule", &night, nil, carehours.KindOf(night, 720, zone)},
		{"recorded daytime", &night, &no, carehours.Daytime},
		{"recorded overnight", nil, &yes, carehours.Overnight},
		{"no date", nil, nil, carehours.Daytime},
	} {
		if got := visit.HoursKind(tt.at, 720, tt.recorded, zone); got != tt.want {
			t.Errorf("%s = %s, want %s", tt.name, got, tt.want)
		}
	}
}

func TestSetHoursKind_CorrectsOneVisitAndRecordsIt(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	id := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, duration_minutes)
		 VALUES ($1, $2, '2026-12-12T04:00:00Z', 480) RETURNING id`, e.Engagement.ID, e.Staff.ID)
	url := e.visitsURL("/" + id + "/hours-kind")
	set := func(to carehours.Kind, want int) {
		t.Helper()
		reqtest.ExpectStatus(t, http.MethodPut, url, want, e.SignedIn, reqtest.JSON(visit.SetHoursKindRequest{Kind: to}))
	}
	entries := func() int {
		return testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'visit_hours_kind_set'`)
	}

	set(carehours.Overnight, http.StatusOK)
	if n := entries(); n != 0 {
		t.Fatalf("entries = %d after setting the kind it already has", n)
	}
	set(carehours.Daytime, http.StatusOK)
	set(carehours.Daytime, http.StatusOK)

	var before, after, actor string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT diff->>'hoursKindBefore', diff->>'hoursKindAfter', actor_staff_id::text FROM activity WHERE action = 'visit_hours_kind_set' AND subject_id = $1 AND diff->>'visitId' = $2`,
		e.Engagement.ID, id).Scan(&before, &after, &actor); err != nil {
		t.Fatal(err)
	}
	if before != "overnight" || after != "daytime" || actor != e.Staff.ID || entries() != 1 {
		t.Errorf("entry = %s to %s by %s, %d in all", before, after, actor, entries())
	}
	if testdb.Scalar[bool](t, e.DB.Admin, `SELECT recorded_overnight FROM visits WHERE id = $1`, id) {
		t.Error("the Visit is still overnight")
	}

	set(carehours.AnyTime, http.StatusBadRequest)
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
	reqtest.ExpectStatus(t, http.MethodPut, e.visitsURL("/00000000-0000-0000-0000-000000000000/hours-kind"), http.StatusNotFound, e.SignedIn,
		reqtest.JSON(visit.SetHoursKindRequest{Kind: carehours.Daytime}))
	outside := e.Colleague(fixture.Contractor())
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusNotFound, e.As(outside), reqtest.JSON(visit.SetHoursKindRequest{Kind: carehours.Overnight}))
}
