package client_test

import (
	"net/http"
	"slices"
	"strconv"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// TestLateMoneyIsLateOnEveryScreenWhateverComesFirst is #4523: a Client with a
// gap in cover still carries what is owed and how late it is, and the Clients
// list, its Owes filter and count, the CSV, the Client record and the
// Overview's overdue block say the same of that Client.
func TestLateMoneyIsLateOnEveryScreenWhateverComesFirst(t *testing.T) {
	const open = "open"
	db := testdb.New(t)
	const ownerUID = "owner-late-whatever-first"
	practiceID, ownerID := testdb.SeedStaffAtNewPractice(t, db, ownerUID, []string{ownerRole}, "employee")
	clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Late", "", "active")
	testdb.SeedGrantedAttachment(t, db, engagementID, ownerID)
	execAdmin(t, db, `INSERT INTO engagement_coverage_gaps (engagement_id, staff_id, starts_at, ends_at, created_by)
		VALUES ($1, $2, now() + interval '1 day', now() + interval '2 days', $2)`, engagementID, ownerID)

	invoice := func(contractID string, cents int64, dueDays int) string {
		id := seedClientInvoice(t, db, practiceID, contractID, open, cents)
		execAdmin(t, db, `UPDATE invoices SET due_at = now() + $2 * interval '1 day' WHERE id = $1`, id, dueDays)
		return id
	}
	voided := seedClientContract(t, db, engagementID, contractVoided)
	signed := seedClientContract(t, db, engagementID, contractSigned)
	oldest := invoice(voided, 75000, -34)
	later := invoice(signed, 50000, -12)
	onItsWay := invoice(signed, 9900, -50)
	execAdmin(t, db, `UPDATE invoices SET payment_processing_since = now() WHERE id = $1`, onItsWay)
	const lateCents, lateDays = 125000, 34

	srv, session := fixture.ServeStaff(t, db, ownerUID, mountClientAndPayments)
	defer srv.Close()
	url := func(path string) string { return srv.URL + "/api/practices/" + practiceID + path }
	as := reqtest.Session(session)

	check := func(wantCents int64, wantCount int) {
		t.Helper()
		owes := readClients(t, srv.URL, session, practiceID, "?owes=true")
		if owes.ClientCount == nil || *owes.ClientCount != 1 || len(owes.Items) != 1 {
			t.Fatalf("?owes=true lists %d Clients, count %v, want the one late Client", len(owes.Items), deref(owes.ClientCount))
		}
		card := owes.Items[0]
		if card.Attention != client.AttentionGap {
			t.Errorf("attention = %q, want the gap to come first", card.Attention)
		}
		if deref(card.OwedCents) != wantCents || deref(card.OwedInvoiceCount) != wantCount || deref(card.OldestOverdueDays) != lateDays {
			t.Errorf("card = %d over %d, %d days late, want %d over %d, %d days late",
				deref(card.OwedCents), deref(card.OwedInvoiceCount), deref(card.OldestOverdueDays), wantCents, wantCount, lateDays)
		}
		record := reqtest.Expect[client.DetailResponse](t, http.MethodGet, url("/clients/"+clientID), http.StatusOK, as)
		if record.Owed == nil || record.Owed.Cents != wantCents || record.Owed.OldestOverdueDays != lateDays {
			t.Errorf("Client record owed = %+v, want %d, %d days late", record.Owed, wantCents, lateDays)
		}
		rows := readExport(t, url("/clients/export"), as)
		money := []string{strconv.FormatInt(wantCents/100, 10) + ".00", strconv.Itoa(wantCount), strconv.Itoa(lateDays)}
		if len(rows) != 2 || !slices.Equal(rows[1][4:7], money) {
			t.Errorf("CSV = %v, want one Client owing %v", rows, money)
		}

		overview := reqtest.Expect[payments.PracticeInvoicesResponse](t, http.MethodGet, url("/invoices?overdue=true"), http.StatusOK, as)
		var cents int64
		var days int
		var ids []string
		for _, row := range overview.Items {
			cents += row.AmountCents
			days = max(days, row.DaysOverdue)
			ids = append(ids, row.ID)
		}
		if cents != lateCents || days != lateDays || !slices.Equal(ids, []string{oldest, later}) {
			t.Errorf("Overview's overdue Invoices = %v, %d, oldest %d days, want %v, %d, %d days", ids, cents, days, []string{oldest, later}, lateCents, lateDays)
		}
	}

	check(lateCents, 2)

	// DESIGN.md, "Money is said once": the amount is everything owed, so a bill
	// not yet due is in the card and the record alike, and not in the Overview.
	invoice(signed, 20000, 30)
	check(lateCents+20000, 3)
}
