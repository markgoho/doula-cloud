// Package engagementkind names the two things an Engagement can be sold as,
// the engagement_kind enum of 00042_client_intake_schema.sql. It imports
// nothing of this repo's own, so client, contracts and payments, which
// engagement imports and so cannot import back, can type a response field
// with it and the generated TypeScript gets the union.
package engagementkind

// Kind is an Engagement's kind -- birth or postpartum, what the Practice
// sold (GLOSSARY.md's Engagement entry).
type Kind string

// The two values of engagement_kind.
const (
	Birth      Kind = "birth"
	Postpartum Kind = "postpartum"
)

// CareDaysAfterBirth is how long after a birth more care for it is still the
// same Engagement, on the one Credit (ADR-0090): a year.
const CareDaysAfterBirth = 365

// Title is the kind as a spreadsheet column names it: "Birth" or "Postpartum".
func (k Kind) Title() string {
	if k == Postpartum {
		return "Postpartum"
	}
	return "Birth"
}
