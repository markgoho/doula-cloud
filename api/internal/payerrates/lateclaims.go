package payerrates

import (
	"slices"
	"strings"
	"time"
)

// LateUse is which sending of a Claim a delay reason may be given for.
type LateUse string

// The three sendings: a Claim's first, one the payer denied or returned that
// goes again as an original, and the correction of a paid one.
const (
	LateFirst      LateUse = "first"
	LateResent     LateUse = "resent"
	LateCorrection LateUse = "correction"
)

// LateSend is how a claim with a delay reason reaches the payer.
type LateSend string

// LatePaper is a reason whose claim the Practice mails itself: DoulaCloud says
// what goes in the envelope and records that it went (#4040).
const (
	LateElectronic LateSend = "electronic"
	LatePaper      LateSend = "paper"
)

// DelayReason is one reason a payer accepts for a claim past its filing
// window. Days count from the day the delay ended, which the sender gives, or
// from the payer's own answer where FromAnswer is true.
type DelayReason struct {
	// Code is the payer's code on an electronic claim, or the box to mark on its
	// paper form.
	Code  string    `json:"code"`
	Label string    `json:"label"`
	Send  LateSend  `json:"send"`
	Fits  []LateUse `json:"fits"`
	// Show is what the payer expects the Practice to have on file.
	Show string `json:"show"`
	// Attach is true where that goes in the envelope with a paper claim.
	Attach bool `json:"attach,omitempty"`
	// NumberLabel names the payer's claim number the paper form asks for beside
	// the reason, empty where it asks for none.
	NumberLabel string `json:"numberLabel,omitempty"`
	DateLabel   string `json:"dateLabel,omitempty"`
	FromAnswer  bool   `json:"fromAnswer,omitempty"`
	Days        int    `json:"days,omitempty"`
	// FirstClaimOnly is true where the payer refuses the reason once the
	// provider has sent it any claim for the same person.
	FirstClaimOnly bool   `json:"firstClaimOnly,omitempty"`
	Source         string `json:"source"`
}

// LateClaims is what a payer asks of a claim past its filing window. A payer
// with a window and no LateClaims has not said, so its late claims are not
// sent.
type LateClaims struct {
	// TimelinessCode is the adjustment code of a denial for lateness.
	TimelinessCode string        `json:"timelinessCode"`
	RecordsYears   int           `json:"recordsYears"`
	Source         string        `json:"source"`
	Reasons        []DelayReason `json:"reasons"`
	// Paper is how a claim with a LatePaper reason is mailed.
	Paper *PaperClaim `json:"paper,omitempty"`
}

// PaperClaim is what a payer asks of a claim sent by mail. AccountField is
// where the Claim's own number goes, which the payer repeats when it pays.
type PaperClaim struct {
	Form         string   `json:"form"`
	OrderFrom    string   `json:"orderFrom"`
	Cover        string   `json:"cover"`
	CoverURL     string   `json:"coverUrl"`
	AccountField string   `json:"accountField"`
	MailTo       []string `json:"mailTo"`
	Source       string   `json:"source"`
	// Answer is what a Practice files so that the answer to a claim on paper
	// comes with its electronic remittances.
	Answer PaperRemittance `json:"answer"`
	// Again is what a second mailing of the same claim has to be.
	Again PaperAgain `json:"again"`
	// ClaimNumber is the number a paper remittance gives a claim.
	ClaimNumber PaperNumber `json:"claimNumber"`
}

// PaperAgain is the form a payer takes for a claim that never reached it.
type PaperAgain struct {
	Form   string `json:"form"`
	Source string `json:"source"`
}

// PaperNumber is a payer's claim number as a paper remittance prints it, with
// dashes that a correction or a withdrawal leaves out.
type PaperNumber struct {
	Name   string `json:"name"`
	Digits int    `json:"digits"`
	Source string `json:"source"`
}

// WithoutDashes is a claim number as a claim carries it.
func WithoutDashes(number string) string {
	return strings.NewReplacer("-", "", " ", "").Replace(number)
}

// Fits is whether a number has the payer's digits.
func (n PaperNumber) Fits(number string) bool {
	return len(number) == n.Digits && !strings.ContainsFunc(number, func(r rune) bool { return r < '0' || r > '9' })
}

// PaperRemittance is the form that sends the answers to paper claims to one
// electronic address, filed once.
type PaperRemittance struct {
	Form    string `json:"form"`
	FormURL string `json:"formUrl"`
	// NamesLabel is the box on the form that Names goes in.
	NamesLabel string   `json:"namesLabel"`
	Names      string   `json:"names"`
	SendTo     []string `json:"sendTo"`
	Source     string   `json:"source"`
}

// LateReview is where a person asks a payer to pay a claim past its final
// window.
type LateReview struct {
	Name string `json:"name"`
	// For is the only cause of delay the payer considers, and Needs what has
	// to come first.
	For    string   `json:"for"`
	Needs  string   `json:"needs"`
	Days   int      `json:"days"`
	SendTo []string `json:"sendTo"`
	// AskBy is the ways the payer takes a request, each one of ReviewChannels.
	AskBy []string `json:"askBy"`
	// Form is what goes with the request, and FormURL where the payer keeps it.
	Form    string `json:"form"`
	FormURL string `json:"formUrl"`
	// PaperDenial is how the payer's paper remittance names the denial that
	// comes first.
	PaperDenial string `json:"paperDenial"`
	// Causes are the two the payer considers, one of which the sender states
	// for a Claim sent only to be denied. SendDays is how long after its date
	// that Claim may go (#4041).
	Causes   []LateCause `json:"causes"`
	SendDays int         `json:"sendDays"`
	Source   string      `json:"source"`
}

// ReviewChannels are the ways a request for a review can be recorded, the
// ones claim_review_steps.sent_by holds.
var ReviewChannels = []string{"fax", "email", "mail"}

// LateCause is a cause of delay a payer's review considers, and what its date
// is the date of.
type LateCause struct {
	Code      string `json:"code"`
	Label     string `json:"label"`
	DateLabel string `json:"dateLabel"`
}

// Cause is the cause under a code.
func (r *LateReview) Cause(code string) (LateCause, bool) {
	if r == nil {
		return LateCause{}, false
	}
	at := slices.IndexFunc(r.Causes, func(c LateCause) bool { return c.Code == code })
	if at < 0 {
		return LateCause{}, false
	}
	return r.Causes[at], true
}

// SendBy is the last day a Claim may go for the denial the review needs,
// counted from the date of its cause.
func (r *LateReview) SendBy(on string) (string, bool) {
	return shift(on, 0, r.SendDays)
}

func (r *LateReview) valid() bool {
	return r.Name != "" && r.For != "" && r.Needs != "" && r.Days > 0 && len(r.SendTo) > 0 && len(r.AskBy) > 0 && r.Form != "" && r.FormURL != "" && r.PaperDenial != "" && r.SendDays > 0 && len(r.Causes) > 0 &&
		!slices.ContainsFunc(r.Causes, func(c LateCause) bool { return c.Code == "" || c.Label == "" || c.DateLabel == "" }) &&
		!slices.ContainsFunc(r.AskBy, func(by string) bool { return !slices.Contains(ReviewChannels, by) })
}

// EndsOn is the last day a claim may be sent with the reason, counted from the
// day the delay ended.
func (r DelayReason) EndsOn(ended string) (string, bool) {
	return shift(ended, 0, r.Days)
}

// Electronic is the reason a Claim may be sent with under a code.
func (l *LateClaims) Electronic(code string) (DelayReason, bool) {
	if l == nil {
		return DelayReason{}, false
	}
	at := slices.IndexFunc(l.Reasons, func(r DelayReason) bool { return r.Code == code && r.Send == LateElectronic })
	if at < 0 {
		return DelayReason{}, false
	}
	return l.Reasons[at], true
}

// OnPaper is the reason a Claim mailed under a code went with. A code can name
// one reason for a correction and another for any other sending.
func (l *LateClaims) OnPaper(code string, isCorrection bool) (DelayReason, bool) {
	if l == nil {
		return DelayReason{}, false
	}
	at := slices.IndexFunc(l.Reasons, func(r DelayReason) bool {
		return r.Code == code && r.Send == LatePaper &&
			slices.ContainsFunc(r.Fits, func(use LateUse) bool { return (use == LateCorrection) == isCorrection })
	})
	if at < 0 {
		return DelayReason{}, false
	}
	return l.Reasons[at], true
}

func (p *PaperClaim) valid() bool {
	return p != nil && p.Form != "" && p.OrderFrom != "" && p.Cover != "" && p.CoverURL != "" && p.AccountField != "" && len(p.MailTo) > 0 &&
		p.Answer.Form != "" && p.Answer.FormURL != "" && p.Answer.NamesLabel != "" && p.Answer.Names != "" && len(p.Answer.SendTo) > 0 && p.Again.Form != "" &&
		p.ClaimNumber.Name != "" && p.ClaimNumber.Digits > 0
}

func (r DelayReason) valid() bool {
	if r.Code == "" || r.Label == "" || len(r.Fits) == 0 || r.Show == "" || r.Days <= 0 || (r.DateLabel == "") != r.FromAnswer {
		return false
	}
	for _, use := range r.Fits {
		if use != LateFirst && use != LateResent && use != LateCorrection {
			return false
		}
	}
	return r.Send == LateElectronic || r.Send == LatePaper
}

func (p Payer) validateLateClaims(listed func(string) bool) string {
	if l := p.LateClaims; l != nil {
		if l.TimelinessCode == "" || l.RecordsYears <= 0 || len(l.Reasons) == 0 || !listed(l.Source) {
			return "lateClaims needs a timeliness code, the years records are kept, a reason and a source the payer lists"
		}
		for _, r := range l.Reasons {
			if !r.valid() || !listed(r.Source) {
				return "lateClaims reason " + r.Code + " is not one a Claim can be checked against, or cites a source the payer does not list"
			}
			if r.Send == LatePaper && (!l.Paper.valid() || !listed(l.Paper.Source) || !listed(l.Paper.Answer.Source) || !listed(l.Paper.ClaimNumber.Source)) {
				return "lateClaims has a paper reason and no paper form, address or source the payer lists"
			}
		}
	}
	if r := p.LateReview; r != nil && (!r.valid() || !listed(r.Source)) {
		return "lateReview needs a name, what it is for, what comes first, its days, where it goes and how, its causes, the days to send and a source the payer lists"
	}
	return ""
}

// monthsAfter keeps to the end of a shorter month: two years from February 29
// is February 28.
func monthsAfter(date string, months int) (string, bool) {
	parsed, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return "", false
	}
	moved := parsed.AddDate(0, months, 0)
	if moved.Day() != parsed.Day() {
		moved = moved.AddDate(0, 0, -moved.Day())
	}
	return moved.Format(time.DateOnly), true
}
