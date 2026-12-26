package client_test

import (
	"encoding/json/v2"
	"maps"
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/testdb"
)

func listWith(t *testing.T, srvURL, session, practiceID, query string) []client.ListItem {
	t.Helper()
	resp := authedGet(t, session, srvURL+"/api/practices/"+practiceID+"/clients"+query)
	defer resp.Body.Close()
	var out client.ListResponse
	if err := json.UnmarshalRead(resp.Body, &out); err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("%s: status = %d, err = %v", query, resp.StatusCode, err)
	}
	return out.Items
}

func idsOf(items []client.ListItem) map[string]bool {
	ids := map[string]bool{}
	for _, item := range items {
		ids[item.ClientID] = true
	}
	return ids
}

func wantExactly(t *testing.T, what string, got []client.ListItem, want ...string) {
	t.Helper()
	ids := idsOf(got)
	if len(got) != len(want) {
		t.Fatalf("%s: got %d Clients %v, want %d", what, len(got), ids, len(want))
	}
	for _, id := range want {
		if !ids[id] {
			t.Fatalf("%s: missing %s in %v", what, id, ids)
		}
	}
}

func TestListHandler_OwesNarrowsToClientsWithAnOpenInvoiceNotOnItsWay(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Owes Filter Practice")
	const ownerUID = "staff-owes-filter-owner"
	testdb.SeedStaffAtPractice(t, db, practiceID, ownerUID, []string{ownerRole}, "employee")

	open, openEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Open Owes", "open-owes@example.com", "active")
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, openEngagement, "signed"), "open", 150000)

	overdue, overdueEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Overdue Owes", "overdue-owes@example.com", "active")
	seedClientInvoiceDue(t, db, practiceID, seedClientContract(t, db, overdueEngagement, "signed"), lateDueAt)

	_, processingEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Processing", "processing-owes@example.com", "active")
	processingContract := seedClientContract(t, db, processingEngagement, "signed")
	seedClientInvoice(t, db, practiceID, processingContract, "open", 150000)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE invoices SET payment_processing_since = now() WHERE contract_id = $1`, processingContract,
	); err != nil {
		t.Fatalf("mark payment processing: %v", err)
	}

	_, paidEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Paid Up", "paid-owes@example.com", "active")
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, paidEngagement, "signed"), "paid", 150000)

	completed, completedEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Completed Owes", "completed-owes@example.com", "completed")
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, completedEngagement, "signed"), "open", 150000)

	voided, voidedEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Voided Owes", "voided-owes@example.com", "active")
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, voidedEngagement, "voided"), "open", 150000)

	testdb.SeedEngagementInStatus(t, db, practiceID, "No Invoice", "no-invoice-owes@example.com", "active")

	srv, session := newServer(t, db, ownerUID)
	defer srv.Close()

	wantExactly(t, "owes narrows the current list", listWith(t, srv.URL, session, practiceID, "?owes=true"), open, overdue, voided)
	wantExactly(t, "owes narrows the past list", listWith(t, srv.URL, session, practiceID, "?owes=true&care=past"), completed)
	wantExactly(t, "owes narrows everyone", listWith(t, srv.URL, session, practiceID, "?owes=true&all=true"), open, overdue, completed, voided)
	wantExactly(t, "owes of not yet is nobody", listWith(t, srv.URL, session, practiceID, "?owes=true&care=notYet"))
}

func TestListHandler_NotYetHoldsClientsWithNoCareAndARequestWaiting(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Not Yet Practice")
	const ownerUID = "staff-not-yet-owner"
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, ownerUID, []string{ownerRole}, "employee")

	bare := testdb.SeedNamedClient(t, db, practiceID, "Bare One", "bare-one@example.com")
	waiting := testdb.SeedNamedClient(t, db, practiceID, "Waiting Request", "waiting@example.com")
	seedPendingRequest(t, db, practiceID, waiting, ownerID, "birth")
	returning, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "Returning Request", "returning@example.com", "completed")
	seedPendingRequest(t, db, practiceID, returning, ownerID, "birth")
	open, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "In Care", "in-care@example.com", "active")
	seedPendingRequest(t, db, practiceID, open, ownerID, "postpartum")
	ended, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "Care Ended", "ended@example.com", "completed")

	srv, session := newServer(t, db, ownerUID)
	defer srv.Close()

	wantExactly(t, "in care", listWith(t, srv.URL, session, practiceID, "?care=inCare"), open)
	wantExactly(t, "past", listWith(t, srv.URL, session, practiceID, "?care=past"), ended)
	wantExactly(t, "not yet by body", listByName(t, srv.URL, session, practiceID, client.ListRequest{Care: notYet}), bare, waiting, returning)
	wantExactly(t, "not yet, narrowed by a Doula who holds nobody", listWith(t, srv.URL, session, practiceID, "?care=notYet&doula=00000000-0000-0000-0000-000000000000"))

	resp := readClients(t, srv.URL, session, practiceID, "?care=notYet")
	wantExactly(t, "not yet", resp.Items, bare, waiting, returning)
	wantClientCount(t, resp, 3)
	for _, item := range resp.Items {
		if item.CareGroup != notYet {
			t.Fatalf("%s group = %q, want notYet", item.Name, item.CareGroup)
		}
	}
}

func TestListHandler_UnsignedNarrowsToOpenCareWithNoSignedContract(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Unsigned Filter Practice")
	const ownerUID = "staff-unsigned-filter-owner"
	testdb.SeedStaffAtPractice(t, db, practiceID, ownerUID, []string{ownerRole}, "employee")

	const intake = "intake"
	want := map[string]bool{}
	for _, c := range []struct {
		status, contract string
		isListed         bool
	}{
		{stateActive, "", true},
		{stateActive, "draft", true},
		{stateActive, contractSent, true},
		{stateActive, contractVoided, true},
		{stateActive, contractSigned, false},
		{intake, "", false},
		{intake, contractVoided, false},
		{intake, contractSent, true},
		{stateCompleted, "", false},
		{stateCompleted, contractSent, false},
	} {
		id, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, c.status+" "+c.contract, "", c.status)
		if c.contract != "" {
			seedClientContract(t, db, engagementID, c.contract)
		}
		if c.isListed {
			want[id] = true
		}
	}

	srv, session := newServer(t, db, ownerUID)
	defer srv.Close()

	ids := slices.Collect(maps.Keys(want))
	wantExactly(t, "unsigned", listWith(t, srv.URL, session, practiceID, "?unsigned=true"), ids...)
	wantExactly(t, "unsigned of everyone", listWith(t, srv.URL, session, practiceID, "?unsigned=true&all=true"), ids...)
}

func TestListHandler_OwesAndUnsignedCombineWithEachOtherAndMine(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-owner-filter-combo", []string{ownerRole}, "employee")
	const doulaUID = "employee-doula-filter-combo"
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, doulaUID, []string{doulaRole}, "employee")

	mineOwes, mineOwesEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Mine Owes", "mine-owes@example.com", "active")
	testdb.SeedGrantedAttachment(t, db, mineOwesEngagement, doulaID)
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, mineOwesEngagement, "signed"), "open", 150000)

	_, theirOwesEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Their Owes", "their-owes@example.com", "active")
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, theirOwesEngagement, "signed"), "open", 150000)

	mineNone, mineNoneEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Mine No Contract", "mine-none@example.com", "active")
	testdb.SeedGrantedAttachment(t, db, mineNoneEngagement, doulaID)

	both, bothOwesEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Both", "both-filters@example.com", "active")
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, bothOwesEngagement, "signed"), "open", 150000)
	seedEngagementForClient(t, db, both, practiceID, "active", "postpartum")

	srv, session := newServer(t, db, doulaUID)
	defer srv.Close()

	wantExactly(t, "mine+owes", listWith(t, srv.URL, session, practiceID, "?mine=true&owes=true"), mineOwes)
	wantExactly(t, "mine+unsigned", listWith(t, srv.URL, session, practiceID, "?mine=true&unsigned=true"), mineNone)
	if got := listWith(t, srv.URL, session, practiceID, "?owes=true"); len(got) != 3 {
		t.Fatalf("owes without mine = %d Clients, want 3", len(got))
	}
	wantExactly(t, "owes+unsigned", listWith(t, srv.URL, session, practiceID, "?owes=true&unsigned=true"), both)
}

func TestListHandler_OwesRefusesAnAmbientContractorButUnsignedIsAllowed(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Owes Contractor Practice")
	const contractorUID = "contractor-owes-filter"
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, contractorUID)
	mine, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Mine", "mine-contractor@example.com", "active")
	testdb.SeedGrantedAttachment(t, db, engagementID, contractorID)

	srv, session := newServer(t, db, contractorUID)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+practiceID+"/clients?owes=true")
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("owes status = %d, want 403", resp.StatusCode)
	}
	var body struct {
		Message string `json:"message"`
	}
	if err := json.UnmarshalRead(resp.Body, &body); err != nil || !strings.Contains(body.Message, "what they owe") {
		t.Fatalf("owes body = %+v, err = %v, want a plain-English refusal", body, err)
	}

	wantExactly(t, "unsigned", listWith(t, srv.URL, session, practiceID, "?unsigned=true"), mine)
}
