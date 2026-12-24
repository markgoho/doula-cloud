package contracts

import (
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/pdftext"
)

func TestTermsBlocks_ReadsTheLayout(t *testing.T) {
	got := termsBlocks("Opening line.\r\n\r\n##  Paying \nHalf now.\nHalf later.\n\n• First\n- Second\n##Not a title\n-5 degrees")
	want := []termsBlock{
		{termsParagraph, "Opening line."},
		{termsHeading, "Paying"},
		{termsParagraph, "Half now."},
		{termsParagraph, "Half later."},
		{termsBullet, "First"},
		{termsBullet, "Second"},
		{termsParagraph, "##Not a title"},
		{termsParagraph, "-5 degrees"},
	}
	if !slices.Equal(got, want) {
		t.Fatalf("termsBlocks = %+v, want %+v", got, want)
	}
}

func TestFirstBlank_NamesTheBlankAndItsSection(t *testing.T) {
	for _, tc := range []struct {
		name, prose, blank, section string
		found                       bool
	}{
		{"none", "{{engagement_start_date}} ( ) __", "", "", false},
		{"in the opening", "Between [your name] and {{client_name}}", "[your name]", "", true},
		{"under a title", "Hi\n## Canceling\nTell us [days] days ahead, or ____", "[days]", "Canceling", true},
		{"a line to write on", "## Paying\nDue: ____", "____", "Paying", true},
		{"in a title", "## Your [topic]", "[topic]", "Your [topic]", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			blank, section, found := firstBlank(tc.prose)
			if blank != tc.blank || section != tc.section || found != tc.found {
				t.Fatalf("firstBlank = %q, %q, %v, want %q, %q, %v", blank, section, found, tc.blank, tc.section, tc.found)
			}
		})
	}
}

// #4591: the signed PDF carries the sections the Client read, and a value
// that looks like a section stays a value.
func TestRenderContractPDF_PrintsSectionsParagraphsAndBullets(t *testing.T) {
	prose := "Care for {{client_name}}.\n\n## Included\nTwo things:\n• A visit\n- A birth\n\n## Price\n{{price}}"
	out, err := renderContractPDF(prose, MergeFieldValues{"client_name": "Jamie", "price": "## $5"}, []string{"Hours: 3"}, signature{
		version: 1, fullLegalName: "Jamie Rivera", signedAt: time.Date(2026, time.October, 27, 14, 5, 0, 0, time.UTC), consent: signConsentLine,
	})
	if err != nil {
		t.Fatalf("render: %v", err)
	}
	const want = "Hours: 3|Care for Jamie.|Included|Two things:|•A visit|•A birth|Price|## $5|Contract version: 1|"
	if got := strings.ReplaceAll(pdftext.Text(out), "\n", "|"); !strings.HasPrefix(got, want) {
		t.Fatalf("PDF text = %q, want it to open with %q", got, want)
	}
	for _, font := range []string{"/BaseFont /utf8notosans", "B"} {
		if !strings.Contains(string(out), font) {
			t.Fatalf("PDF has no %q, want a bold heading", font)
		}
	}
}
