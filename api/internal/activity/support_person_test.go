package activity_test

import (
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func TestRecord_SupportPersonActor(t *testing.T) {
	db := testdb.New(t)
	e := fixture.Engagement(t, db, fixture.Practice(t, db))
	person := fixture.SupportPerson(t, db, e, "Alex Rivera", false)

	if err := record(t, db.App, activity.Entry{
		PracticeID:  e.PracticeID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   e.ID,
		Action:      string(activity.ActionSupportPersonJoined),
		Actor:       activity.SupportPersonActor(person.ID),
	}, activity.ScopedTo(e.PracticeID)); err != nil {
		t.Fatalf("record: %v", err)
	}

	r := readRow(t, db, e.PracticeID)
	if r.ActorKind != "support_person" || r.ActorStaffID != nil || r.ActorClientID != nil || r.ActorOperatorActID != nil {
		t.Fatalf("row = %+v, want a support person actor alone", r)
	}
	if got := testdb.Scalar[string](t, db.Admin, `SELECT actor_support_person_id::text FROM activity`); got != person.ID {
		t.Errorf("actor = %s, want %s", got, person.ID)
	}
}
