package client_test

import (
	"fmt"
	"net/http"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// erasedName is what an erasure leaves in place of a Client's name.
const erasedName = "Erased Client"

// TestListHandler_StandingPerReader: every reader's list still shows an
// erased Client with open care and says so, giving back nothing the erasure
// removed, and ?live=true leaves that Client out of the rows and the count
// (#4127). A contractor's list stays her own under both.
func TestListHandler_StandingPerReader(t *testing.T) {
	for name, reader := range map[string]struct {
		role         string
		isContractor bool
	}{
		"Owner":            {ownerRole, false},
		"Admin":            {"admin", false},
		"employed Doula":   {doulaRole, false},
		"contractor Doula": {doulaRole, true},
	} {
		t.Run(name, func(t *testing.T) {
			db := testdb.New(t)
			employment := "employee"
			if reader.isContractor {
				employment = "contractor"
			}
			practiceID, staffID := testdb.SeedStaffAtNewPractice(t, db, "staff-list-standing", []string{reader.role}, employment)
			live, liveCare := testdb.SeedEngagementInStatus(t, db, practiceID, "Live Hers", "live@example.com", "active")
			erased, erasedCare := testdb.SeedEngagementInStatus(t, db, practiceID, "Gone Hers", "gone@example.com", "active")
			other, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "Live Other", "other@example.com", "active")
			testdb.SeedGrantedAttachment(t, db, liveCare, staffID)
			testdb.SeedGrantedAttachment(t, db, erasedCare, staffID)
			fixture.EraseClient(t, db, erased)
			srv, session := newServer(t, db, "staff-list-standing")
			defer srv.Close()

			wantAll, wantLive := []string{live, erased, other}, []string{live, other}
			if reader.isContractor {
				wantAll, wantLive = []string{live, erased}, []string{live}
			}

			page := readClients(t, srv.URL, session, practiceID, "")
			wantExactly(t, "the list itself", page.Items, wantAll...)
			for _, item := range page.Items {
				want := clientstanding.Live
				if item.ClientID == erased {
					want = clientstanding.Erased
					if item.Name != erasedName || item.Email != "" || len(item.OpenEngagements) != 1 {
						t.Errorf("erased row = %q, %q, %d open Engagements; want the redacted name, no email and its open care", item.Name, item.Email, len(item.OpenEngagements))
					}
				}
				if item.Standing != want {
					t.Errorf("%s standing = %q, want %q", item.Name, item.Standing, want)
				}
			}

			page = readClients(t, srv.URL, session, practiceID, "?live=true")
			wantExactly(t, "live", page.Items, wantLive...)
			wantClientCount(t, page, len(wantLive))

			page = listByNameResponse(t, srv.URL, session, practiceID, client.ListRequest{Live: true, Name: erasedName})
			wantExactly(t, "live, by a name only the erased Client has", page.Items)
			wantClientCount(t, page, 0)
			wantExactly(t, "by that name", listByName(t, srv.URL, session, practiceID, client.ListRequest{Name: erasedName}), erased)
		})
	}
}

// TestListHandler_LivePagesStayFull: erased Clients among the live ones cost
// a page none of its rows, and the cursor reads on to the rest once each.
func TestListHandler_LivePagesStayFull(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-list-live-pages", []string{ownerRole}, "employee")
	const live = 35
	for i := range live {
		testdb.SeedEngagementInStatus(t, db, practiceID, fmt.Sprintf("Live %02d", i), "", "active")
		if i%3 == 0 {
			gone, _ := testdb.SeedEngagementInStatus(t, db, practiceID, fmt.Sprintf("Gone %02d", i), "", "active")
			fixture.EraseClient(t, db, gone)
		}
	}
	srv, session := newServer(t, db, "staff-list-live-pages")
	defer srv.Close()

	first := readClients(t, srv.URL, session, practiceID, "?live=true")
	if len(first.Items) != 30 || !first.HasMore {
		t.Fatalf("first page = %d Clients, hasMore %v; want 30 and more", len(first.Items), first.HasMore)
	}
	wantClientCount(t, first, live)
	second := listByNameResponse(t, srv.URL, session, practiceID, client.ListRequest{Live: true, Cursor: *first.NextCursor})
	seen := map[string]bool{}
	for _, item := range append(first.Items, second.Items...) {
		if item.Standing != clientstanding.Live || seen[item.ClientID] {
			t.Errorf("%s: standing %q, already read %v; want each live Client once", item.Name, item.Standing, seen[item.ClientID])
		}
		seen[item.ClientID] = true
	}
	if len(seen) != live || second.HasMore {
		t.Errorf("read %d Clients, hasMore %v; want all %d", len(seen), second.HasMore, live)
	}
}

// TestExportHandler_LiveIsInTheAuditRow: the export takes the list's own body,
// so the narrowing applies to it and its Activity row says it was asked for.
func TestExportHandler_LiveIsInTheAuditRow(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.attachedClient("Still Here", "still@example.com")
	fixture.EraseClient(t, e.DB, e.attachedClient("Was Here", "was@example.com"))

	resp := e.exportRequest(client.ListRequest{Live: true})
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || resp.Header.Get("Client-Count") != "1" {
		t.Errorf("export = %d with %s Clients, want 200 with 1", resp.StatusCode, resp.Header.Get("Client-Count"))
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'clients_exported' AND diff->>'live' = 'true'`); n != 1 {
		t.Errorf("activity rows that name the narrowing = %d, want 1", n)
	}
}
