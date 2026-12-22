package visit_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

func TestSetType_ALaborThatBeganBeforeMidnightReadsAsTheBirthAndCanBeCorrected(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	setPregnancyEnded(t, e.DB, e.Engagement.ID, "live_birth", "2026-03-15")
	id := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, started_at, duration_minutes)
		 VALUES ($1, $2, '2026-03-14T18:00:00Z', '2026-03-15T02:00:00Z', 360) RETURNING id`, e.Engagement.ID, e.Staff.ID)
	visits := e.visitsURL("")
	listed := func() visit.Type {
		return reqtest.Expect[visit.ListResponse](t, http.MethodGet, visits, http.StatusOK, e.SignedIn).Items[0].Type
	}
	if got := listed(); got != visit.TypeBirth {
		t.Fatalf("a labor from 10pm to 4am reads as %q", got)
	}

	set := func(to visit.Type, want int) {
		reqtest.ExpectStatus(t, http.MethodPut, visits+"/"+id+"/type", want, e.SignedIn, reqtest.JSON(visit.SetTypeRequest{Type: to}))
	}
	set(visit.TypePrenatal, http.StatusOK)
	set(visit.TypePrenatal, http.StatusOK)

	if got := listed(); got != visit.TypePrenatal {
		t.Fatalf("type = %q after it was set", got)
	}
	var before, after, actor string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT diff->>'visitTypeBefore', diff->>'visitTypeAfter', actor_staff_id::text FROM activity WHERE action = 'visit_type_set' AND subject_id = $1 AND diff->>'visitId' = $2`,
		e.Engagement.ID, id).Scan(&before, &after, &actor); err != nil {
		t.Fatal(err)
	}
	if before != "birth" || after != "prenatal" || actor != e.Staff.ID {
		t.Fatalf("entry = %s to %s by %s", before, after, actor)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'visit_type_set'`); n != 1 {
		t.Fatalf("entries = %d, want one: the second send changed nothing", n)
	}

	set("antenatal", http.StatusBadRequest)
	reqtest.ExpectStatus(t, http.MethodPut, visits+"/"+id+"/type", http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
	reqtest.ExpectStatus(t, http.MethodPut, visits+"/00000000-0000-0000-0000-000000000000/type", http.StatusNotFound, e.SignedIn,
		reqtest.JSON(visit.SetTypeRequest{Type: visit.TypeBirth}))
}
