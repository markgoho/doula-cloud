package contracts_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	careCompleted = "completed"
	endedByCare   = "engagement_completed"
	endedTakenOff = "taken_off"
	priyaFullName = "Priya Raman"
	jossFullName  = "Joss Adeyemi"
	searchBishop  = "bishop"
)

// careEnded records a granted Attachment that ended for reason.
func (e *env) careEnded(engagementID, staffID, reason string) {
	e.T.Helper()
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		VALUES ($1, $2, 'granted', $2, now(), $2, $3)`, engagementID, staffID, reason)
}

// TestListContracts_CompletedCareKeepsItsDoulas proves (#4119) that a
// Contract on completed care names its Doula, once however many times it was
// completed, and is found under them in the rows, the count, a search and the
// CSV. A Doula taken off before it completed is not one of them.
func TestListContracts_CompletedCareKeepsItsDoulas(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaFullName))
	joss := e.Colleague(fixture.Doula(), fixture.StaffName(jossFullName))
	care, done := e.seedListed(statusSigned, listBase, fixture.Status(careCompleted), fixture.NewClient(fixture.ClientName("Quincy")))
	testdb.NameClient(t, e.DB, care.Client.ID, "Quinn", "Bishop")
	e.careEnded(care.ID, priya.ID, endedByCare)
	e.careEnded(care.ID, priya.ID, endedByCare)
	e.careEnded(care.ID, e.Staff.ID, endedByCare)
	e.careEnded(care.ID, joss.ID, endedTakenOff)
	e.seedListed(statusSigned, listBase)

	for name, req := range map[string]contracts.ListRequest{
		"a Doula":              {View: viewAll, Doula: priya.ID},
		"You":                  {View: viewAll, Mine: true},
		"a Doula and a search": {View: viewAll, Doula: priya.ID, Search: searchBishop},
		"You and a search":     {View: viewAll, Mine: true, Search: searchBishop},
	} {
		t.Run(name, func(t *testing.T) {
			out := e.search(req)
			if !slices.Equal(ids(out), []string{done}) || out.Total != 1 {
				t.Fatalf("rows = %v (total %d), want %s", ids(out), out.Total, done)
			}
			if got := out.Items[0].DoulaNames; len(got) != 2 || !slices.Contains(got, priyaFullName) || !slices.Contains(got, e.Staff.Name) || len(out.Items[0].DoulaIDs) != 2 {
				t.Fatalf("doulas = %v %v, want Priya and the reader, once each", got, out.Items[0].DoulaIDs)
			}
			rows := e.exportRows(req)
			if len(rows) != 2 || rows[1][0] != "Quinn Bishop" || rows[1][7] != out.Items[0].DoulaNames[0]+"; "+out.Items[0].DoulaNames[1] {
				t.Fatalf("export = %v, want the row and its names", rows)
			}
		})
	}

	takenOff := contracts.ListRequest{View: viewAll, Doula: joss.ID}
	if out := e.search(takenOff); len(out.Items) != 0 || out.Total != 0 {
		t.Fatalf("taken off = %v (total %d), want nothing", ids(out), out.Total)
	}
	if rows := e.exportRows(takenOff); len(rows) != 1 {
		t.Fatalf("taken off export = %v, want the header alone", rows)
	}
}

// TestListContracts_ADepartedDoulaOfCompletedCareIsAFormerColleague proves a
// Doula whose Membership is gone is named as the Invoices list names them.
func TestListContracts_ADepartedDoulaOfCompletedCareIsAFormerColleague(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	gone := e.Colleague(fixture.Doula(), fixture.StaffName(priyaFullName))
	care, _ := e.seedListed(statusSigned, listBase, fixture.Status(careCompleted))
	e.careEnded(care.ID, gone.ID, endedByCare)
	e.Exec(`DELETE FROM practice_memberships WHERE staff_id = $1`, gone.ID)

	item := e.list("?view=" + viewAll).Items[0]
	if !slices.Equal(item.DoulaNames, []string{activity.DepartedStaffName}) || !slices.Equal(item.DoulaIDs, []string{gone.ID}) {
		t.Fatalf("doulas = %v %v, want a former colleague", item.DoulaNames, item.DoulaIDs)
	}
}

// TestListContracts_CompletedCareStaysOutOfAContractorsReach proves the wider
// filter is no way in: a contractor Doula reads no Contract on care that
// completed while they held it, nor on care they were taken off first, by any
// route or filter. The Owner, asking for that Doula, finds the first.
func TestListContracts_CompletedCareStaysOutOfAContractorsReach(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula(), fixture.Contractor()))
	owner := e.Colleague(fixture.Owner())
	held, heldContract := e.seedListed(statusSigned, listBase, fixture.Status(careCompleted), fixture.NewClient(fixture.ClientName("Quincy")))
	left, _ := e.seedListed(statusSigned, listBase, fixture.Status(careCompleted), fixture.NewClient(fixture.ClientName("Quincy")))
	_, current := e.seedListed(statusSigned, listBase, fixture.WithDoula(e.Staff))
	for _, care := range []fixture.EngagementRecord{held, left} {
		testdb.NameClient(t, e.DB, care.Client.ID, "Quinn", "Bishop")
	}
	e.careEnded(held.ID, e.Staff.ID, endedByCare)
	e.careEnded(left.ID, e.Staff.ID, endedTakenOff)

	for _, c := range []struct {
		req  contracts.ListRequest
		want []string
	}{
		{contracts.ListRequest{View: viewAll}, []string{current}},
		{contracts.ListRequest{View: viewAll, Mine: true}, []string{current}},
		{contracts.ListRequest{View: viewAll, Doula: e.Staff.ID}, []string{current}},
		{contracts.ListRequest{View: viewAll, Mine: true, Doula: e.Staff.ID}, []string{current}},
		{contracts.ListRequest{View: viewAll, Search: searchBishop}, []string{}},
		{contracts.ListRequest{View: viewAll, Mine: true, Doula: e.Staff.ID, Search: searchBishop}, []string{}},
	} {
		if out := e.search(c.req); !slices.Equal(ids(out), c.want) || out.Total != len(c.want) {
			t.Errorf("POST %+v = %v (total %d), want %v", c.req, ids(out), out.Total, c.want)
		}
		reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(exportPath), http.StatusForbidden, e.SignedIn, reqtest.JSON(c.req))
	}
	for _, query := range []string{"?view=all", "?view=all&mine=true", "?view=all&doula=" + e.Staff.ID} {
		if out := e.list(query); !slices.Equal(ids(out), []string{current}) || out.Total != 1 {
			t.Errorf("GET %s = %v (total %d), want %s alone", query, ids(out), out.Total, current)
		}
	}
	for _, care := range []fixture.EngagementRecord{held, left} {
		reqtest.ExpectStatus(t, http.MethodGet, e.contractURLOf(care.ID, ""), http.StatusNotFound, e.SignedIn)
		reqtest.ExpectStatus(t, http.MethodGet, e.contractURLOf(care.ID, "/pdf"), http.StatusForbidden, e.SignedIn)
	}

	found := reqtest.Expect[contracts.ListResponse](t, http.MethodPost, e.searchURL(), http.StatusOK, e.As(owner),
		reqtest.JSON(contracts.ListRequest{View: viewAll, Doula: e.Staff.ID, Search: searchBishop}))
	if !slices.Equal(ids(found), []string{heldContract}) || found.Total != 1 {
		t.Fatalf("the Owner's list = %v (total %d), want %s", ids(found), found.Total, heldContract)
	}
}
