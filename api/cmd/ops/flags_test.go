package main

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/testdb"
)

const (
	flagPracticeName = "Rooted Birth Collective"
	segmentFounding  = "Founding"
	segmentRenamed   = "First ten"
	unknownSegmentID = "6f1d2f0c-6a55-4a52-9d0e-0d3f0f6f7a11"
)

var examplePath = "/api/flags/" + string(flag.Example.Key())

type flagStack struct {
	*opsStack
	practiceID string
	keys       int
}

func newFlagStack(t *testing.T) *flagStack {
	t.Helper()
	s := &flagStack{opsStack: newOpsStack(t, false)}
	s.practiceID = testdb.SeedPractice(t, s.db, flagPracticeName)
	return s
}

// change makes one change under a fresh code and a key of its own.
func (s *flagStack) change(path string, body map[string]any) *httptest.ResponseRecorder {
	s.t.Helper()
	s.keys++
	return s.postKeyed(path, s.steppedUpCookie(), fmt.Sprintf("key-%d", s.keys), body)
}

func bodyOf[T any](t *testing.T, w *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatalf("read body %s: %v", w.Body, err)
	}
	return v
}

func (s *flagStack) read(path string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.send(http.MethodGet, path, s.signedInCookie(), nil, nil)
}

func (s *flagStack) segment(name string) string {
	s.t.Helper()
	return bodyOf[opsapi.SegmentView](s.t, s.change("/api/segments", map[string]any{fieldName: name})).ID
}

func (s *flagStack) gonePractice() string {
	s.t.Helper()
	gone := testdb.SeedPractice(s.t, s.db, "Gone")
	testdb.SeedPracticeDeletion(s.t, s.db, gone, listSignedUp, listGrantedAt, &listGrantedAt)
	return gone
}

// requireField requires a 400 with a message about field.
func requireField(t *testing.T, w *httptest.ResponseRecorder, field, want string) {
	t.Helper()
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body %s", w.Code, w.Body)
	}
	if got := decodeError(t, w).Details[field]; got != want {
		t.Errorf("%s = %q, want %q", field, got, want)
	}
}

func TestFlagList_ShowsEveryRegisteredFlagAndReadsOneWithNoRowAsOff(t *testing.T) {
	s := newFlagStack(t)

	list := bodyOf[opsapi.FlagList](t, s.read("/api/flags"))

	if len(list.Items) != len(flag.Registered()) {
		t.Fatalf("flags = %d, want %d", len(list.Items), len(flag.Registered()))
	}
	i := slices.IndexFunc(list.Items, func(f opsapi.FlagRow) bool { return f.Key == flag.Example.Key() })
	want := opsapi.FlagRow{Key: flag.Example.Key(), Description: flag.Example.Description(), Issue: flag.Example.Issue()}
	if i < 0 || list.Items[i] != want {
		t.Errorf("flags = %+v, want %+v among them", list.Items, want)
	}
}

func TestFlagEveryone_TurnsOnAndOffAndRecordsWhatItBecame(t *testing.T) {
	s := newFlagStack(t)

	on := bodyOf[opsapi.FlagView](t, s.change(examplePath+"/everyone", map[string]any{fieldOn: true}))

	if !on.OnForEveryone || !flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Error("the Flag is not on for everyone")
	}
	s.requireAct("flag_everyone_changed", wantAct{steppedUp: s.now, at: s.now, details: `{"on": true, "flag": "example", "requestKey": "key-1"}`})

	requireConflict(t, s.change(examplePath+"/everyone", map[string]any{fieldOn: true}), "This Flag is already on for everyone, so nothing has changed.")

	off := bodyOf[opsapi.FlagView](t, s.change(examplePath+"/everyone", map[string]any{fieldOn: false}))
	if off.OnForEveryone || flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Error("the Flag is still on for everyone")
	}
	requireConflict(t, s.change(examplePath+"/everyone", map[string]any{fieldOn: false}), "This Flag is already not on for everyone, so nothing has changed.")
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'flag_everyone_changed'`); n != 2 {
		t.Errorf("acts = %d, want 2: a refused change records none", n)
	}
	if n := s.count(`SELECT count(*) FROM activity`); n != 0 {
		t.Errorf("Activity rows = %d, want none in a Practice's own Activity", n)
	}
}

func TestFlagPractice_AddsAndRemovesOneAndRecordsIt(t *testing.T) {
	s := newFlagStack(t)
	path := examplePath + "/practices"

	added := bodyOf[opsapi.FlagView](t, s.change(path, map[string]any{fieldPracticeID: " " + strings.ToUpper(s.practiceID) + " ", fieldOn: true}))

	want := []opsapi.ListedPractice{{ID: s.practiceID, Name: flagPracticeName}}
	if !slices.Equal(added.Practices, want) || !flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Errorf("practices = %+v, want %+v and the Flag on", added.Practices, want)
	}
	s.requireAct("flag_practice_changed", wantAct{
		subjectKind: string(opsapi.SubjectPractice), subjectID: s.practiceID, steppedUp: s.now, at: s.now,
		details: `{"on": true, "flag": "example", "requestKey": "key-1"}`,
	})
	requireConflict(t, s.change(path, map[string]any{fieldPracticeID: s.practiceID, fieldOn: true}),
		flagPracticeName+" is already listed on this Flag, so nothing has changed.")

	removed := bodyOf[opsapi.FlagView](t, s.change(path, map[string]any{fieldPracticeID: s.practiceID, fieldOn: false}))
	if len(removed.Practices) != 0 || flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Errorf("practices = %+v, want none and the Flag off", removed.Practices)
	}
}

func TestFlagPractice_RefusesAnIDThatIsNotALivePractice(t *testing.T) {
	s := newFlagStack(t)
	segmentPath := "/api/segments/" + s.segment(segmentFounding) + "/practices"

	for _, id := range []string{"", malformedPracticeID, unknownPracticeID, s.gonePractice()} {
		requireField(t, s.change(examplePath+"/practices", map[string]any{fieldPracticeID: id, fieldOn: true}), fieldPracticeID, msgFlagPracticeID)
		requireField(t, s.change(segmentPath, map[string]any{fieldPracticeID: id, fieldIn: true}), fieldPracticeID, msgFlagPracticeID)
	}
}

func TestFlagPractice_ADeletedPracticeCanStillBeRemoved(t *testing.T) {
	s := newFlagStack(t)
	gone := s.gonePractice()
	if _, err := s.db.Admin.ExecContext(t.Context(), `INSERT INTO flag_practices VALUES ($1, $2)`, flag.Example.Key(), gone); err != nil {
		t.Fatal(err)
	}
	if v := bodyOf[opsapi.FlagView](t, s.read(examplePath)); len(v.Practices) != 1 || !v.Practices[0].Deleted {
		t.Fatalf("practices = %+v, want the deleted one, marked", v.Practices)
	}

	v := bodyOf[opsapi.FlagView](t, s.change(examplePath+"/practices", map[string]any{fieldPracticeID: gone, fieldOn: false}))

	if len(v.Practices) != 0 {
		t.Errorf("practices = %+v, want none", v.Practices)
	}
}

func TestFlagSegment_TurnsOnForWhoIsInItAndHoldsItFromDeletion(t *testing.T) {
	s := newFlagStack(t)
	id := s.segment(segmentFounding)
	s.segment("Other")
	path := examplePath + "/segments"
	s.change("/api/segments/"+id+"/practices", map[string]any{fieldPracticeID: s.practiceID, fieldIn: true})

	added := bodyOf[opsapi.FlagView](t, s.change(path, map[string]any{fieldSegmentID: id, fieldOn: true}))

	if len(added.Segments) != 1 || added.Segments[0].ID != id || added.Segments[0].PracticeCount != 1 || len(added.OtherSegments) != 1 {
		t.Errorf("segments = %+v, others = %+v", added.Segments, added.OtherSegments)
	}
	if !flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Error("the Flag is off for a Practice in the Segment")
	}
	s.requireAct("flag_segment_changed", wantAct{steppedUp: s.now, at: s.now,
		details: `{"on": true, "flag": "example", "segmentId": "` + id + `", "requestKey": "key-4", "segmentName": "Founding"}`})
	requireConflict(t, s.change(path, map[string]any{fieldSegmentID: id, fieldOn: true}), "Founding is already listed on this Flag, so nothing has changed.")
	requireConflict(t, s.change("/api/segments/"+id+"/deletion", map[string]any{}),
		"This Segment cannot be deleted while a Flag lists it. Take it off example first.")

	bodyOf[opsapi.FlagView](t, s.change(path, map[string]any{fieldSegmentID: id, fieldOn: false}))
	if flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Error("the Flag is still on through a Segment it no longer lists")
	}
	requireField(t, s.change(path, map[string]any{fieldSegmentID: unknownSegmentID, fieldOn: true}), fieldSegmentID, msgFlagSegmentID)
}

func TestSegment_IsCreatedRenamedFilledEmptiedAndDeleted(t *testing.T) {
	s := newFlagStack(t)
	id := s.segment("  " + segmentFounding + "  ")
	path := "/api/segments/" + id
	s.requireAct("segment_created", wantAct{steppedUp: s.now, at: s.now, details: `{"name": "Founding", "segmentId": "` + id + `", "requestKey": "key-1"}`})

	renamed := bodyOf[opsapi.SegmentView](t, s.change(path+"/name", map[string]any{fieldName: segmentRenamed}))
	if renamed.Name != segmentRenamed {
		t.Errorf("name = %q, want First ten", renamed.Name)
	}
	s.requireAct("segment_renamed", wantAct{steppedUp: s.now, at: s.now,
		details: `{"name": "First ten", "before": "Founding", "segmentId": "` + id + `", "requestKey": "key-2"}`})

	filled := bodyOf[opsapi.SegmentView](t, s.change(path+"/practices", map[string]any{fieldPracticeID: s.practiceID, fieldIn: true}))
	if len(filled.Practices) != 1 || filled.Practices[0].Name != flagPracticeName {
		t.Errorf("practices = %+v, want the one added", filled.Practices)
	}
	s.requireAct("segment_practice_changed", wantAct{
		subjectKind: string(opsapi.SubjectPractice), subjectID: s.practiceID, steppedUp: s.now, at: s.now,
		details: `{"in": true, "segmentId": "` + id + `", "requestKey": "key-3", "segmentName": "First ten"}`,
	})
	requireConflict(t, s.change(path+"/practices", map[string]any{fieldPracticeID: s.practiceID, fieldIn: true}),
		flagPracticeName+" is already in this Segment, so nothing has changed.")
	list := bodyOf[opsapi.SegmentList](t, s.read("/api/segments"))
	if len(list.Items) != 1 || list.Items[0].PracticeCount != 1 {
		t.Errorf("segments = %+v, want one holding one Practice", list.Items)
	}

	deleted := bodyOf[opsapi.SegmentDeleted](t, s.change(path+"/deletion", map[string]any{}))
	if deleted.Name != segmentRenamed || s.count(`SELECT count(*) FROM segments`)+s.count(`SELECT count(*) FROM segment_practices`) != 0 {
		t.Errorf("deleted = %+v, and rows remain", deleted)
	}
	s.requireAct("segment_deleted", wantAct{steppedUp: s.now, at: s.now,
		details: `{"name": "First ten", "segmentId": "` + id + `", "requestKey": "key-5", "practiceIds": ["` + s.practiceID + `"]}`})
}

func TestSegment_APracticeCanBeTakenOut(t *testing.T) {
	s := newFlagStack(t)
	path := "/api/segments/" + s.segment(segmentFounding) + "/practices"
	s.change(path, map[string]any{fieldPracticeID: s.practiceID, fieldIn: true})

	v := bodyOf[opsapi.SegmentView](t, s.change(path, map[string]any{fieldPracticeID: s.practiceID, fieldIn: false}))

	if len(v.Practices) != 0 {
		t.Errorf("practices = %+v, want none", v.Practices)
	}
}

func TestSegment_RefusesANameThatIsMissingTooLongTakenOrTheSame(t *testing.T) {
	s := newFlagStack(t)
	id := s.segment(segmentFounding)
	s.segment("Other")

	for name, want := range map[string]string{
		"  ":                    msgSegmentName,
		strings.Repeat("é", 81): msgSegmentName,
		"OTHER":                 msgSegmentNameTaken,
	} {
		requireField(t, s.change("/api/segments", map[string]any{fieldName: name}), fieldName, want)
		requireField(t, s.change("/api/segments/"+id+"/name", map[string]any{fieldName: name}), fieldName, want)
	}
	requireField(t, s.change("/api/segments/"+id+"/name", map[string]any{fieldName: segmentFounding}), fieldName, msgSegmentSameName)
}

func TestSegment_AFlagNoLongerRegisteredHoldsNothingBack(t *testing.T) {
	s := newFlagStack(t)
	id := s.segment(segmentFounding)
	if _, err := s.db.Admin.ExecContext(t.Context(), `INSERT INTO flag_segments VALUES ('removed-last-year', $1)`, id); err != nil {
		t.Fatal(err)
	}
	if v := bodyOf[opsapi.SegmentView](t, s.read("/api/segments/"+id)); len(v.Flags) != 0 {
		t.Errorf("flags = %v, want none", v.Flags)
	}

	bodyOf[opsapi.SegmentDeleted](t, s.change("/api/segments/"+id+"/deletion", map[string]any{}))
}

func TestFlagsAndSegments_AnUnknownOneIsNotFound(t *testing.T) {
	s := newFlagStack(t)
	for _, path := range []string{"/api/flags/nope", "/api/segments/" + unknownSegmentID, "/api/segments/not-an-id"} {
		if w := s.read(path); w.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d, want 404", path, w.Code)
		}
	}
	unknown := "/api/segments/" + unknownSegmentID
	for path, body := range map[string]map[string]any{
		"/api/flags/nope/everyone":  {fieldOn: true},
		"/api/flags/nope/practices": {fieldPracticeID: s.practiceID, fieldOn: true},
		"/api/flags/nope/segments":  {fieldSegmentID: unknownSegmentID, fieldOn: true},
		unknown + "/name":           {fieldName: "New"},
		unknown + "/practices":      {fieldPracticeID: s.practiceID, fieldIn: true},
		unknown + "/deletion":       {},
	} {
		if w := s.change(path, body); w.Code != http.StatusNotFound {
			t.Errorf("POST %s = %d, want 404; body %s", path, w.Code, w.Body)
		}
	}
}

// everyChange is one request to each route that changes a Flag or a Segment.
func (s *flagStack) everyChange(segmentID string) map[string]map[string]any {
	segment := "/api/segments/" + segmentID
	return map[string]map[string]any{
		examplePath + "/everyone":  {fieldOn: true},
		examplePath + "/practices": {fieldPracticeID: s.practiceID, fieldOn: true},
		examplePath + "/segments":  {fieldSegmentID: segmentID, fieldOn: true},
		"/api/segments":            {fieldName: "Another"},
		segment + "/name":          {fieldName: "Renamed"},
		segment + "/practices":     {fieldPracticeID: s.practiceID, fieldIn: true},
	}
}

func TestFlagsAndSegments_EveryChangeNeedsAFreshCodeAndAKeyAndNothingElse(t *testing.T) {
	s := newFlagStack(t)
	id := s.segment(segmentFounding)
	changes := s.everyChange(id)
	changes["/api/segments/"+id+"/deletion"] = map[string]any{}
	before := s.count(`SELECT count(*) FROM operator_acts WHERE action LIKE 'flag%' OR action LIKE 'segment%'`)

	for path, body := range changes {
		if w := s.postKeyed(path, s.signedInCookie(), "k", body); w.Code != http.StatusForbidden {
			t.Errorf("%s with no fresh code = %d, want 403", path, w.Code)
		}
		if w := s.postKeyed(path, s.steppedUpCookie(), "", body); w.Code != http.StatusBadRequest {
			t.Errorf("%s with no key = %d, want 400", path, w.Code)
		}
		body["who"] = opName
		if w := s.change(path, body); w.Code < 400 || w.Code >= 500 {
			t.Errorf("%s naming who = %d, want a refusal", path, w.Code)
		}
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action LIKE 'flag%' OR action LIKE 'segment%'`); n != before {
		t.Errorf("acts = %d, want %d: nothing refused is recorded", n, before)
	}
}

func TestFlagsAndSegments_ARetryUnderTheSameKeyChangesNothingAgain(t *testing.T) {
	s := newFlagStack(t)
	id := s.segment(segmentFounding)
	for path, body := range s.everyChange(id) {
		first := s.postKeyed(path, s.steppedUpCookie(), "once", body)
		acts := s.count(`SELECT count(*) FROM operator_acts WHERE details->>'requestKey' = 'once'`)

		requireReplay(t, first, s.postKeyed(path, s.steppedUpCookie(), "once", body))

		if n := s.count(`SELECT count(*) FROM operator_acts WHERE details->>'requestKey' = 'once'`); n != acts {
			t.Errorf("%s: acts = %d after the retry, want %d", path, n, acts)
		}
	}

	w := s.postKeyed(examplePath+"/everyone", s.steppedUpCookie(), "once", map[string]any{fieldOn: false})
	if w.Code != http.StatusUnprocessableEntity {
		t.Errorf("the key reused for another change = %d, want 422", w.Code)
	}
}

func TestSegmentDeletion_ARetryAnswersTheSame(t *testing.T) {
	s := newFlagStack(t)
	path := "/api/segments/" + s.segment(segmentFounding) + "/deletion"
	first := s.postKeyed(path, s.steppedUpCookie(), "gone", map[string]any{})

	requireReplay(t, first, s.postKeyed(path, s.steppedUpCookie(), "gone", map[string]any{}))
}

func TestOperatorLog_ShowsAFlagChangeUnderTheOperatorAndThePractice(t *testing.T) {
	s := newFlagStack(t)
	s.change(examplePath+"/practices", map[string]any{fieldPracticeID: s.practiceID, fieldOn: true})

	w := s.read("/api/operator-log")

	for _, want := range []string{`"action":"flag_practice_changed"`, `"flag":"example"`, flagPracticeName, opName} {
		if !strings.Contains(w.Body.String(), want) {
			t.Errorf("the log lacks %s: %s", want, w.Body)
		}
	}
}
