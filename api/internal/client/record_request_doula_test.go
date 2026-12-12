package client_test

import (
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/testdb"
)

func seedRequestNamingADoula(t *testing.T, db *testdb.DB, practiceID, clientID, requestedBy, doulaID, kind string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, doula_staff_id) VALUES ($1, $2, $3, $4, $5)`,
		practiceID, clientID, kind, requestedBy, doulaID,
	); err != nil {
		t.Fatalf("seed request naming a Doula: %v", err)
	}
}

func TestDetailHandler_AWaitingRequestNamesTheDoulaAskedForAndAnotherNamesNobody(t *testing.T) {
	c := newCast(t)
	named := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	seedRequestNamingADoula(t, c.DB, c.PracticeID, named, c.OwnerID, c.EmployeeID, kindBirth)
	seedPendingRequest(t, c.DB, c.PracticeID, named, c.OwnerID, kindPostpartum)

	byKind := map[string]client.RequestSummary{}
	for _, req := range c.detailOf(t, c.OwnerUID, named).Requests.Waiting {
		byKind[req.Kind] = req
	}
	birth, postpartum := byKind[kindBirth], byKind[kindPostpartum]
	if birth.DoulaStaffID == nil || *birth.DoulaStaffID != c.EmployeeID || birth.DoulaName == nil || *birth.DoulaName != "Test Staff "+c.EmployeeUID {
		t.Fatalf("birth request = %+v, want the Doula who was asked for, by id and name", birth)
	}
	if postpartum.DoulaStaffID != nil || postpartum.DoulaName != nil {
		t.Fatalf("postpartum request = %+v, want no Doula where none was asked for", postpartum)
	}
}

func TestDetailHandler_AWaitingRequestCarriesTheDueDateItWasAskedWith(t *testing.T) {
	c := newCast(t)
	id := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, due_date) VALUES ($1, $2, $3, $4, '2027-05-10')`,
		c.PracticeID, id, kindBirth, c.OwnerID,
	); err != nil {
		t.Fatalf("seed request with a due date: %v", err)
	}
	seedPendingRequest(t, c.DB, c.PracticeID, id, c.OwnerID, kindPostpartum)

	byKind := map[string]client.RequestSummary{}
	for _, req := range c.detailOf(t, c.OwnerUID, id).Requests.Waiting {
		byKind[req.Kind] = req
	}
	if birth := byKind[kindBirth]; birth.DueDate == nil || *birth.DueDate != "2027-05-10" {
		t.Fatalf("birth request = %+v, want the due date 2027-05-10", birth)
	}
	if postpartum := byKind[kindPostpartum]; postpartum.DueDate != nil {
		t.Fatalf("postpartum request = %+v, want no due date where none was given", postpartum)
	}
}

func TestDetailHandler_AWaitingRequestNamesADoulaWhoHasLeftAsAFormerColleague(t *testing.T) {
	c := newCast(t)
	id := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	seedRequestNamingADoula(t, c.DB, c.PracticeID, id, c.OwnerID, c.EmployeeID, kindBirth)
	testdb.RemoveMembership(t, c.DB, c.EmployeeID)

	got := c.detailOf(t, c.OwnerUID, id).Requests.Waiting
	if len(got) != 1 || got[0].DoulaStaffID == nil || got[0].DoulaName == nil || *got[0].DoulaName != activity.DepartedStaffName {
		t.Fatalf("waiting = %+v, want the Doula's id and the departed-staff name", got)
	}
}

func TestDetailHandler_AContractorsHistoryNeverNamesTheDoulaAskedFor(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, doula_staff_id, state, decided_by, decided_at, engagement_id)
		 VALUES ($1, $2, $3, $4, $5, 'approved', $4, now(), $6)`,
		c.PracticeID, f.ClientID, kindBirth, c.OwnerID, c.EmployeeID, f.Open,
	); err != nil {
		t.Fatalf("seed approved request: %v", err)
	}

	for _, reader := range []struct {
		Name, UID string
		Sees      bool
	}{{ownerRole, c.OwnerUID, true}, {castAttached, c.AttachedUID, false}} {
		var seen *client.RequestSummary
		for _, entry := range c.detailOf(t, reader.UID, f.ClientID).History {
			if entry.EngagementRequest != nil {
				seen = entry.EngagementRequest
			}
		}
		if seen == nil {
			t.Fatalf("%s: no request in history", reader.Name)
		}
		if named := seen.DoulaStaffID != nil || seen.DoulaName != nil; named != reader.Sees {
			t.Fatalf("%s: request = %+v, want the Doula named only where the reader may know it", reader.Name, seen)
		}
	}
}
