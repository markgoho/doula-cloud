package visit_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

func TestPlace_IsRecordedChangedAndClearedWithWhoDidIt(t *testing.T) {
	e := newEnv(t)
	id := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, '2020-03-14T18:00:00Z') RETURNING id`, e.Engagement.ID, e.Staff.ID)
	visits := e.visitsURL("")
	set := func(body string, want int) {
		t.Helper()
		reqtest.ExpectStatus(t, http.MethodPatch, visits+"/"+id+"/place", want, e.SignedIn, reqtest.RawJSON([]byte(body)))
	}
	listed := func() visit.Place {
		p := reqtest.Expect[visit.ListResponse](t, http.MethodGet, visits, http.StatusOK, e.SignedIn).Items[0].Place
		if p == nil {
			return ""
		}
		return *p
	}
	entries := func() int {
		return testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'visit_place_set' AND subject_id = $1`, e.Engagement.ID)
	}
	if got := listed(); got != "" {
		t.Fatalf("a Visit nobody placed is at %q", got)
	}

	set(`{"place":null}`, http.StatusOK)
	if entries() != 0 {
		t.Fatal("clearing a place that is not there is Activity")
	}
	for _, place := range visit.Places() {
		set(`{"place":"`+string(place)+`"}`, http.StatusOK)
		if got := listed(); got != place {
			t.Fatalf("place = %q, want %q", got, place)
		}
	}
	set(`{"place":"phone_away"}`, http.StatusOK)
	if n := entries(); n != len(visit.Places()) {
		t.Fatalf("entries = %d, want one for each change and none for the repeat", n)
	}
	set(`{"place":null}`, http.StatusOK)
	if got := listed(); got != "" {
		t.Fatalf("place = %q after it was cleared", got)
	}
	var before, actor string
	var hasAfter bool
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT diff->>'placeBefore', diff->>'placeAfter' IS NOT NULL, actor_staff_id::text FROM activity
		  WHERE action = 'visit_place_set' AND diff->>'visitId' = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, id).Scan(&before, &hasAfter, &actor); err != nil {
		t.Fatal(err)
	}
	if before != "phone_away" || hasAfter || actor != e.Staff.ID {
		t.Fatalf("entry = from %s, to something %v, by %s", before, hasAfter, actor)
	}

	for _, bad := range []string{`{"place":"the moon"}`, `{"place":12}`, `{}`, `{`} {
		set(bad, http.StatusBadRequest)
	}
	reqtest.ExpectStatus(t, http.MethodPatch, visits+"/00000000-0000-0000-0000-000000000000/place", http.StatusNotFound, e.SignedIn,
		reqtest.RawJSON([]byte(`{"place":"home"}`)))
}
