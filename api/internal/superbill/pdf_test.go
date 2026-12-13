package superbill_test

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"golang.org/x/text/unicode/norm"

	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

func frozen(lines ...superbill.FrozenLine) superbill.Frozen {
	return superbill.Frozen{
		Reference: "SB-0007", IssuedAt: time.Date(2027, 3, 20, 3, 0, 0, 0, time.UTC), Zone: time.UTC,
		AmountPaidCents: 123456, Client: superbill.Client{GivenName: "Nguyễn Thị", FamilyName: new("Hoàng")}, Lines: lines,
	}
}

func TestRenderPDF_ReadsWhatIsMissingAsNotProvidedAndNeverPromisesPayment(t *testing.T) {
	f := frozen(
		superbill.FrozenLine{ServiceDate: "2027-03-01", ServiceType: superbill.LaborAndBirth, ProcedureCode: "T1033", Modifier: new("U1"), Units: 1,
			PlaceOfService: "25", DiagnosisCode: "Z32.2", ChargeCents: 1_234_500, StaffName: new("سارة"), StaffCertification: new("")},
		superbill.FrozenLine{ServiceDate: "2027-03-02", ServiceType: superbill.Postpartum, ProcedureCode: "99600", Units: 2,
			PlaceOfService: "99", DiagnosisCode: "Z39.2", ChargeCents: 100},
	)

	body, err := superbill.RenderPDF(f)
	if err != nil {
		t.Fatal(err)
	}

	got := norm.NFC.String(pdftext.Text(body))
	for _, want := range []string{
		"Nguyễn Thị Hoàng",
		"Phone: not provided",
		"Date of birth: not provided",
		"Mar 1, 2027 | Labor and birth support | T1033-U1 | 1 unit | $12,345.00",
		"Place of service: 25 Birthing center | Diagnosis: Z32.2",
		"NPI: not provided | Taxonomy: 374J00000X",
		"Mar 2, 2027 | Postpartum visit | 99600 | 2 units | $1.00",
		"Place of service: 99 | Diagnosis: Z39.2",
		"Amount paid: $1,234.56",
	} {
		if !strings.Contains(got, norm.NFC.String(want)) {
			t.Errorf("PDF text lacks %q:\n%s", want, got)
		}
	}
}

func TestRenderPDF_ALongSuperbillRunsOntoFurtherPages(t *testing.T) {
	lines := make([]superbill.FrozenLine, 60)
	for i := range lines {
		lines[i] = superbill.FrozenLine{ServiceDate: fmt.Sprintf("2027-03-%02d", i%28+1), ServiceType: superbill.Prenatal, ProcedureCode: "T1032",
			Units: 1, PlaceOfService: "12", DiagnosisCode: "Z32.2", ChargeCents: int64(i + 1), StaffName: new("Doula")}
	}

	body, err := superbill.RenderPDF(frozen(lines...))
	if err != nil {
		t.Fatal(err)
	}

	text := pdftext.Text(body)
	if !strings.Contains(text, "| 1 unit | $0.60") || !strings.Contains(text, "Total charges: $18.30") {
		t.Fatalf("a 60-line Superbill lost its tail:\n%s", text)
	}
}

func TestPlaceOfServiceLabel_NamesTheFiveCMSCodes(t *testing.T) {
	want := map[string]string{
		"12": "12 Home", "21": "21 Inpatient hospital", "25": "25 Birthing center", "11": "11 Office",
		"10": "10 Telehealth provided in patient's home",
	}
	for code, label := range want {
		if got := superbill.PlaceOfServiceLabel(code); got != label {
			t.Errorf("label for %s = %q, want %q", code, got, label)
		}
	}
}

func TestLoadFrozen_AnUnknownSuperbillIsNotIssued(t *testing.T) {
	e := newEnv(t)
	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))

	if _, err := superbill.LoadFrozen(t.Context(), tx, "00000000-0000-4000-8000-000000000000"); !errors.Is(err, superbill.ErrNotIssued) {
		t.Fatalf("err = %v, want ErrNotIssued", err)
	}
}

func TestMissingSuperbillIsNotFoundOnCheckAndIssue(t *testing.T) {
	e := newEnv(t)
	missing := "00000000-0000-4000-8000-000000000000"

	reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/"+missing+"/check", http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, e.issueURL(missing), http.StatusNotFound, e.SignedIn, reqtest.Header("Idempotency-Key", issueKey))
	reqtest.ExpectStatus(t, http.MethodGet, e.pdfURL(missing), http.StatusNotFound, e.SignedIn)
}
