package client_test

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/csvexport/exporttest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

func mountClientAndPayments(g *staffauth.GatedRouter, ir *idempotency.Router, db *sql.DB) {
	client.Mount(g, ir)
	payments.Mount(g, ir, stripemode.Same[payments.Client](payments.NewFakeClient()), tasknudge.NoOpEnqueuer{}, db, stripemode.Same("pk_test"))
}

// owedInvoice is one Invoice on a Contract: dueDays is counted from now, and
// a negative one is late by that many days.
type owedInvoice struct {
	status  string
	cents   int64
	dueDays int
}

type owedContract struct {
	status   string
	invoices []owedInvoice
}

// owedOnVoided is one Client whose Contracts, oldest first, are contracts, and
// what every screen should say of that Client.
type owedOnVoided struct {
	contracts      []owedContract
	cents          int64
	count          int
	lateDays       int
	attention      client.Attention
	contractStatus string
	lineStatus     string
	lineCents      int64
}

// TestAnInvoiceOnAVoidedContractIsOwedOnEveryScreen is #4323: voiding a
// Contract does not touch its Invoices (#212), so an open one is owed whatever
// became of its Contract and whether or not another replaced it.
func TestAnInvoiceOnAVoidedContractIsOwedOnEveryScreen(t *testing.T) {
	const open, paid = "open", "paid"
	voidedLate := owedContract{contractVoided, []owedInvoice{{open, 60000, -12}}}
	cases := map[string]owedOnVoided{
		"No Newer Contract": {
			contracts: []owedContract{voidedLate},
			cents:     60000, count: 1, lateDays: 12, attention: client.AttentionOverdue,
			contractStatus: contractVoided, lineStatus: open, lineCents: 60000,
		},
		"Newer Sent": {
			contracts: []owedContract{voidedLate, {contractSent, nil}},
			cents:     60000, count: 1, lateDays: 12, attention: client.AttentionOverdue,
			contractStatus: contractSent, lineStatus: open, lineCents: 60000,
		},
		"Newer Signed": {
			contracts: []owedContract{voidedLate, {contractSigned, []owedInvoice{{open, 20000, 30}, {paid, 99900, -20}}}},
			cents:     80000, count: 2, lateDays: 12, attention: client.AttentionOverdue,
			contractStatus: contractSigned, lineStatus: open, lineCents: 60000,
		},
		"Two Voided": {
			contracts: []owedContract{voidedLate, {contractVoided, []owedInvoice{{open, 5000, -3}}}, {contractSigned, nil}},
			cents:     65000, count: 2, lateDays: 12, attention: client.AttentionOverdue,
			contractStatus: contractSigned, lineStatus: open, lineCents: 60000,
		},
		"Newer Is Later": {
			contracts: []owedContract{{contractVoided, []owedInvoice{{open, 60000, 90}}}, {contractSigned, []owedInvoice{{open, 20000, -4}}}},
			cents:     80000, count: 2, lateDays: 4, attention: client.AttentionOverdue,
			contractStatus: contractSigned, lineStatus: open, lineCents: 20000,
		},
		"Not Yet Due": {
			contracts: []owedContract{{contractVoided, []owedInvoice{{open, 60000, 30}}}, {contractSigned, nil}},
			cents:     60000, count: 1,
			contractStatus: contractSigned, lineStatus: open, lineCents: 60000,
		},
		"Nothing Open": {
			contracts:      []owedContract{{contractVoided, []owedInvoice{{"void", 60000, -12}, {"uncollectible", 5000, -12}, {paid, 7000, -12}}}},
			contractStatus: contractVoided, lineStatus: paid, lineCents: 7000,
		},
		"Settled Before Newer": {
			contracts:      []owedContract{{contractVoided, []owedInvoice{{"void", 60000, -12}, {paid, 7000, -12}}}, {contractSigned, nil}},
			contractStatus: contractSigned,
		},
	}

	db := testdb.New(t)
	const ownerUID = "owner-owed-on-voided"
	practiceID, ownerID := testdb.SeedStaffAtNewPractice(t, db, ownerUID, []string{ownerRole}, "employee")
	ids := map[string]string{}
	engagements := map[string]string{}
	var owing []string
	var bookCents, bookLateCents int64
	var bookCount int
	for name, c := range cases {
		clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, name, "", "active")
		testdb.SeedGrantedAttachment(t, db, engagementID, ownerID)
		ids[name], engagements[name] = clientID, engagementID
		age := len(c.contracts)
		for _, contract := range c.contracts {
			contractID := seedClientContract(t, db, engagementID, contract.status)
			execAdmin(t, db, `UPDATE contracts SET created_at = now() - $2 * interval '1 day' WHERE id = $1`, contractID, age)
			for i, invoice := range contract.invoices {
				invoiceID := seedClientInvoice(t, db, practiceID, contractID, invoice.status, invoice.cents)
				execAdmin(t, db, `UPDATE invoices SET due_at = now() + $2 * interval '1 day', created_at = now() - $3 * interval '1 day' + $4 * interval '1 minute' WHERE id = $1`,
					invoiceID, invoice.dueDays, age, i)
				if invoice.status == open && invoice.dueDays < 0 {
					bookLateCents += invoice.cents
				}
			}
			age--
		}
		if c.count > 0 {
			owing = append(owing, clientID)
		}
		bookCents += c.cents
		bookCount += c.count
	}

	srv, session, url, as := serveOwed(t, db, ownerUID, practiceID)

	owes := readClients(t, srv.URL, session, practiceID, "?owes=true")
	if owes.ClientCount == nil || *owes.ClientCount != len(owing) || len(owes.Items) != len(owing) {
		t.Errorf("?owes=true: %d Clients, count %v, want %d", len(owes.Items), deref(owes.ClientCount), len(owing))
	}
	for _, id := range owing {
		if !idsOf(owes.Items)[id] {
			t.Errorf("?owes=true leaves out %s", nameIn(ids, id))
		}
	}
	mine := readClients(t, srv.URL, session, practiceID, "?owes=true&mine=true")
	if mine.ClientCount == nil || *mine.ClientCount != len(owing) {
		t.Errorf("?owes=true&mine=true count = %v, want %d", deref(mine.ClientCount), len(owing))
	}
	late := map[string]bool{}
	for _, item := range readClients(t, srv.URL, session, practiceID, "").Items {
		late[item.ClientID] = item.Attention == client.AttentionOverdue
	}
	for name, c := range cases {
		if got, want := late[ids[name]], c.lateDays > 0; got != want {
			t.Errorf("%s: the card says overdue = %v, want %v", name, got, want)
		}
	}

	book := reqtest.Expect[payments.PracticeInvoicesResponse](t, http.MethodGet, url("/invoices?unpaid=true"), http.StatusOK, as)
	if book.OutstandingCents != bookCents || book.OutstandingCount != bookCount || book.OverdueCents != bookLateCents {
		t.Errorf("Invoices list = %d over %d, %d late, want %d over %d, %d late",
			book.OutstandingCents, book.OutstandingCount, book.OverdueCents, bookCents, bookCount, bookLateCents)
	}
	inBook := map[string]int64{}
	for _, invoice := range book.Items {
		inBook[invoice.ClientID] += invoice.AmountCents
	}

	rows := owedByName(t, readClients(t, srv.URL, session, practiceID, "?all=true"))
	exported := map[string][]string{}
	for _, row := range readExport(t, url("/clients/export"), as) {
		exported[row[0]] = row
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			row := rows[name]
			if deref(row.OwedCents) != c.cents || deref(row.OwedInvoiceCount) != c.count || deref(row.OldestOverdueDays) != c.lateDays {
				t.Errorf("card owes %d over %d, %d days late, want %d over %d, %d days late",
					deref(row.OwedCents), deref(row.OwedInvoiceCount), deref(row.OldestOverdueDays), c.cents, c.count, c.lateDays)
			}
			if row.Attention != c.attention {
				t.Errorf("attention = %q, want %q", row.Attention, c.attention)
			}
			if len(row.OpenEngagements) != 1 {
				t.Fatalf("lines = %+v, want one for the one Engagement", row.OpenEngagements)
			}
			line := row.OpenEngagements[0]
			if deref(line.ContractStatus) != c.contractStatus {
				t.Errorf("line Contract = %q, want the current one's %q", deref(line.ContractStatus), c.contractStatus)
			}
			if deref(line.InvoiceStatus) != c.lineStatus || deref(line.InvoiceAmountCents) != c.lineCents || deref(line.DaysOverdue) != c.lateDays {
				t.Errorf("line Invoice = %q %d, %d days late, want %q %d, %d days late",
					deref(line.InvoiceStatus), deref(line.InvoiceAmountCents), deref(line.DaysOverdue), c.lineStatus, c.lineCents, c.lateDays)
			}

			cells := exported[name]
			dollars := strconv.FormatInt(c.cents/100, 10) + ".00"
			if want := []string{dollars, strconv.Itoa(c.count), strconv.Itoa(c.lateDays)}; !slices.Equal(cells[4:7], want) {
				t.Errorf("CSV owed, count, days = %v, want %v", cells[4:7], want)
			}

			record := reqtest.Expect[client.DetailResponse](t, http.MethodGet, url("/clients/"+ids[name]), http.StatusOK, as)
			if record.Owed == nil || record.Owed.Cents != c.cents || record.Owed.OldestOverdueDays != c.lateDays {
				t.Errorf("Client record owed = %+v, want %d, %d days late", record.Owed, c.cents, c.lateDays)
			}
			if got := deref(record.Engagements[0].OwedCents); got != c.cents {
				t.Errorf("Client record's Engagement owed = %d, want %d", got, c.cents)
			}
			section := reqtest.Expect[payments.ListInvoicesResponse](t, http.MethodGet, url("/engagements/"+engagements[name]+"/contract/invoices"), http.StatusOK, as)
			if section.Owed == nil || section.Owed.OwedCents != c.cents || section.Owed.OpenCount != c.count {
				t.Errorf("Engagement's Invoices owed = %+v, want %d over %d", section.Owed, c.cents, c.count)
			}
			if inBook[ids[name]] != c.cents {
				t.Errorf("Invoices list's unpaid rows add up to %d, want %d", inBook[ids[name]], c.cents)
			}
		})
	}

	mostOwed := readClients(t, srv.URL, session, practiceID, "?all=true&order=owed").Items
	if !slices.IsSortedFunc(mostOwed, func(a, b client.ListItem) int { return int(deref(b.OwedCents) - deref(a.OwedCents)) }) {
		t.Errorf("most owed first is out of order: %v", idsInOrder(mostOwed))
	}
	mostLate := readClients(t, srv.URL, session, practiceID, "?all=true&order=overdue").Items
	if !slices.IsSortedFunc(mostLate, func(a, b client.ListItem) int { return deref(b.OldestOverdueDays) - deref(a.OldestOverdueDays) }) {
		t.Errorf("most overdue first is out of order: %v", idsInOrder(mostLate))
	}
}

// serveOwed serves the Client and payments routes to uid at practiceID: url is
// a path in that Practice and as is the session to read it with.
func serveOwed(t *testing.T, db *testdb.DB, uid, practiceID string) (srv *httptest.Server, session string, url func(path string) string, as reqtest.Option) {
	t.Helper()
	srv, session = fixture.ServeStaff(t, db, uid, mountClientAndPayments)
	t.Cleanup(srv.Close)
	return srv, session, func(path string) string { return srv.URL + "/api/practices/" + practiceID + path }, reqtest.Session(session)
}

func execAdmin(t *testing.T, db *testdb.DB, statement string, args ...any) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(), statement, args...); err != nil {
		t.Fatalf("exec %s: %v", statement, err)
	}
}

func deref[T any](p *T) T {
	if p == nil {
		var zero T
		return zero
	}
	return *p
}

func nameIn(ids map[string]string, id string) string {
	for name, each := range ids {
		if each == id {
			return name
		}
	}
	return id
}

func readExport(t *testing.T, url string, as reqtest.Option) [][]string {
	t.Helper()
	return exporttest.Read(t, func() *http.Response {
		return reqtest.Do(t, http.MethodPost, url, as, reqtest.JSON(client.ListRequest{All: true}))
	})
}
