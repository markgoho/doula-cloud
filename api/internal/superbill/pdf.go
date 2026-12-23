package superbill

import (
	"bytes"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/pdffont"
	"doula-cloud/api/internal/personname"
)

// Taxonomy is the provider taxonomy code printed beside every doula: a
// product constant, not a field a Practice enters.
const Taxonomy = "374J00000X"

const (
	pdfTitle       = "Superbill"
	pdfContentType = "application/pdf"
	calendarDay    = "Jan 2, 2006"
	notProvided    = "not provided"
	blankLine      = "______________________________"
)

var placeOfServiceNames = map[string]string{
	"12": "Home",
	"21": "Inpatient hospital",
	"25": "Birthing center",
	"11": "Office",
	"10": "Telehealth provided in patient's home",
}

var serviceTypeNames = map[ServiceType]string{
	Prenatal:      "Prenatal visit",
	LaborAndBirth: "Labor and birth support",
	Postpartum:    "Postpartum visit",
}

// PlaceOfServiceLabel is a place-of-service code with its CMS name, as the
// PDF prints it.
func PlaceOfServiceLabel(code string) string {
	if name, ok := placeOfServiceNames[code]; ok {
		return code + " " + name
	}
	return code
}

// Filename is the download's name.
func (f Frozen) Filename() string { return "superbill-" + f.Reference + ".pdf" }

func orNotProvided(s *string) string {
	if s == nil || *s == "" {
		return notProvided
	}
	return *s
}

func day(s string) string {
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
		// coverage:ignore reason: a frozen date is a date column's own text, so it always parses
		return s
	}
	return t.Format(calendarDay)
}

func addressLine(parts ...*string) string {
	var kept []string
	for _, p := range parts {
		if p != nil && *p != "" {
			kept = append(kept, *p)
		}
	}
	return strings.Join(kept, ", ")
}

func addressLines(line1, line2, locality, region, postal *string) []string {
	var out []string
	if s := addressLine(line1, line2); s != "" {
		out = append(out, s)
	}
	if s := addressLine(locality, region, postal); s != "" {
		out = append(out, s)
	}
	return out
}

// Text is the document, one string per printed line, in the order the PDF
// prints them. RenderPDF draws each as its own paragraph, so a test reads
// what a payer reads.
func (f Frozen) Text() []string {
	p := f.Provider
	out := []string{pdfTitle, "Reference: " + f.Reference, "Issued: " + day(f.IssuedOn), "", "Provider"}
	out = append(out, orNotProvided(p.BillingName))
	out = append(out, addressLines(p.AddressLine1, p.AddressLine2, p.AddressLocality, p.AddressRegion, p.AddressPostalCode)...)
	out = append(out, "Phone: "+orNotProvided(p.Phone), "EIN: "+orNotProvided(p.EIN), "Billing NPI: "+orNotProvided(p.NPI))
	out = append(out, "", "Patient", personname.Legal(f.Client.GivenName, derefString(f.Client.FamilyName)))
	if f.Client.DateOfBirth != nil {
		out = append(out, "Date of birth: "+day(*f.Client.DateOfBirth))
	} else {
		out = append(out, "Date of birth: "+notProvided)
	}
	out = append(out, addressLines(f.Client.AddressLine1, f.Client.AddressLine2, f.Client.AddressLocality, f.Client.AddressRegion, f.Client.AddressPostalCode)...)
	out = append(out, "", "Insurer: "+blankLine, "Member ID: "+blankLine, "Group number: "+blankLine, "", "Services")
	for _, l := range f.Lines {
		out = append(out, l.text()...)
	}
	out = append(out, "", "Total charges: "+money.Dollars(f.TotalCents()), "")
	if len(f.Payments) > 0 {
		out = append(out, "Payments")
		for _, p := range f.Payments {
			out = append(out, p.text())
		}
		out = append(out, "")
	}
	out = append(out,
		totalPaidLabel+money.Dollars(f.AmountPaidCents), "",
		"This Superbill itemizes care that has been paid for. The payer decides whether to reimburse the patient.")
	return out
}

func derefString(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func (p FrozenPayment) text() string {
	what := "Refund"
	if p.Method != nil {
		what = paymentMethodNames[*p.Method]
	}
	return day(p.PaidOn) + " | " + what + " | " + money.Dollars(p.AmountCents)
}

func (l FrozenLine) text() []string {
	code := l.ProcedureCode
	if l.Modifier != nil && *l.Modifier != "" {
		code += "-" + *l.Modifier
	}
	units := "units"
	if l.Units == 1 {
		units = "unit"
	}
	out := []string{
		fmt.Sprintf("%s | %s | %s | %d %s | %s", day(l.ServiceDate), serviceTypeNames[l.ServiceType], code, l.Units, units, money.Dollars(l.ChargeCents)),
		"Place of service: " + PlaceOfServiceLabel(l.PlaceOfService) + " | Diagnosis: " + l.DiagnosisCode,
	}
	if l.StaffName != nil {
		out = append(out, "Provider: "+*l.StaffName+" | NPI: "+orNotProvided(l.StaffNPI)+" | Taxonomy: "+Taxonomy)
		if l.StaffCertification != nil && *l.StaffCertification != "" {
			out = append(out, "Certification: "+*l.StaffCertification)
		}
	}
	return out
}

const (
	headingHeight = 8
	lineHeight    = 6
	gapHeight     = 3

	totalPaidLabel = "Total paid for the whole course of care: "
)

// keepWithNext starts a new page when height does not fit on this one, so a
// heading is never the last thing on a page, nor the total paid the first.
func keepWithNext(pdf *pdffont.Doc, height float64) {
	_, page := pdf.GetPageSize()
	_, bottom := pdf.GetAutoPageBreak()
	if pdf.GetY()+height > page-bottom {
		pdf.AddPage()
	}
}

// RenderPDF draws the frozen Superbill, fresh on every call and never
// stored. Staff and the portal both call it on LoadFrozen's answer, so the
// same Superbill gives the same bytes.
func RenderPDF(f Frozen) ([]byte, error) {
	pdf := pdffont.New()
	lines := f.Text()
	for i, line := range lines {
		switch {
		case i == 0:
			pdf.Paragraph(pdffont.Bold, 18, 10, line)
		case line == "Provider" || line == "Patient" || line == "Services" || line == "Payments":
			keepWithNext(pdf, headingHeight+2*lineHeight)
			pdf.Paragraph(pdffont.Bold, 13, headingHeight, line)
		case line == "":
			pdf.Ln(gapHeight)
		default:
			if i+2 < len(lines) && strings.HasPrefix(lines[i+2], totalPaidLabel) {
				keepWithNext(pdf, 2*lineHeight+gapHeight)
			}
			pdf.Paragraph(pdffont.Regular, 11, lineHeight, line)
		}
	}
	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		// coverage:ignore reason: fpdf.Output only fails on an internal encoding error from content this package builds, not exercised by unit tests
		return nil, fmt.Errorf("superbill: render pdf: %w", err)
	}
	return buf.Bytes(), nil
}

// ServePDF writes the Superbill as an inline PDF download.
func ServePDF(w http.ResponseWriter, f Frozen) {
	body, err := RenderPDF(f)
	if err != nil {
		// coverage:ignore reason: RenderPDF only fails on an internal fpdf encoding error, not exercised by unit tests
		internalError(w)
		return
	}
	w.Header().Set("Content-Type", pdfContentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename=%q", f.Filename()))
	_, _ = w.Write(body)
}

// WriteNotRendered answers a Superbill LoadFrozen would not hand over: 404
// for one that is not issued, 410 for one whose Client was erased.
func WriteNotRendered(w http.ResponseWriter, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, ErrNotIssued):
		apierr.WriteError(w, "Superbill not found", http.StatusNotFound)
	case errors.Is(err, ErrErased):
		apierr.Write(w, http.StatusGone, apierr.CodeFailedPrecondition, "This Superbill can no longer be downloaded.", nil)
	default:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
	}
	return true
}
