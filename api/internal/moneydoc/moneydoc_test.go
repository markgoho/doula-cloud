package moneydoc_test

import (
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/moneydoc"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/pdftext"
)

func TestDay_PrintsACalendarDayAndLeavesAnythingElseAlone(t *testing.T) {
	for in, want := range map[string]string{"2027-03-02": "Mar 2, 2027", "soon": "soon"} {
		if got := moneydoc.Day(in); got != want {
			t.Errorf("Day(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestAddressLines_LeaveOutWhatIsNotKnown(t *testing.T) {
	blank := ""
	if got := moneydoc.AddressLines(nil, &blank, nil, nil, nil); len(got) != 0 {
		t.Errorf("no address printed %q", got)
	}
	got := moneydoc.AddressLines(new("12 Main St"), nil, new("Rochester"), new("NY"), new("14607"))
	if want := []string{"12 Main St", "Rochester, NY, 14607"}; !slices.Equal(got, want) {
		t.Errorf("address = %q, want %q", got, want)
	}
}

func TestOrNotProvided_NamesAMissingFact(t *testing.T) {
	if got := moneydoc.OrNotProvided(new("")); got != moneydoc.NotProvided {
		t.Errorf("an empty fact printed %q", got)
	}
	if got := moneydoc.OrNotProvided(new("585-555-0100")); got != "585-555-0100" {
		t.Errorf("a fact printed %q", got)
	}
}

func TestPaymentLine_NamesTheMethodOrARefund(t *testing.T) {
	card := paymentstanding.Card
	for want, line := range map[string]paymentstanding.Line{
		"Mar 2, 2027 | Card | $1,500.00": {PaidOn: "2027-03-02", Method: &card, AmountCents: 150000},
		"Mar 9, 2027 | Refund | -$12.34": {PaidOn: "2027-03-09", AmountCents: -1234},
	} {
		if got := moneydoc.PaymentLine(line); got != want {
			t.Errorf("line = %q, want %q", got, want)
		}
	}
}

func TestRender_DrawsEachStyleInOrderAndNeverEndsAPageOnAHeading(t *testing.T) {
	for filler := range 60 {
		lines := []moneydoc.Line{{Text: "Title", Style: moneydoc.Title}}
		for range filler {
			lines = append(lines, moneydoc.Line{Text: "filler"})
		}
		lines = append(lines, moneydoc.Line{Text: "Refunds", Style: moneydoc.Heading},
			moneydoc.Line{Text: "last refund", KeepNext: true}, moneydoc.Line{Style: moneydoc.Gap}, moneydoc.Line{Text: "total"})
		body, err := moneydoc.Render(lines)
		if err != nil {
			t.Fatal(err)
		}
		if got := pdftext.Text(body); !strings.HasPrefix(got, "Title") || !strings.HasSuffix(got, "Refunds\nlast refund\ntotal") {
			t.Fatalf("text = %q", got)
		}
		for page := range strings.SplitSeq(string(body), "endstream") {
			text := pdftext.Text([]byte(page + "endstream"))
			if strings.HasSuffix(text, "Refunds") || text == "total" {
				t.Errorf("%d filler lines: a page holds %q", filler, text)
			}
		}
	}
}

func TestServe_NamesTheFile(t *testing.T) {
	w := httptest.NewRecorder()
	moneydoc.Serve(w, "payment-receipt-INV-0004.pdf", []byte("%PDF"))
	if w.Header().Get("Content-Type") != "application/pdf" ||
		w.Header().Get("Content-Disposition") != `inline; filename="payment-receipt-INV-0004.pdf"` || w.Body.String() != "%PDF" {
		t.Fatalf("headers %v body %q", w.Header(), w.Body)
	}
}
