// Package moneydoc is what every PDF about a Client's money shares: how its
// lines are drawn, and how it prints a day, an address and a Payment. The
// Superbill and the payment receipt are both drawn through it.
package moneydoc

import (
	"bytes"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/pdffont"
)

// Style is how a Line is drawn.
type Style int

// The styles a document is made of. A Gap has no text.
const (
	Body Style = iota
	Title
	Heading
	Gap
)

// Line is one paragraph of a document, in the order it prints. KeepNext
// keeps a Body line on the page of the Gap and the line after it.
type Line struct {
	Text     string
	Style    Style
	KeepNext bool
}

// NotProvided stands where a document names a fact nobody has entered.
const NotProvided = "not provided"

const (
	contentType   = "application/pdf"
	calendarDay   = "Jan 2, 2006"
	headingHeight = 8
	lineHeight    = 6
	gapHeight     = 3
)

// OrNotProvided is s, or NotProvided when it is absent or empty.
func OrNotProvided(s *string) string {
	if s == nil || *s == "" {
		return NotProvided
	}
	return *s
}

// Day prints a YYYY-MM-DD day as "Jan 2, 2006".
func Day(s string) string {
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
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

// AddressLines is an address as at most two lines, and none when no part of
// it is known.
func AddressLines(line1, line2, locality, region, postal *string) []string {
	var out []string
	if s := addressLine(line1, line2); s != "" {
		out = append(out, s)
	}
	if s := addressLine(locality, region, postal); s != "" {
		out = append(out, s)
	}
	return out
}

// PaymentLine prints a Payment, or a Refund with its negative amount.
func PaymentLine(p paymentstanding.Line) string {
	what := "Refund"
	if p.Method != nil {
		what = p.Method.Label()
	}
	return Day(p.PaidOn) + " | " + what + " | " + money.Dollars(p.AmountCents)
}

func keepTogether(pdf *pdffont.Doc, height float64) {
	_, page := pdf.GetPageSize()
	_, bottom := pdf.GetAutoPageBreak()
	if pdf.GetY()+height > page-bottom {
		pdf.AddPage()
	}
}

// Render draws lines as a PDF. A Heading is never the last thing on a page.
func Render(lines []Line) ([]byte, error) {
	pdf := pdffont.New()
	for _, line := range lines {
		switch line.Style {
		case Title:
			pdf.Paragraph(pdffont.Bold, 18, 10, line.Text)
		case Heading:
			keepTogether(pdf, headingHeight+2*lineHeight+gapHeight)
			pdf.Paragraph(pdffont.Bold, 13, headingHeight, line.Text)
		case Gap:
			pdf.Ln(gapHeight)
		case Body:
			if line.KeepNext {
				keepTogether(pdf, 2*lineHeight+gapHeight)
			}
			pdf.Paragraph(pdffont.Regular, 11, lineHeight, line.Text)
		}
	}
	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		// coverage:ignore reason: fpdf.Output only fails on an internal encoding error from content this package builds, not exercised by unit tests
		return nil, fmt.Errorf("moneydoc: render pdf: %w", err)
	}
	return buf.Bytes(), nil
}

// Serve writes a rendered document as an inline PDF named filename.
func Serve(w http.ResponseWriter, filename string, body []byte) {
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename=%q", filename))
	_, _ = w.Write(body)
}
