// Package payerrates owns the facts about what a payer pays a doula for
// (ADR-0074): the payer and its jurisdiction, each billable service's codes
// and modifiers, its rates in cents by region and effective date, its
// limits, and the sources with the date each was read. They live in one
// JSON file the BFF embeds. app/ and site/ read byte-identical copies that
// `bun run --cwd app sync-payer-rates` writes, and a parity spec in each
// fails the build when a copy differs. A rate is never edited in place: a
// change adds a dated row and ends the one it replaces.
package payerrates

import (
	_ "embed"
	"encoding/json/v2"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"
)

//go:embed rates.json
var ratesFile []byte

// Kind is what sort of payer a record is.
type Kind string

// The payer kinds. A commercial payer carries codes and no rates. A Managed
// Care plan follows a Medicaid program (Payer.Program) and names the rate it
// pays when it publishes one.
const (
	KindMedicaid    Kind = "medicaid"
	KindCommercial  Kind = "commercial"
	KindManagedCare Kind = "managed-care"
)

// StatusRateNotPublished is a Managed Care plan whose rate is a contract
// between the plan and the doula: the file holds no rate for it.
const StatusRateNotPublished = "rate-not-published"

// LimitKind names how a Limit counts. A limit the model cannot express yet
// is not a Limit: it is recorded as unmodeled, with its source and why it is
// not counted, and the check warns and never refuses on it.
type LimitKind string

// The limit kinds. KindCount caps how many of a service's unit a Period
// allows. KindMinimumMinutes is the least a visit may last to be billed.
const (
	KindCount          LimitKind = "count"
	KindMinimumMinutes LimitKind = "minimum-minutes"
)

// Period is the span a Limit or a Pool counts over.
type Period string

// The periods a limit counts over. PerYear is a calendar year. PerDays and
// PerMonths take a Span's Length.
const (
	PerPregnancy Period = "pregnancy"
	PerYear      Period = "year"
	PerDay       Period = "day"
	PerDays      Period = "days"
	PerMonths    Period = "months"
)

// SpanStart is the day a run of days or months counts from.
type SpanStart string

// FromFirstClaim starts the run at the Client's first claim for the service.
// A Span with no start is any run of that length.
const FromFirstClaim SpanStart = "first-claim"

// Span is how long a Limit or a Pool counts over: "per months, length 9" is
// once in any 9 months.
type Span struct {
	Per      Period    `json:"per,omitempty"`
	Length   int       `json:"length,omitzero"`
	StartsAt SpanStart `json:"startsAt,omitempty"`
}

// File is the whole rates file.
type File struct {
	Version           int          `json:"version"`
	Payers            []Payer      `json:"payers"`
	Adjustments       []Adjustment `json:"adjustments,omitempty"`
	AdjustmentSources []Source     `json:"adjustmentSources,omitempty"`
}

// Payer is one payer's record. A Medicaid payer names its jurisdiction, a
// state's two letters or DC. The facts a claim needs (claimsfacts.go) are
// optional: a payer whose file is silent on one has none, and nothing shows
// a deadline or a rule the file does not state. Sources are the pages its
// rates were read from, which the public fees page lists; ClaimSources are
// the pages the claims facts were read from.
type Payer struct {
	ID            string         `json:"id"`
	Name          string         `json:"name"`
	Kind          Kind           `json:"kind"`
	Jurisdiction  string         `json:"jurisdiction,omitempty"`
	Program       string         `json:"program,omitempty"`
	Status        string         `json:"status"`
	Regions       []string       `json:"regions"`
	Services      []Service      `json:"services"`
	Pools         []Pool         `json:"pools"`
	Clearinghouse *Clearinghouse `json:"clearinghouse,omitempty"`
	RegionRule    *RegionRule    `json:"regionRule,omitempty"`
	Filing        *Filing        `json:"filing,omitempty"`
	AfterDenial   *AfterDenial   `json:"afterDenial,omitempty"`
	LateClaims    *LateClaims    `json:"lateClaims,omitempty"`
	LateReview    *LateReview    `json:"lateReview,omitempty"`
	Retention     *Retention     `json:"retention,omitempty"`
	// WithdrawToChangeDoula is set on a payer that takes no correction of a paid
	// claim naming another doula or NPI: it is withdrawn and billed as a new one.
	WithdrawToChangeDoula *WithdrawToChangeDoula `json:"withdrawToChangeDoula,omitempty"`
	// StandingOrders are the statewide orders that stand in for a written
	// recommendation, oldest first. A renewal is a new one.
	StandingOrders []StandingOrder `json:"standingOrders,omitempty"`
	// WrittenRecommendation is set on a payer that asks for a practitioner's
	// recommendation on a day no standing order covers.
	WrittenRecommendation *WrittenRecommendation `json:"writtenRecommendation,omitempty"`
	// BillingProvider is what the payer asks of whoever bills for a doula.
	BillingProvider *BillingProvider `json:"billingProvider,omitempty"`
	// BirthAttestation is set on a payer that pays for a birth only when a
	// licensed practitioner attended it. The Doula attests to that on the line.
	BirthAttestation *Sourced `json:"birthAttestation,omitempty"`
	// Diagnoses are the diagnosis codes the payer takes on a doula's Claim.
	Diagnoses *Diagnoses `json:"diagnoses,omitempty"`
	// BilledFirst is set on a payer that takes a doula's Claim as the first
	// payer, whatever other coverage the Client has. It is the only way a Claim
	// is written, so a payer without it gets none.
	BilledFirst *Sourced `json:"billedFirst,omitempty"`
	// CertificationStatement is set on a payer that takes a transaction only
	// while the provider's Certification Statement is current.
	CertificationStatement *CertificationStatement `json:"certificationStatement,omitempty"`
	// PlacesOfService is what the payer calls each place a Visit can have.
	PlacesOfService []PlaceOfService `json:"placesOfService,omitempty"`
	// TelehealthConsent is set on a payer that asks for the Client's consent
	// before a Visit by video or phone.
	TelehealthConsent *TelehealthConsent `json:"telehealthConsent,omitempty"`
	NotCovered        []string           `json:"notCovered,omitempty"`
	Unmodeled         []Unmodeled        `json:"unmodeled,omitempty"`
	Notes             []string           `json:"notes,omitempty"`
	Sources           []Source           `json:"sources"`
	ClaimSources      []Source           `json:"claimSources,omitempty"`
	CheckedOn         string             `json:"checkedOn"`
	RecheckBy         string             `json:"recheckBy"`
}

// Service is one billable service. Codes holds more than one when the payer
// accepts any of them for the same service. Modifiers are their own field.
type Service struct {
	ID        string   `json:"id"`
	Codes     []string `json:"codes"`
	Modifiers []string `json:"modifiers"`
	Unit      string   `json:"unit"`
	Limits    []Limit  `json:"limits"`
	Rates     []Rate   `json:"rates"`
}

// Rate is a rate in whole cents for a region from EffectiveFrom, through
// EffectiveTo when it has been superseded. Both are ISO dates, and both days
// count.
type Rate struct {
	Region        string `json:"region"`
	Cents         int    `json:"cents"`
	EffectiveFrom string `json:"effectiveFrom"`
	EffectiveTo   string `json:"effectiveTo,omitempty"`
}

// Limit caps a service: a count of Max in a Span, or at least Min minutes.
type Limit struct {
	Kind LimitKind `json:"kind"`
	Max  int       `json:"max,omitzero"`
	Span
	Min int `json:"min,omitzero"`
}

// Pool is a cap shared by several of a payer's services: Max of them, or
// MaxCents paid for them.
type Pool struct {
	ID         string   `json:"id"`
	ServiceIDs []string `json:"serviceIds"`
	Max        int      `json:"max,omitzero"`
	MaxCents   int      `json:"maxCents,omitzero"`
	Span
}

// Source is a page a fact was read from, and the day it was read.
type Source struct {
	URL     string `json:"url"`
	Title   string `json:"title"`
	Checked string `json:"checked"`
}

var isoDate = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// Parse reads and checks a rates file.
func Parse(data []byte) (File, error) {
	var file File
	if err := json.Unmarshal(data, &file, json.RejectUnknownMembers(true)); err != nil {
		return File{}, fmt.Errorf("payer rates: %w", err)
	}
	if err := file.validate(); err != nil {
		return File{}, err
	}
	file.inherit()
	return file, nil
}

var load = sync.OnceValues(func() (File, error) { return Parse(ratesFile) })

// Load is the embedded file, parsed once. A bad file fails every test that
// reads it, so a bad edit never reaches a running BFF.
func Load() (File, error) { return load() }

// Must is Load for package-level use: the embedded file is checked by this
// package's tests, so an error here is a build that should not have shipped.
func Must() File {
	file, err := Load()
	if err != nil {
		// coverage:ignore reason: the embedded file is parsed by TestEmbeddedFileParses, so this cannot ship
		panic(err)
	}
	return file
}

func (f File) validate() error {
	seen := map[string]bool{}
	for _, payer := range f.Payers {
		if seen[payer.ID] {
			return fmt.Errorf("payer rates: %s is listed twice", payer.ID)
		}
		seen[payer.ID] = true
		if err := payer.validate(); err != nil {
			return err
		}
	}
	for _, payer := range f.Payers {
		if err := f.validateProgram(payer); err != nil {
			return err
		}
	}
	if err := f.validateOneStatement(); err != nil {
		return err
	}
	return f.validateAdjustments()
}

func (p Payer) validate() error {
	if (p.Kind == KindMedicaid || p.Kind == KindManagedCare) && p.Jurisdiction == "" {
		return fmt.Errorf("payer rates: %s is Medicaid and names no jurisdiction", p.ID)
	}
	if err := p.validateClaimsFacts(); err != nil {
		return err
	}
	for _, date := range []string{p.CheckedOn, p.RecheckBy} {
		if !isoDate.MatchString(date) {
			return fmt.Errorf("payer rates: %s has the date %q, not an ISO date", p.ID, date)
		}
	}
	ids := map[string]bool{}
	for _, service := range p.Services {
		if ids[service.ID] {
			return fmt.Errorf("payer rates: %s lists %s twice", p.ID, service.ID)
		}
		ids[service.ID] = true
		if err := service.validate(p); err != nil {
			return err
		}
	}
	for _, pool := range p.Pools {
		if min(pool.Max, pool.MaxCents) != 0 || max(pool.Max, pool.MaxCents) == 0 || !pool.valid() {
			return fmt.Errorf("payer rates: %s has the pool %+v, which is not one max over a period", p.ID, pool)
		}
		for _, id := range pool.ServiceIDs {
			if !ids[id] {
				return fmt.Errorf("payer rates: %s pools %s, which it does not list", p.ID, id)
			}
		}
	}
	for _, source := range slices.Concat(p.Sources, p.ClaimSources) {
		if !isoDate.MatchString(source.Checked) {
			return fmt.Errorf("payer rates: %s has a source read on %q, not an ISO date", p.ID, source.Checked)
		}
	}
	return nil
}

func (s Service) validate(p Payer) error {
	for _, limit := range s.Limits {
		if err := limit.validate(); err != nil {
			return fmt.Errorf("payer rates: %s %s: %w", p.ID, s.ID, err)
		}
	}
	for index, rate := range s.Rates {
		if !slices.Contains(p.Regions, rate.Region) {
			return fmt.Errorf("payer rates: %s %s has a rate for %s, which the payer does not price by", p.ID, s.ID, rate.Region)
		}
		if !isoDate.MatchString(rate.EffectiveFrom) || (rate.EffectiveTo != "" && !isoDate.MatchString(rate.EffectiveTo)) {
			return fmt.Errorf("payer rates: %s %s has a rate with a date that is not an ISO date", p.ID, s.ID)
		}
		if rate.EffectiveTo != "" && rate.EffectiveTo < rate.EffectiveFrom {
			return fmt.Errorf("payer rates: %s %s has a rate that ends before it starts", p.ID, s.ID)
		}
		for _, other := range s.Rates[:index] {
			if overlaps(rate, other) {
				return fmt.Errorf("payer rates: %s %s has two rates in force together for %s", p.ID, s.ID, rate.Region)
			}
		}
	}
	if len(s.Rates) > 0 {
		for _, region := range p.Regions {
			if !slices.ContainsFunc(s.Rates, func(r Rate) bool { return r.Region == region }) {
				return fmt.Errorf("payer rates: %s %s has no rate for %s", p.ID, s.ID, region)
			}
		}
	}
	return nil
}

func overlaps(a, b Rate) bool {
	if a.Region != b.Region {
		return false
	}
	return (a.EffectiveTo == "" || b.EffectiveFrom <= a.EffectiveTo) && (b.EffectiveTo == "" || a.EffectiveFrom <= b.EffectiveTo)
}

// Payer finds a payer by id.
func (f File) Payer(id string) (Payer, bool) {
	for _, payer := range f.Payers {
		if payer.ID == id {
			return payer, true
		}
	}
	return Payer{}, false
}

// Medicaid finds a jurisdiction's Medicaid payer.
func (f File) Medicaid(jurisdiction string) (Payer, bool) {
	for _, payer := range f.Payers {
		if payer.Kind == KindMedicaid && payer.Jurisdiction == jurisdiction {
			return payer, true
		}
	}
	return Payer{}, false
}

// Service finds a payer's service by id.
func (p Payer) Service(id string) (Service, bool) {
	for _, service := range p.Services {
		if service.ID == id {
			return service, true
		}
	}
	return Service{}, false
}

// RateOn is the rate in force for a region on a date of service (an ISO
// date), never "the current rate". A claim's amount comes from here.
func (s Service) RateOn(region, date string) (Rate, bool) {
	for _, rate := range s.Rates {
		if rate.Region == region && rate.EffectiveFrom <= date && (rate.EffectiveTo == "" || date <= rate.EffectiveTo) {
			return rate, true
		}
	}
	return Rate{}, false
}

// Code is the service's codes as a person says them: one code, or "59409,
// 59514 or 59612", then its modifiers. Empty when the payer names no code.
func (s Service) Code() string {
	var codes string
	switch len(s.Codes) {
	case 0:
		return ""
	case 1:
		codes = s.Codes[0]
	default:
		last := len(s.Codes) - 1
		codes = strings.Join(s.Codes[:last], ", ") + " or " + s.Codes[last]
	}
	switch {
	case len(s.Modifiers) == 0:
		return codes
	case len(s.Codes) > 1:
		return codes + " with " + strings.Join(s.Modifiers, " ")
	default:
		return codes + " " + strings.Join(s.Modifiers, " ")
	}
}

// PastRecheck lists the payers whose recheckBy is before date, so a rate
// nobody has reread since it expired fails the build instead of lingering.
func (f File) PastRecheck(date string) []string {
	var past []string
	for _, payer := range f.Payers {
		if payer.RecheckBy < date {
			past = append(past, payer.ID)
		}
	}
	return past
}

// SuperbillPayerID is the payer whose services are the codes a superbill
// line may carry. It names codes and no rates.
const SuperbillPayerID = "superbill-default"
