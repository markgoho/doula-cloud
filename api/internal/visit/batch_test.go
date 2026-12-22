package visit_test

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

const (
	batchPath      = "/batch"
	secondsStaff   = "visits[1].staffId"
	secondsStart   = "visits[1].scheduledAt"
	secondsEnd     = "visits[1].scheduledEndAt"
	pendingSets    = `SELECT count(*) FROM visit_request_notice_outbox WHERE engagement_id = $1 AND status = 'pending'`
	loggedEntries  = `SELECT count(*) FROM activity WHERE subject_id = $1 AND action = 'visit_logged'`
	openAttachment = `SELECT count(*) FROM engagement_attachments WHERE engagement_id = $1 AND ended_at IS NULL`
)

// night is a 10pm to 6am Visit, day days after 2028-06-01, for staffID or,
// with none, for the caller.
func night(day int, staffID string) visit.BatchVisit {
	start := planned(22).AddDate(0, 0, day)
	v := visit.BatchVisit{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(start.Add(8 * time.Hour))}
	if staffID != "" {
		v.StaffID = &staffID
	}
	return v
}

func batch(visits ...visit.BatchVisit) visit.BatchRequest { return visit.BatchRequest{Visits: visits} }

func (e *env) addSeveral(request visit.BatchRequest, opts ...reqtest.Option) visit.BatchResponse {
	e.T.Helper()
	return reqtest.Expect[visit.BatchResponse](e.T, http.MethodPost, e.visitsURL(batchPath), http.StatusCreated,
		append([]reqtest.Option{e.SignedIn, reqtest.JSON(request)}, opts...)...)
}

// refuseSeveral proves a refused set leaves nothing behind: no Visit, no
// Activity entry, no Attachment beyond those already open, nobody told, and
// the Engagement where it was.
func (e *env) refuseSeveral(request visit.BatchRequest, want int) apierr.APIError {
	e.T.Helper()
	attached := testdb.Scalar[int](e.T, e.DB.Admin, openAttachment, e.Engagement.ID)
	visits := countVisits(e.T, e.DB, e.Engagement.ID)
	got := reqtest.Expect[apierr.APIError](e.T, http.MethodPost, e.visitsURL(batchPath), want, e.SignedIn, reqtest.JSON(request))
	if n := countVisits(e.T, e.DB, e.Engagement.ID); n != visits {
		e.T.Fatalf("visits = %d, want %d as before", n, visits)
	}
	for what, query := range map[string]string{"activity entries": loggedEntries, "Client notices": pendingSets} {
		if n := testdb.Scalar[int](e.T, e.DB.Admin, query, e.Engagement.ID); n != 0 {
			e.T.Fatalf("%s = %d, want 0", what, n)
		}
	}
	if n := testdb.Scalar[int](e.T, e.DB.Admin, openAttachment, e.Engagement.ID); n != attached {
		e.T.Fatalf("open attachments = %d, want %d as before", n, attached)
	}
	if queued := queuedNotices(e.T, e.DB); len(queued) != 0 {
		e.T.Fatalf("queued = %+v, want nobody told", queued)
	}
	e.requireEngagementAt(engagement.StatusIntake, 0)
	return got
}

// The headline of #3936: nights shared between two Doulas in one act. Each is
// an ordinary Visit, each entry says who made it and with how many, each
// Doula is put on the Client once and told once, and the Client's one notice
// covers the set.
func TestCreateBatch_AddsEachVisitAndTellsEachPersonOnce(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Admin()))
	priya, joss := e.Colleague(), e.attachedDoula()

	made := e.addSeveral(batch(night(4, joss.ID), night(0, priya.ID), night(2, priya.ID), night(6, joss.ID)))

	want := []struct {
		staffID string
		day     int
	}{{joss.ID, 4}, {priya.ID, 0}, {priya.ID, 2}, {joss.ID, 6}}
	if len(made.Visits) != len(want) || countVisits(t, e.DB, e.Engagement.ID) != len(want) {
		t.Fatalf("made = %+v, want %d Visits", made.Visits, len(want))
	}
	for i, v := range made.Visits {
		start := planned(22).AddDate(0, 0, want[i].day)
		if v.StaffID != want[i].staffID || !v.ScheduledAt.Equal(start) || v.ScheduledEndAt == nil || !v.ScheduledEndAt.Equal(start.Add(8*time.Hour)) {
			t.Fatalf("visit %d = %+v, want %+v", i, v, want[i])
		}
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, loggedEntries+` AND actor_staff_id = $2 AND (diff->>'visitsAddedTogether')::int = 4`, e.Engagement.ID, e.Staff.ID); n != 4 {
		t.Fatalf("entries by the Admin for one of four = %d, want 4", n)
	}
	if diff := e.lastDiff(activity.ActionVisitLogged); diff[activity.DiffKeyOverlapAllowed] != nil {
		t.Fatalf("diff = %v, want no overlap", diff)
	}
	e.requireAttachment(priya.ID, e.Staff.ID, "Priya")
	if want := []string{priya.ID, joss.ID}; !slices.Equal(made.NotifiedStaffIDs, want) {
		t.Fatalf("notifiedStaffIds = %v, want %v", made.NotifiedStaffIDs, want)
	}
	told := queuedNotices(t, e.DB)
	if len(told) != 2 || !slices.Contains(told, queuedNotice{priya.ID, kindPutOn, e.Staff.ID}) || !slices.Contains(told, queuedNotice{joss.ID, kindVisitTo, e.Staff.ID}) {
		t.Fatalf("queued = %+v, want one each", told)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, pendingSets+` AND practice_id = $2 AND triggered_by_staff_id = $3 AND cardinality(visit_ids) = 4`, e.Engagement.ID, e.Practice.ID, e.Staff.ID); n != 1 {
		t.Fatalf("Client notices for the set = %d, want 1", n)
	}
	e.requireEngagementAt(engagement.StatusActive, 1)
	cause := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff->>'visitId' FROM activity WHERE subject_id = $1 AND action = 'care_phase_changed'`, e.Engagement.ID)
	if cause != made.Visits[1].VisitID {
		t.Fatalf("the move names Visit %s, want the soonest %s", cause, made.Visits[1].VisitID)
	}
}

func TestCreateBatch_AfterwardOneIsMovedAndOneClearedAlone(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	made := e.addSeveral(batch(night(0, ""), night(1, ""), night(2, "")))

	e.schedule(made.Visits[0].VisitID, planned(9).Format(time.RFC3339))
	e.schedule(made.Visits[1].VisitID, "")

	for i, want := range []*time.Time{new(planned(9)), nil, new(planned(22).AddDate(0, 0, 2))} {
		got := testdb.Scalar[*time.Time](t, e.DB.Admin, `SELECT scheduled_at FROM visits WHERE id = $1`, made.Visits[i].VisitID)
		if (got == nil) != (want == nil) || (got != nil && !got.Equal(*want)) {
			t.Fatalf("visit %d = %v, want %v", i, got, want)
		}
	}
	if len(made.NotifiedStaffIDs) != 0 || len(queuedNotices(t, e.DB)) != 0 {
		t.Fatal("the Doula was told of Visits she added herself")
	}
}

func TestCreateBatch_ASetOfOneSaysNothingOfOthers(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))

	e.addSeveral(batch(night(0, "")))

	if diff := e.lastDiff(activity.ActionVisitLogged); diff[activity.DiffKeyVisitsAddedTogether] != nil {
		t.Fatalf("diff = %v, want no count", diff)
	}
}

func TestCreateBatch_ARepeatedRequestAddsNothingTwice(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	key := reqtest.Header("Idempotency-Key", "nights-once")

	first := e.addSeveral(batch(night(0, ""), night(1, "")), key)
	second := e.addSeveral(batch(night(0, ""), night(1, "")), key)

	if len(second.Visits) != 2 || first.Visits[0].VisitID != second.Visits[0].VisitID || first.Visits[1].VisitID != second.Visits[1].VisitID {
		t.Fatalf("repeat = %+v, want the first answer again: %+v", second, first)
	}
	if n := countVisits(t, e.DB, e.Engagement.ID); n != 2 {
		t.Fatalf("visits = %d, want 2", n)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, pendingSets, e.Engagement.ID); n != 1 {
		t.Fatalf("Client notices = %d, want 1", n)
	}
}

// Each refusal is about the last Visit of the set, so one that had been
// written before it was checked would show.
func TestCreateBatch_ARefusalNamesItsVisitAndAddsNone(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))
	colleague := e.Colleague()
	contractor := e.Colleague(fixture.Contractor())
	office := e.Colleague(fixture.Admin())
	start := planned(22)
	for name, c := range map[string]struct {
		second visit.BatchVisit
		field  string
	}{
		"a contractor with no Attachment": {night(1, contractor.ID), secondsStaff},
		"a Staff member who is no Doula":  {night(1, office.ID), secondsStaff},
		"a staff id nobody has":           {night(1, nobodyID), secondsStaff},
		"a staff id that is not a uuid":   {night(1, notAUUID), secondsStaff},
		"no start":                        {visit.BatchVisit{}, secondsStart},
		"a start that is not a time":      {visit.BatchVisit{ScheduledAt: new("soon")}, secondsStart},
		"an end before the start":         {visit.BatchVisit{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(planned(6))}, secondsEnd},
		"an end more than a day on":       {visit.BatchVisit{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(start.AddDate(0, 0, 2))}, secondsEnd},
	} {
		t.Run(name, func(t *testing.T) {
			got := e.refuseSeveral(batch(night(0, colleague.ID), c.second), http.StatusBadRequest)
			if len(got.Details) != 1 || got.Details[c.field] == "" {
				t.Fatalf("details = %v, want %s alone", got.Details, c.field)
			}
		})
	}
}

func TestCreateBatch_AContractorIsNamedOnlyWhereSheHoldsAGrantedAttachment(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	attached, elsewhere := e.Colleague(fixture.Contractor()), e.Colleague(fixture.Contractor())
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, attached.ID)
	testdb.SeedGrantedAttachment(t, e.DB, e.AnotherEngagement().ID, elsewhere.ID)

	refused := e.refuseSeveral(batch(night(0, attached.ID), night(1, elsewhere.ID)), http.StatusBadRequest)
	if refused.Details[secondsStaff] == "" {
		t.Fatalf("details = %v, want %s", refused.Details, secondsStaff)
	}

	e.addSeveral(batch(night(0, attached.ID), night(1, attached.ID)))
}

func TestCreateBatch_ADoulaAddsOnlyHerOwn(t *testing.T) {
	t.Run("a Doula names a colleague", func(t *testing.T) {
		e := newEnv(t, signedInAs(fixture.Doula()))
		if got := e.refuseSeveral(batch(night(0, ""), night(1, e.attachedDoula().ID)), http.StatusForbidden); got.Details[secondsStaff] == "" {
			t.Fatalf("details = %v, want %s", got.Details, secondsStaff)
		}
	})
	t.Run("an Admin who is no Doula names nobody", func(t *testing.T) {
		e := newEnv(t, signedInAs(fixture.Admin()))
		if got := e.refuseSeveral(batch(night(0, e.Colleague().ID), night(1, "")), http.StatusForbidden); got.Details[secondsStaff] == "" {
			t.Fatalf("details = %v, want %s", got.Details, secondsStaff)
		}
	})
}

func TestCreateBatch_HoldsFromOneVisitToTwelveWeeksOfThem(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	nights := make([]visit.BatchVisit, 0, visit.MaxBatchVisits+1)
	for day := range visit.MaxBatchVisits + 1 {
		nights = append(nights, night(day, ""))
	}

	for name, request := range map[string]visit.BatchRequest{"none": {}, "one too many": batch(nights...)} {
		if got := e.refuseSeveral(request, http.StatusBadRequest); got.Details["visits"] == "" {
			t.Fatalf("%s: details = %v, want the count refused", name, got.Details)
		}
	}
	if made := e.addSeveral(batch(nights[:visit.MaxBatchVisits]...)); len(made.Visits) != visit.MaxBatchVisits {
		t.Fatalf("made = %d, want %d", len(made.Visits), visit.MaxBatchVisits)
	}
}

func TestCreateBatch_RefusesAnErasedClient(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)

	got := e.refuseSeveral(batch(night(0, "")), http.StatusConflict)

	if _, want := clientstanding.ActAddVisit.Check(clientstanding.Erased); got.Message != want {
		t.Errorf("message = %q, want %q", got.Message, want)
	}
}

func TestCreateBatch_AZoneItCannotReadIsAFailureNotARefusal(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	e.Exec(`UPDATE practices SET timezone = 'Not/AZone' WHERE id = $1`, e.Practice.ID)

	e.refuseSeveral(batch(night(0, "")), http.StatusInternalServerError)
}

// One warning says every overlap and which Visit of the set each is about,
// against the Visits already saved and against the set's own.
func TestCreateBatch_OneWarningNamesEveryOverlap(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	priya, joss := e.Colleague(fixture.StaffName("Priya Raman")), e.Colleague()
	held := planned(23).AddDate(0, 0, 1)
	e.seedPlanned(e.AnotherEngagement().ID, priya.ID, held, nil)
	request := batch(night(0, priya.ID), night(1, priya.ID), night(3, priya.ID), night(3, joss.ID), night(3, priya.ID))

	got := reqtest.Expect[visit.OverlapResponse](t, http.MethodPost, e.visitsURL(batchPath), http.StatusConflict, e.SignedIn, reqtest.JSON(request))

	var said []string
	for _, o := range got.Overlaps {
		if o.VisitIndex == nil || o.StaffID != priya.ID || o.StaffName != "Priya Raman" {
			t.Fatalf("overlap = %+v, want one of Priya's, by index", o)
		}
		said = append(said, fmt.Sprintf("%d at %s", *o.VisitIndex, o.ScheduledAt.UTC().Format(time.RFC3339)))
	}
	want := []string{"1 at " + *rfc3339(held), "4 at " + *request.Visits[2].ScheduledAt}
	if got.Code != apierr.CodeVisitOverlap || !slices.Equal(said, want) {
		t.Fatalf("%s: overlaps = %v, want %v", got.Code, said, want)
	}
	if n := countVisits(t, e.DB, e.Engagement.ID); n != 0 {
		t.Fatalf("visits = %d, want 0 before Staff save anyway", n)
	}

	request.AllowOverlap = true
	made := e.addSeveral(request)
	e.requireOverlapsSaid(made, false, true, true, false, true)
}

// A long Visit can overlap two that do not overlap each other. The warning
// names the first; the Activity entry of each says so.
func TestCreateBatch_EveryVisitThatOverlapsSaysSo(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	at := func(from, to int) visit.BatchVisit {
		return visit.BatchVisit{ScheduledAt: rfc3339(planned(from)), ScheduledEndAt: rfc3339(planned(to))}
	}
	request := batch(at(9, 10), at(11, 12), at(8, 13))

	got := reqtest.Expect[visit.OverlapResponse](t, http.MethodPost, e.visitsURL(batchPath), http.StatusConflict, e.SignedIn, reqtest.JSON(request))
	if len(got.Overlaps) != 1 || *got.Overlaps[0].VisitIndex != 2 || !got.Overlaps[0].ScheduledAt.Equal(planned(9)) {
		t.Fatalf("overlaps = %+v, want the third Visit's with the first", got.Overlaps)
	}

	request.AllowOverlap = true
	e.requireOverlapsSaid(e.addSeveral(request), true, true, true)
}

func (e *env) requireOverlapsSaid(made visit.BatchResponse, want ...bool) {
	e.T.Helper()
	for i, overlaps := range want {
		if got := testdb.Scalar[bool](e.T, e.DB.Admin, `SELECT COALESCE((diff->>'overlapAllowed')::boolean, false) FROM activity WHERE action = 'visit_logged' AND diff->>'visitId' = $1`, made.Visits[i].VisitID); got != overlaps {
			e.T.Errorf("visit %d says it overlaps = %v, want %v", i, got, overlaps)
		}
	}
}
