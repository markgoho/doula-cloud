package superbill

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/moneydoc"
	"doula-cloud/api/internal/personname"
)

// Taxonomy is the provider taxonomy code printed beside every doula: a
// product constant, not a field a Practice enters.
const Taxonomy = "374J00000X"

const (
	pdfTitle  = "Superbill"
	blankLine = "______________________________"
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

// Text is the document, one string per printed line, in the order the PDF
// prints them. RenderPDF draws each as its own paragraph, so a test reads
// what a payer reads.
func (f Frozen) Text() []string {
	p := f.Provider
	out := []string{pdfTitle, "Reference: " + f.Reference, "Issued: " + moneydoc.Day(f.IssuedOn), "", "Provider"}
	out = append(out, moneydoc.OrNotProvided(p.BillingName))
	out = append(out, moneydoc.AddressLines(p.AddressLine1, p.AddressLine2, p.AddressLocality, p.AddressRegion, p.AddressPostalCode)...)
	out = append(out, "Phone: "+moneydoc.OrNotProvided(p.Phone), "EIN: "+moneydoc.OrNotProvided(p.EIN), "Billing NPI: "+moneydoc.OrNotProvided(p.NPI))
	out = append(out, "", "Patient", personname.Legal(f.Client.GivenName, derefString(f.Client.FamilyName)))
	if f.Client.DateOfBirth != nil {
		out = append(out, "Date of birth: "+moneydoc.Day(*f.Client.DateOfBirth))
	} else {
		out = append(out, "Date of birth: "+moneydoc.NotProvided)
	}
	out = append(out, moneydoc.AddressLines(f.Client.AddressLine1, f.Client.AddressLine2, f.Client.AddressLocality, f.Client.AddressRegion, f.Client.AddressPostalCode)...)
	out = append(out, "", "Insurer: "+blankLine, "Member ID: "+blankLine, "Group number: "+blankLine, "", "Services")
	if f.BirthDate != nil {
		out = append(out, birthDateLabel+": "+moneydoc.Day(*f.BirthDate), "")
	}
	for _, l := range f.Lines {
		out = append(out, l.text()...)
	}
	out = append(out, "", "Total charges: "+money.Dollars(f.TotalCents()), "")
	if len(f.Payments) > 0 {
		out = append(out, "Payments")
		for _, p := range f.Payments {
			out = append(out, moneydoc.PaymentLine(p))
		}
		out = append(out, "")
	}
	out = append(out, totalPaidLabel+money.Dollars(f.AmountPaidCents))
	if c := f.ContractPrice; c != nil {
		out = append(out, "Contract price: "+money.Dollars(c.PriceCents), "Contract price not paid: "+money.Dollars(c.NotPaidCents))
	}
	if terms := f.hoursTerms(); len(terms) > 0 {
		out = append(out, "", hoursHeading)
		for _, term := range terms {
			out = append(out, term.Label+": "+term.Value)
		}
		if f.Rates.HourlyCents != nil {
			out = append(out, rateIsNoCharge)
		}
	}
	out = append(out, "",
		"This Superbill itemizes care that has been paid for. The payer decides whether to reimburse the patient.")
	return out
}

func derefString(s *string) string {
	if s == nil {
		return ""
	}
	return *s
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
		fmt.Sprintf("%s | %s | %s | %d %s | %s", moneydoc.Day(l.ServiceDate), serviceTypeNames[l.ServiceType], code, l.Units, units, money.Dollars(l.ChargeCents)),
		"Place of service: " + PlaceOfServiceLabel(l.PlaceOfService) + " | Diagnosis: " + l.DiagnosisCode,
	}
	if l.VisitMinutes != nil {
		out = append(out, visitLengthLabel+": "+visitLength{l.VisitMinutes, l.VisitOvernight}.words())
	}
	if l.StaffName != nil {
		out = append(out, "Provider: "+*l.StaffName+" | NPI: "+moneydoc.OrNotProvided(l.StaffNPI)+" | Taxonomy: "+Taxonomy)
		if l.StaffCertification != nil && *l.StaffCertification != "" {
			out = append(out, "Certification: "+*l.StaffCertification)
		}
	}
	return out
}

const totalPaidLabel = "Total paid for the whole course of care: "

// RenderPDF draws the frozen Superbill, fresh on every call and never
// stored. Staff and the portal both call it on LoadFrozen's answer, so the
// same Superbill gives the same bytes.
func RenderPDF(f Frozen) ([]byte, error) {
	text := f.Text()
	lines := make([]moneydoc.Line, len(text))
	for i, line := range text {
		lines[i].Text = line
		switch {
		case i == 0:
			lines[i].Style = moneydoc.Title
		case line == "Provider" || line == "Patient" || line == "Services" || line == "Payments" || line == hoursHeading:
			lines[i].Style = moneydoc.Heading
		case line == "":
			lines[i].Style = moneydoc.Gap
		default:
			lines[i].KeepNext = i+2 < len(text) && strings.HasPrefix(text[i+2], totalPaidLabel)
		}
	}
	body, err := moneydoc.Render(lines)
	// coverage:ignore reason: moneydoc.Render only fails on an internal fpdf encoding error, not exercised by unit tests
	return body, wrap(err)
}

// ServePDF writes the Superbill as an inline PDF download.
func ServePDF(w http.ResponseWriter, f Frozen) {
	body, err := RenderPDF(f)
	if err != nil {
		// coverage:ignore reason: RenderPDF only fails on an internal fpdf encoding error, not exercised by unit tests
		internalError(w)
		return
	}
	moneydoc.Serve(w, f.Filename(), body)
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
