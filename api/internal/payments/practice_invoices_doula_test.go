package payments_test

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/csvexport/exporttest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	priyaName = "Priya Raman"
	jossName  = "Joss Adeyemi"
)

// invoiceOn raises one Invoice on a new Engagement shaped by opts.
func (e *env) invoiceOn(ref, status string, cents int64, dueInDays int, opts ...fixture.EngagementOption) (engagementID, invoiceID string) {
	e.T.Helper()
	engagementID, contractID := e.contractWithStatus(invoiceStatusDraft, opts...)
	now := time.Now()
	return engagementID, seedInvoiceDue(e.T, e.DB, e.Practice.ID, contractID, ref, status, cents,
		now.Add(-60*24*time.Hour), now.Add(time.Duration(dueInDays)*24*time.Hour))
}

// endedCare is a granted Attachment that ended for reason.
func (e *env) endedCare(engagementID, staffID, reason string) {
	e.T.Helper()
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		VALUES ($1, $2, 'granted', $2, now(), $2, $3)`, engagementID, staffID, reason)
}

func requireSameIDs(t *testing.T, got []payments.PracticeInvoiceView, want ...string) {
	t.Helper()
	ids := rowIDs(got)
	slices.Sort(ids)
	slices.Sort(want)
	if !slices.Equal(ids, want) {
		t.Fatalf("rows = %v, want %v", ids, want)
	}
}

func rowOf(t *testing.T, items []payments.PracticeInvoiceView, id string) payments.PracticeInvoiceView {
	t.Helper()
	i := slices.IndexFunc(items, func(v payments.PracticeInvoiceView) bool { return v.ID == id })
	if i < 0 {
		t.Fatalf("no row %s in %v", id, rowIDs(items))
	}
	return items[i]
}

// TestPracticeInvoices_NarrowToADoulaForEveryReader proves (#3763) that each
// role that reads the book reads it narrowed the same way, rows and totals
// alike, by the GET and by the POST.
func TestPracticeInvoices_NarrowToADoulaForEveryReader(t *testing.T) {
	readers := map[string][]fixture.StaffOption{
		"Owner":          {fixture.Owner(), fixture.Doula()},
		"Admin":          {fixture.Admin(), fixture.Doula()},
		"employed Doula": {fixture.Doula()},
	}
	for name, who := range readers {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(who...))
			priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
			_, own := e.invoiceOn("in_own", invoiceStatusOpen, 100, -5, fixture.WithDoula(e.Staff))
			_, hers := e.invoiceOn("in_hers", invoiceStatusOpen, 1000, 5, fixture.WithDoula(priya))
			_, both := e.invoiceOn("in_both", invoiceStatusOpen, 10000, -5, fixture.WithDoula(e.Staff), fixture.WithDoula(priya))
			_, nobody := e.invoiceOn("in_nobody", invoiceStatusOpen, 100000, -5)
			accruedCare, accrued := e.invoiceOn("in_accrued", invoiceStatusOpen, 1000000, -5)
			testdb.SeedAttachment(t, e.DB, accruedCare, priya.ID, "accrued", false)
			testdb.SeedAttachment(t, e.DB, accruedCare, e.Staff.ID, "granted", true)

			for _, c := range []struct {
				query         string
				body          payments.PracticeInvoicesListRequest
				want          []string
				owed, overdue int64
			}{
				{"", payments.PracticeInvoicesListRequest{}, []string{own, hers, both, nobody, accrued}, 1111100, 1110100},
				{"mine=false", payments.PracticeInvoicesListRequest{}, []string{own, hers, both, nobody, accrued}, 1111100, 1110100},
				{"mine=true", payments.PracticeInvoicesListRequest{Mine: true}, []string{own, both}, 10100, 10100},
				{"doula=" + priya.ID, payments.PracticeInvoicesListRequest{Doula: priya.ID}, []string{hers, both}, 11000, 10000},
				{"doula=" + strings.ToUpper(priya.ID), payments.PracticeInvoicesListRequest{Doula: strings.ToUpper(priya.ID)}, []string{hers, both}, 11000, 10000},
				{"doula=" + priya.ID + "," + e.Staff.ID, payments.PracticeInvoicesListRequest{Doula: priya.ID + "," + e.Staff.ID}, []string{own, hers, both}, 11100, 10100},
				{"mine=true&doula=" + priya.ID, payments.PracticeInvoicesListRequest{Mine: true, Doula: priya.ID}, []string{both}, 10000, 10000},
				{"doula=" + unknownID, payments.PracticeInvoicesListRequest{Doula: unknownID}, nil, 0, 0},
			} {
				for verb, out := range map[string]payments.PracticeInvoicesResponse{"GET": e.practiceInvoices(c.query), "POST": e.searchInvoices(c.body)} {
					t.Run(verb+" "+c.query, func(t *testing.T) {
						requireSameIDs(t, out.Items, slices.Clone(c.want)...)
						if out.OutstandingCents != c.owed || out.OverdueCents != c.overdue || out.InvoiceCount != len(c.want) {
							t.Fatalf("owed, overdue, count = (%d, %d, %d), want (%d, %d, %d)",
								out.OutstandingCents, out.OverdueCents, out.InvoiceCount, c.owed, c.overdue, len(c.want))
						}
					})
				}
			}
		})
	}
}

// TestPracticeInvoices_AContractorIsRefusedWhicheverDoulaIsNamed proves the
// narrowing is no way in: a contractor Doula is refused the book narrowed to
// their own care as they are refused the whole of it.
func TestPracticeInvoices_AContractorIsRefusedWhicheverDoulaIsNamed(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula(), fixture.Contractor()))
	e.invoiceOn("in_theirs", invoiceStatusOpen, 100, 5, fixture.WithDoula(e.Staff))

	for _, query := range []string{"", "mine=true", "doula=" + e.Staff.ID} {
		e.expect(http.MethodGet, practiceInvoicesPath(query), http.StatusForbidden)
	}
	for _, body := range []payments.PracticeInvoicesListRequest{{}, {Mine: true}, {Doula: e.Staff.ID}} {
		e.expect(http.MethodPost, "/invoices/list", http.StatusForbidden, reqtest.JSON(body))
	}
}

// TestPracticeInvoices_ADoulaElsewhereMatchesNothing proves an id from
// another Practice answers as an id nobody holds: no rows, no money.
func TestPracticeInvoices_ADoulaElsewhereMatchesNothing(t *testing.T) {
	e := newEnv(t)
	e.invoiceOn("in_here", invoiceStatusOpen, 100, -5, fixture.WithDoula(e.Colleague(fixture.Doula())))
	elsewhere := fixture.Practice(t, e.DB)
	stranger := fixture.Staff(t, e.DB, elsewhere, fixture.Doula())
	care := fixture.Engagement(t, e.DB, elsewhere, fixture.WithDoula(stranger))
	seedInvoice(t, e.DB, elsewhere.ID, seedContractWithStatus(t, e.DB, care.ID, invoiceStatusDraft), "in_there", invoiceStatusOpen, 100, time.Now())

	got := reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL(practiceInvoicesPath("doula="+stranger.ID)), http.StatusOK, e.SignedIn)
	want := reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL(practiceInvoicesPath("doula="+unknownID)), http.StatusOK, e.SignedIn)
	if string(got) != string(want) {
		t.Fatalf("a Doula elsewhere = %s, want what an unknown id answers: %s", got, want)
	}
	if out := e.practiceInvoices("doula=" + stranger.ID); len(out.Items) != 0 || out.OutstandingCents != 0 || out.InvoiceCount != 0 {
		t.Fatalf("a Doula elsewhere = %+v, want nothing", out)
	}
}

func TestPracticeInvoices_RefusesADoulaThatIsNotAnID(t *testing.T) {
	e := newEnv(t)
	e.expect(http.MethodGet, practiceInvoicesPath("doula="+notAUUID), http.StatusBadRequest)
	e.expect(http.MethodPost, "/invoices/list", http.StatusBadRequest, reqtest.JSON(payments.PracticeInvoicesListRequest{Doula: notAUUID}))
	e.expect(http.MethodPost, "/invoices/export", http.StatusBadRequest, reqtest.JSON(payments.PracticeInvoicesExportRequest{Doula: notAUUID}))
	if got := e.exportActivity(); len(got) != 0 {
		t.Fatalf("activity = %v, want none", got)
	}
}

// TestPracticeInvoices_NamesTheDoulasOnTheCare proves whom a row names: the
// Doulas on the care now, by family name, and nobody taken off it or only
// accrued to it.
func TestPracticeInvoices_NamesTheDoulasOnTheCare(t *testing.T) {
	e := newEnv(t)
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	joss := e.Colleague(fixture.Doula(), fixture.StaffName(jossName))
	_, two := e.invoiceOn("in_two", invoiceStatusOpen, 100, 5, fixture.WithDoula(priya), fixture.WithDoula(joss))
	care, none := e.invoiceOn("in_none", invoiceStatusOpen, 100, 5)
	testdb.SeedAttachment(t, e.DB, care, priya.ID, "accrued", false)
	testdb.SeedAttachment(t, e.DB, care, joss.ID, "granted", true)

	items := e.practiceInvoices().Items

	row := rowOf(t, items, two)
	if !slices.Equal(row.DoulaNames, []string{jossName, priyaName}) || !slices.Equal(row.DoulaIDs, []string{joss.ID, priya.ID}) {
		t.Fatalf("doulas = %v %v, want Joss then Priya", row.DoulaNames, row.DoulaIDs)
	}
	if row := rowOf(t, items, none); row.DoulaNames != nil || row.DoulaIDs != nil {
		t.Fatalf("doulas = %v %v, want none", row.DoulaNames, row.DoulaIDs)
	}
}

// TestPracticeInvoices_CompletedCareKeepsItsDoulas proves a late Invoice on
// care that completed still names its Doula, once however many times it was
// completed, is found under them, and counts in their Overdue. A Doula taken
// off before it completed is not one of them.
func TestPracticeInvoices_CompletedCareKeepsItsDoulas(t *testing.T) {
	e := newEnv(t)
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	joss := e.Colleague(fixture.Doula(), fixture.StaffName(jossName))
	care, late := e.invoiceOn("in_done", invoiceStatusOpen, 100, -5, fixture.Status("completed"))
	e.endedCare(care, priya.ID, "engagement_completed")
	e.endedCare(care, priya.ID, "engagement_completed")
	e.endedCare(care, joss.ID, "taken_off")

	hers := e.practiceInvoices("overdue=true", "doula="+priya.ID)
	requireSameIDs(t, hers.Items, late)
	if !slices.Equal(hers.Items[0].DoulaNames, []string{priyaName}) || hers.OverdueCents != 100 || hers.InvoiceCount != 1 {
		t.Fatalf("names %v, overdue %d of %d, want Priya once, 100 of 1", hers.Items[0].DoulaNames, hers.OverdueCents, hers.InvoiceCount)
	}
	if theirs := e.practiceInvoices("doula=" + joss.ID); len(theirs.Items) != 0 || theirs.OverdueCents != 0 {
		t.Fatalf("taken off = %+v, want nothing", theirs)
	}
}

// TestPracticeInvoices_ADepartedDoulaIsAFormerColleague proves a Doula whose
// Membership is gone is named as the Engagement record names them.
func TestPracticeInvoices_ADepartedDoulaIsAFormerColleague(t *testing.T) {
	e := newEnv(t)
	gone := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	care, invoice := e.invoiceOn("in_gone", invoiceStatusPaid, 100, 5, fixture.Status("completed"))
	e.endedCare(care, gone.ID, "engagement_completed")
	e.Exec(`DELETE FROM practice_memberships WHERE staff_id = $1`, gone.ID)

	row := rowOf(t, e.practiceInvoices().Items, invoice)
	if !slices.Equal(row.DoulaNames, []string{activity.DepartedStaffName}) || !slices.Equal(row.DoulaIDs, []string{gone.ID}) {
		t.Fatalf("doulas = %v %v, want a former colleague", row.DoulaNames, row.DoulaIDs)
	}
}

// TestPracticeInvoices_PagesUnderADoula proves the cursor walks one Doula's
// Invoices each once, past another's raised between them, with the same
// totals on every page.
func TestPracticeInvoices_PagesUnderADoula(t *testing.T) {
	e := newEnv(t)
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	joss := e.Colleague(fixture.Doula(), fixture.StaffName(jossName))
	_, hers := e.contractWithStatus(invoiceStatusDraft, fixture.WithDoula(priya))
	_, theirs := e.contractWithStatus(invoiceStatusDraft, fixture.WithDoula(joss))
	const count = 32
	for i := range count {
		at := time.Now().Add(-time.Duration(i+1) * time.Hour)
		seedInvoice(t, e.DB, e.Practice.ID, hers, "in_h_"+strconv.Itoa(i), invoiceStatusOpen, 100, at)
		seedInvoice(t, e.DB, e.Practice.ID, theirs, "in_t_"+strconv.Itoa(i), invoiceStatusOpen, 100, at.Add(time.Minute))
	}

	seen := map[string]bool{}
	query := "doula=" + priya.ID
	page := e.practiceInvoices(query)
	for {
		if page.OutstandingCents != count*100 || page.InvoiceCount != count {
			t.Fatalf("totals = (%d, %d), want Priya's alone", page.OutstandingCents, page.InvoiceCount)
		}
		for _, row := range page.Items {
			if seen[row.ID] || !strings.HasPrefix(row.Reference, "in_h_") {
				t.Fatalf("row %s: want each of Priya's once", row.Reference)
			}
			seen[row.ID] = true
		}
		if !page.HasMore {
			break
		}
		page = e.invoicesAfter(*page.NextCursor, query)
	}
	if len(seen) != count {
		t.Fatalf("rows = %d, want %d", len(seen), count)
	}
}

// TestPracticeInvoices_RefundsFollowTheDoula proves paid and refunded money
// narrow together, so what is left of one never counts another's Refund.
func TestPracticeInvoices_RefundsFollowTheDoula(t *testing.T) {
	e := newEnv(t)
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	joss := e.Colleague(fixture.Doula(), fixture.StaffName(jossName))
	for _, c := range []struct {
		doula  fixture.StaffRecord
		refund int64
	}{{priya, 5000}, {joss, 700}} {
		_, invoiceID := e.byHandInvoiceFor(fixture.WithDoula(c.doula))
		e.refund(invoiceID, e.record(invoiceID), checkRefund(c.refund))
	}

	whole, hers := e.practiceInvoices(), e.practiceInvoices("doula="+priya.ID)
	if whole.RefundedCents != 5700 || hers.RefundedCents != 5000 {
		t.Fatalf("refunded = %d and %d, want 5700 and 5000", whole.RefundedCents, hers.RefundedCents)
	}
	if hers.PaidCents*2 != whole.PaidCents || hers.PaidCents == 0 {
		t.Fatalf("paid = %d of %d, want half", hers.PaidCents, whole.PaidCents)
	}
}

// TestPracticeInvoices_ASearchNarrowsWithinADoula proves the two are ANDed.
func TestPracticeInvoices_ASearchNarrowsWithinADoula(t *testing.T) {
	e := newEnv(t)
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	quinn := fixture.NewClient(fixture.ClientName("Quinn Harper"))
	_, want := e.invoiceOn("in_q", invoiceStatusOpen, 100, 5, fixture.WithDoula(priya), quinn)
	e.invoiceOn("in_q_other", invoiceStatusOpen, 100, 5, quinn)
	e.invoiceOn("in_ada", invoiceStatusOpen, 100, 5, fixture.WithDoula(priya))

	requireSameIDs(t, e.searchInvoices(payments.PracticeInvoicesListRequest{Search: harper, Doula: priya.ID}).Items, want)
}

// TestExportPracticeInvoices_HoldsAndRecordsTheDoula proves the file is what
// the narrowed screen showed, and its Activity row says whose it was.
func TestExportPracticeInvoices_HoldsAndRecordsTheDoula(t *testing.T) {
	now := time.Now().Truncate(time.Second)
	e := newEnv(t, atInstant(now), signedInAs(fixture.Owner(), fixture.Doula()))
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	e.invoiceOn("in_both", invoiceStatusOpen, 100, 5, fixture.WithDoula(e.Staff), fixture.WithDoula(priya))
	e.invoiceOn("in_hers", invoiceStatusOpen, 100, 5, fixture.WithDoula(priya))

	rows := e.exportRows(payments.PracticeInvoicesExportRequest{Mine: true, Doula: strings.ToUpper(priya.ID)})
	if len(rows) != 2 || rows[1][1] != "in_both" {
		t.Fatalf("rows = %v, want in_both alone", rows)
	}
	want := map[string]any{"view": viewWhole, "mine": true, "doulaId": priya.ID, "rows": 1.0, "searched": false}
	exporttest.RequireRecorded(t, e.DB, e.Practice.ID, e.Staff.ID, "invoices_exported", now, want, priyaName)
}
