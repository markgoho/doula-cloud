package client_test

import (
	"encoding/json/jsontext"
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/testdb"
)

func TestActivityHandler_ResumesBetweenTwoEntriesOfOneInstant(t *testing.T) {
	c := newCast(t)
	id := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	seedRefusedRequest(t, c.DB, c.PracticeID, id, c.OwnerID, kindBirth)

	_, all, _ := c.activityPage(t, c.OwnerUID, id, "")
	if len(all.Items) != 2 || !all.Items[0].At.Equal(all.Items[1].At) {
		t.Fatalf("items = %+v, want a decision and an asking at one instant", all.Items)
	}
	decided, asked := all.Items[0], all.Items[1]
	_, rest, _ := c.activityPage(t, c.OwnerUID, id, pagecursor.Encode(decided.At, decided.ID))
	if len(rest.Items) != 1 || rest.Items[0].ID != asked.ID {
		t.Fatalf("after the decision: %+v, want the asking and nothing it follows", rest.Items)
	}
	_, none, _ := c.activityPage(t, c.OwnerUID, id, pagecursor.Encode(asked.At, asked.ID))
	if len(none.Items) != 0 {
		t.Fatalf("after the asking: %+v, want nothing", none.Items)
	}
}

func TestActivityHandler_SaysAnEntryItCannotReadIsUnreadable(t *testing.T) {
	c := newCast(t)
	id := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	testdb.SeedActivityWithDiff(t, c.DB, c.PracticeID, activity.SubjectClient, id, eventUpdated, activity.StaffActor(c.OwnerID), jsontext.Value(`[]`))
	_, page, _ := c.activityPage(t, c.OwnerUID, id, "")
	if len(page.Items) != 1 || !page.Items[0].Unreadable {
		t.Fatalf("items = %+v, want one unreadable entry", page.Items)
	}
}

func TestMergePreview_RefusesWhatTheMergeRefuses(t *testing.T) {
	c := newCast(t)
	source, other := c.seedPair(t, "refuse", true)
	erased := c.seedPerson(t, person{Given: "Gone"})
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, erased); err != nil {
		t.Fatalf("erase: %v", err)
	}
	if got, _ := c.previewStatus(t, c.OwnerUID, "00000000-0000-0000-0000-000000000000", other); got != http.StatusNotFound {
		t.Errorf("unknown open record: status = %d, want 404", got)
	}
	for name, tc := range map[string]struct {
		uid, source, other string
		want               int
	}{
		"the open record is erased":                          {c.OwnerUID, erased, other, http.StatusConflict},
		"the other record is erased":                         {c.OwnerUID, source, erased, http.StatusConflict},
		"the contractor is attached to the open record only": {c.AttachedUID, source, c.seedPerson(t, person{Given: "Unreached", Email: "a-refuse@example.com"}), http.StatusNotFound},
	} {
		if got, _ := c.previewStatus(t, tc.uid, tc.source, tc.other); got != tc.want {
			t.Errorf("%s: status = %d, want %d", name, got, tc.want)
		}
	}
}

func TestMergePreview_SaysWhichRecordEachPracticeAnswerComesFrom(t *testing.T) {
	c := newCast(t)
	seedFieldTemplate(t, c.DB, c.PracticeID, `[{"id":"a","label":"Doctor","type":"text","order":1,"archived":false},{"id":"b","label":"Hospital","type":"text","order":2,"archived":false},{"id":"c","label":"Pharmacy","type":"text","order":3,"archived":false}]`)
	source, other := c.seedPair(t, "answers", true)
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET field_values = '{"a":"Dr. One","b":"St. Mary"}' WHERE id = $1`, source); err != nil {
		t.Fatalf("source: %v", err)
	}
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET field_values = '{"a":"Dr. Two","c":"Corner Rx"}' WHERE id = $1`, other); err != nil {
		t.Fatalf("other: %v", err)
	}
	_, preview := c.previewStatus(t, c.OwnerUID, source, other)
	from := map[string]string{}
	for _, q := range preview.Questions {
		from[q.Label] = string(q.From)
	}
	if from[labelDoctor] != fromKeptKey || from["Hospital"] != fromKeptKey || from["Pharmacy"] != fromJoinedKey {
		t.Fatalf("questions = %v, want the kept record's answers to stand and the joined record's to fill the blank", from)
	}
}
