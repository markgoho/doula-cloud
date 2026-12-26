package payerrates

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
)

// Each fact below names the Source it was read from, by URL, and Parse
// refuses a fact whose URL is not one of the payer's own ClaimSources.

// Clearinghouse is the payer's ids at Stedi, one for an eligibility check and
// one for a claim. They are the same for most payers and are kept apart
// because a clearinghouse is free to route the two differently.
type Clearinghouse struct {
	Eligibility string `json:"eligibility"`
	Claims      string `json:"claims"`
	Source      string `json:"source"`
	// TransactionSupport is what the payer takes and what it needs an
	// enrollment for. .github/workflows/payer-support.yml compares it with
	// Stedi's list each week.
	TransactionSupport TransactionSupport `json:"transactionSupport,omitzero"`
}

// TransactionSupport holds the four fields of Stedi's payer list a Claim
// needs, under Stedi's own names.
type TransactionSupport struct {
	EligibilityCheck            Support `json:"eligibilityCheck,omitempty"`
	ClaimStatus                 Support `json:"claimStatus,omitempty"`
	ProfessionalClaimSubmission Support `json:"professionalClaimSubmission,omitempty"`
	ClaimPayment                Support `json:"claimPayment,omitempty"`
}

// Support is whether a payer takes a transaction through Stedi, in Stedi's
// own words. Any other value, or none, counts as needing an enrollment.
type Support string

// The three values Stedi's payer list holds.
const (
	Supported          Support = "SUPPORTED"
	EnrollmentRequired Support = "ENROLLMENT_REQUIRED"
	NotSupported       Support = "NOT_SUPPORTED"
)

// NeedsEnrollment is true unless the payer is known to need none.
func (s Support) NeedsEnrollment() bool {
	return s != Supported && s != NotSupported
}

func (s Support) known() bool {
	return s == "" || s == Supported || s == EnrollmentRequired || s == NotSupported
}

// RegionRule decides which of a payer's regions a Client's ZIP code falls in.
// Places are five-digit ZIP codes; a ZIP no area names is in Default. New
// York's list is rebuilt each month by .github/workflows/nyc-zips.yml.
type RegionRule struct {
	Default string       `json:"default"`
	Areas   []RegionArea `json:"areas"`
	Source  string       `json:"source"`
}

// RegionArea is places that belong to one region. Source is set when they
// come from somewhere other than the rule's own source.
type RegionArea struct {
	Region string   `json:"region"`
	Places []string `json:"places"`
	Source string   `json:"source,omitempty"`
}

// Filing is a jurisdiction's deadlines. A window of zero is one the file does
// not state, and no deadline shows for it. The timely and final windows count
// from the date of service, the correction window from the day the provider
// was told, and CorrectionTries is how many corrections DoulaCloud sends
// before the claim cannot be sent again. A Managed Care plan's windows are the
// ones it publishes, and Contract says what its own contract can change.
type Filing struct {
	TimelyDays      int `json:"timelyDays,omitempty"`
	FinalMonths     int `json:"finalMonths,omitempty"`
	CorrectionDays  int `json:"correctionDays,omitempty"`
	CorrectionTries int `json:"correctionTries,omitempty"`
	// CorrectionServiceDays is the correction window of a payer that counts it
	// from the date of service. A payer has this one or CorrectionDays.
	CorrectionServiceDays int `json:"correctionServiceDays,omitempty"`
	// CorrectionSource is where the correction window is stated, absent where
	// Source states it too.
	CorrectionSource string `json:"correctionSource,omitempty"`
	// Contract is empty where the windows are the payer's own law.
	Contract ContractWindow `json:"contract,omitempty"`
	// TriesCount is what uses one of the CorrectionTries.
	TriesCount TriesCount `json:"triesCount,omitempty"`
	// PayerAccepts is nil where the file does not state the payer's own number.
	PayerAccepts *PayerAccepts `json:"payerAccepts,omitzero"`
	Source       string        `json:"source"`
}

// ContractWindow is what a plan's contract with a Practice can do to the
// windows the plan publishes.
type ContractWindow string

const (
	// ContractFirst is a published window that holds unless the contract sets
	// another, longer or shorter.
	ContractFirst ContractWindow = "first"
	// ContractWithin is a published longest time. The contract sets the window,
	// and never past it.
	ContractWithin ContractWindow = "within"
)

// TriesCount is what a payer counts against the number of corrections.
type TriesCount string

// CountEveryResend counts each time a decided claim goes again, as an original
// or as a replacement. It is the only way claim.correctionsSpent counts, so a
// payer that counts otherwise needs that written first.
const CountEveryResend TriesCount = "every-resend"

// PayerAccepts is how many corrections of a claim the payer takes today, where
// that is more than the CorrectionTries DoulaCloud keeps to (#4617).
type PayerAccepts struct {
	Corrections int    `json:"corrections"`
	Source      string `json:"source"`
}

// DenialSend is how a payer takes a claim it denied when it is sent again.
type DenialSend string

// The two ways a denied claim goes again: as a new original (claim frequency
// code 1), or as a replacement naming the payer's number (7).
const (
	SendOriginal    DenialSend = "original"
	SendReplacement DenialSend = "replacement"
)

// AfterDenial is the payer's rule for a claim it denied and paid nothing on.
// A payer with none has not said, and its denied claims are not sent again.
type AfterDenial struct {
	Send   DenialSend `json:"send"`
	Source string     `json:"source"`
}

// WithdrawToChangeDoula is the payer's rule for a paid claim that named the
// wrong doula, and where it says so.
type WithdrawToChangeDoula struct {
	Source string `json:"source"`
}

// Counted names a date a retention period counts from.
type Counted string

// The dates a retention period counts from.
const (
	FromService Counted = "service"
	FromBilled  Counted = "billed"
	FromPayment Counted = "payment"
	// FromLastVisit is the Client's last Visit with the Practice, on a claim or
	// not.
	FromLastVisit Counted = "last-visit"
)

// RetentionStart is one date a payer counts from, and where it says so.
type RetentionStart struct {
	Event  Counted `json:"event"`
	Source string  `json:"source"`
}

// Retention is how long a payer requires the records behind a claim kept,
// counted from the latest of its From dates.
type Retention struct {
	Years int              `json:"years"`
	From  []RetentionStart `json:"from"`
	// Minor is the payer's rule for a Client who was under 18 at a Visit on the
	// claim, where it can keep the records longer.
	Minor *MinorRetention `json:"minor,omitzero"`
}

// ageOfMajority is New York's, the only state with a payer that counts from it.
const ageOfMajority = 18

// MinorRetention is how many years after the age of majority a payer wants a
// minor's records kept.
type MinorRetention struct {
	YearsFromMajority int    `json:"yearsFromMajority"`
	Source            string `json:"source"`
}

// ClaimDays are the days a retention period can count from. AwaitingPayment
// is a claim still with the payer, whose payment day is not known.
type ClaimDays struct {
	Service, Billed, Payment string
	AwaitingPayment          bool
	// FirstService is the earliest date of service on the claim and BornOn the
	// Client's date of birth, which say if the Client was a minor. BornOn is
	// empty where nobody recorded it.
	FirstService, BornOn string
	LastVisit            string
}

// TelehealthConsent is a payer's rule that consent to telehealth is in the
// Client's record by the first Visit in one of Places, and what the Client is
// told before giving it. A Managed Care plan does not inherit it: New York
// sends questions about a plan's documentation to the plan.
type TelehealthConsent struct {
	Places []string `json:"places"`
	Tell   []string `json:"tell"`
	// By is the last day consent can be first written down, and Minors who consents for a
	// Client under 18.
	By     NeededBy     `json:"by"`
	Minors MinorConsent `json:"minors"`
	Source string       `json:"source"`
}

// NeededBy is the day a payer wants a paper or a consent by.
type NeededBy string

// ByFirstVisit is the first Visit the rule is about. It is the only day the
// claim check compares with.
const ByFirstVisit NeededBy = "first-visit"

// MinorConsent is who gives consent for a Client under 18.
type MinorConsent string

// MinorAlone asks for nobody's consent but the Client's, the only rule the
// Client's record and the claim check are written for.
const MinorAlone MinorConsent = "alone"

// Diagnoses are the diagnosis codes a payer takes: Pregnancy before and at the
// birth, Postpartum after it.
type Diagnoses struct {
	Pregnancy  string `json:"pregnancy"`
	Postpartum string `json:"postpartum"`
	Source     string `json:"source"`
}

// For is the code for care after the birth, or before and at it.
func (d Diagnoses) For(isPostpartum bool) string {
	if isPostpartum {
		return d.Postpartum
	}
	return d.Pregnancy
}

// Codes is each code once.
func (d Diagnoses) Codes() []string {
	return slices.Compact([]string{d.Pregnancy, d.Postpartum})
}

// StandingOrder records that a statewide order satisfies the practitioner
// recommendation for every member from one date of service through another.
// Both days count.
type StandingOrder struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Source string `json:"source"`
}

// WrittenRecommendation is a payer's rule that a licensed practitioner's
// written recommendation supports care no standing order covers, and what is
// on it.
type WrittenRecommendation struct {
	Holds []string `json:"holds"`
	// SignedBy is the last day a signature counts from, and DaysAfter how long
	// after the pregnancy the recommendation still covers care.
	SignedBy  NeededBy `json:"signedBy"`
	DaysAfter int      `json:"daysAfter"`
	Source    string   `json:"source"`
}

// BillingProvider is a payer's rules for the billing provider on a Claim.
type BillingProvider struct {
	// GroupAffiliation is true where a group may bill only for a doula who is
	// affiliated with it. A doula who bills as an individual has no group.
	GroupAffiliation bool `json:"groupAffiliation"`
	// IndividualOwnServicesOnly is true where a doula who bills as an
	// individual may not bill for another doula's services.
	IndividualOwnServicesOnly bool   `json:"individualOwnServicesOnly"`
	Source                    string `json:"source"`
}

// CertificationStatement records that a payer asks for the yearly statement a
// provider signs before it takes that provider's transactions. A Managed Care
// plan does not take it from its program: a plan's Claim goes to the plan.
type CertificationStatement struct {
	// Name is what the payer calls it, and Asks what it asks for, in the words
	// a Doula reads above its dates.
	Name string `json:"name"`
	Asks string `json:"asks"`
	// Years is how long one lasts, always CertificationYears.
	Years  int    `json:"years"`
	Source string `json:"source"`
	// Group is set where a group that bills signs one of its own, and it must
	// be current as well as the doula's.
	Group *Sourced `json:"group,omitzero"`
	// ServiceDate is set where a statement must also cover the date of service.
	ServiceDate *Sourced `json:"serviceDate,omitzero"`
	// Eligibility is set where an Eligibility check needs the billing
	// provider's statement.
	Eligibility *Sourced `json:"eligibility,omitzero"`
}

// CertificationYears is how long every Certification Statement lasts. The
// view certification_statements_due counts one year too, so a payer whose
// statement lasts longer needs both changed.
const CertificationYears = 1

// Sourced is a rule that is on because a source says so.
type Sourced struct {
	Source string `json:"source"`
}

// PlaceOfService is how a payer takes a Visit held in one place: the CMS place
// of service code and the modifiers a line carries for it.
type PlaceOfService struct {
	// Visit is the place as the Visit records it (visit.Place).
	Visit     string   `json:"visit"`
	Code      string   `json:"code"`
	Modifiers []string `json:"modifiers,omitempty"`
	// NotFor is the services a Claim cannot bill from this place, and Because
	// says why to the person who meets it.
	NotFor  []string `json:"notFor,omitempty"`
	Because string   `json:"because,omitempty"`
	// Unless is the circumstances that lift NotFor, each stated by a person.
	Unless []Exception `json:"unless,omitempty"`
	// Warning is a condition of payment the check shows and never refuses on.
	Warning string `json:"warning,omitempty"`
	Source  string `json:"source"`
}

// Exception is a circumstance a payer names that lets a service it wants in
// person be given another way.
type Exception struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// Lifts finds an exception the payer names for this place.
func (o PlaceOfService) Lifts(id string) (Exception, bool) {
	at := slices.IndexFunc(o.Unless, func(e Exception) bool { return e.ID == id })
	if at < 0 {
		return Exception{}, false
	}
	return o.Unless[at], true
}

// ExceptionLabel is a stated exception in words, as any place the payer lists
// names it, and the id itself where the file no longer does.
func (p Payer) ExceptionLabel(id string) string {
	for _, place := range p.PlacesOfService {
		if e, ok := place.Lifts(id); ok {
			return e.Label
		}
	}
	return id
}

// Unmodeled is a limit the claim check does not count. It is recorded with its
// source, and a check that meets it warns and never refuses. Because is why it
// is left as a warning (#4534), for whoever edits the file.
type Unmodeled struct {
	Text    string `json:"text"`
	Source  string `json:"source"`
	Because string `json:"because"`
}

// AdjustmentKind is which code list an Adjustment belongs to.
type AdjustmentKind string

// The two code lists on a remittance: claim adjustment reason codes and
// remittance advice remark codes.
const (
	CARC AdjustmentKind = "carc"
	RARC AdjustmentKind = "rarc"
)

// Adjustment is a remittance code in plain words, for the person reading a
// claim that did not pay in full.
type Adjustment struct {
	Kind  AdjustmentKind `json:"kind"`
	Code  string         `json:"code"`
	Plain string         `json:"plain"`
}

// ProgramOf is the Medicaid program a Managed Care plan follows, and the
// payer itself when it follows none.
func (f File) ProgramOf(p Payer) Payer {
	if program, ok := f.Payer(p.Program); ok {
		return program
	}
	return p
}

// ClaimServices are the ids of the services a Visit is claimed as.
var ClaimServices = []string{"perinatal", "birth"}

// Billable is whether DoulaCloud can send the payer a Claim: the file names
// its clearinghouse id, a code for each service and its diagnosis codes, says
// the payer is billed first, and the claim check counts every limit it has.
func (f File) Billable(p Payer) bool {
	return p.Clearinghouse != nil && p.Diagnoses != nil && p.BilledFirst != nil && p.namesClaimServices() && len(p.Pools) == 0 && len(f.ProgramOf(p).Pools) == 0 && !slices.ContainsFunc(p.Services, uncounted)
}

func (p Payer) namesClaimServices() bool {
	return !slices.ContainsFunc(ClaimServices, func(id string) bool {
		service, _ := p.Service(id)
		return len(service.Codes) == 0
	})
}

// uncounted is whether a service has a limit claim.checkLimits does not
// count. It counts Visits in a pregnancy or a day, and a line is one Visit or
// birth.
func uncounted(s Service) bool {
	oneToALine := s.Unit == "visit" || s.Unit == "birth"
	return slices.ContainsFunc(s.Limits, func(l Limit) bool {
		counted := l.Kind == KindMinimumMinutes || (l.Kind == KindCount && (l.Per == PerPregnancy || l.Per == PerDay) && oneToALine)
		return !counted
	})
}

// Adjustment finds a remittance code's plain words.
func (f File) Adjustment(kind AdjustmentKind, code string) (Adjustment, bool) {
	for _, adjustment := range f.Adjustments {
		if adjustment.Kind == kind && adjustment.Code == code {
			return adjustment, true
		}
	}
	return Adjustment{}, false
}

var (
	fiveDigits   = regexp.MustCompile(`^\d{5}`)
	placeCode    = regexp.MustCompile(`^\d{2}$`)
	modifierCode = regexp.MustCompile(`^[A-Z0-9]{2}$`)
	icd10Code    = regexp.MustCompile(`^[A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$`)
)

// ZIP5 is the five-digit ZIP code at the start of a postal code, or empty when
// there is none, so "14604-1234" and " 14604 " are both "14604".
func ZIP5(postalCode string) string {
	return fiveDigits.FindString(strings.TrimSpace(postalCode))
}

// RegionFor is the region a ZIP code is priced in: the payer's region rule, or
// its only region when it has no rule. The ZIP is the Client's; a payer with a
// rule and no usable ZIP has no region.
func (p Payer) RegionFor(postalCode string) string {
	if p.RegionRule != nil {
		zip := ZIP5(postalCode)
		if zip == "" {
			return ""
		}
		for _, area := range p.RegionRule.Areas {
			if slices.Contains(area.Places, zip) {
				return area.Region
			}
		}
		return p.RegionRule.Default
	}
	if len(p.Regions) == 1 {
		return p.Regions[0]
	}
	return ""
}

// PlaceFor is how the payer takes a Visit held in a place.
func (p Payer) PlaceFor(visitPlace string) (PlaceOfService, bool) {
	at := slices.IndexFunc(p.PlacesOfService, func(o PlaceOfService) bool { return o.Visit == visitPlace })
	if at < 0 {
		return PlaceOfService{}, false
	}
	return p.PlacesOfService[at], true
}

// PlaceCodes is every place of service code the payer's file names, once each
// and in order.
func (p Payer) PlaceCodes() []string {
	codes := make([]string, 0, len(p.PlacesOfService))
	for _, place := range p.PlacesOfService {
		codes = append(codes, place.Code)
	}
	slices.Sort(codes)
	return slices.Compact(codes)
}

// AsksConsentAt is whether the payer asks for consent to telehealth on a line
// with a place of service code.
func (p Payer) AsksConsentAt(code string) bool {
	return p.TelehealthConsent != nil && slices.ContainsFunc(p.PlacesOfService, func(o PlaceOfService) bool {
		return o.Code == code && slices.Contains(p.TelehealthConsent.Places, o.Visit)
	})
}

// StandingOrderOn is the standing order that covers the recommendation for a
// date of service.
func (p Payer) StandingOrderOn(date string) (StandingOrder, bool) {
	at := slices.IndexFunc(p.StandingOrders, func(o StandingOrder) bool { return o.From <= date && date <= o.To })
	if at < 0 {
		return StandingOrder{}, false
	}
	return p.StandingOrders[at], true
}

// OrdersToRead is every payer whose newest standing order ends soon, or has
// ended, and whose page nobody has read since: 45 days before the end, 14 days
// before it, and once more when it is over. New York signed the 2026 order 28
// days before it took effect.
func (f File) OrdersToRead(today string) []string {
	var unread []string
	for _, p := range f.Payers {
		if p.Kind == KindManagedCare || len(p.StandingOrders) == 0 {
			continue
		}
		order := p.StandingOrders[len(p.StandingOrders)-1]
		read := f.checkedOn(order.Source, nil)
		for _, before := range []int{45, 14, -1} {
			if from, ok := shift(order.To, 0, -before); ok && from <= today && read < from {
				unread = append(unread, fmt.Sprintf("%s: the standing order's last day is %s and its page was last read %s. Read %s, add the renewed order to standingOrders if there is one, and move the page's checked day", p.ID, order.To, read, order.Source))
				break
			}
		}
	}
	return unread
}

// MinimumMinutes is the least a visit of this service may last, when the
// payer sets one.
func (s Service) MinimumMinutes() (int, bool) {
	for _, limit := range s.Limits {
		if limit.Kind == KindMinimumMinutes {
			return limit.Min, true
		}
	}
	return 0, false
}

// TimelyBy is the last day to send the first claim for a date of service.
func (f *Filing) TimelyBy(dateOfService string) (string, bool) {
	if f == nil || f.TimelyDays == 0 {
		return "", false
	}
	return shift(dateOfService, 0, f.TimelyDays)
}

// FinalBy is the last day a claim for a date of service can be payable at all.
func (f *Filing) FinalBy(dateOfService string) (string, bool) {
	if f == nil || f.FinalMonths == 0 {
		return "", false
	}
	return monthsAfter(dateOfService, f.FinalMonths)
}

// Binding is the deadlines past which a claim is not sent, nil where the
// Practice's contract decides them and DoulaCloud only warns.
func (f *Filing) Binding() *Filing {
	if f == nil || f.Contract != "" {
		return nil
	}
	return f
}

// CorrectBy is the last day to send a correction, counted from the day the
// provider was told the claim needed one, or from the date of service where the
// payer counts from that.
func (f *Filing) CorrectBy(notified, dateOfService string) (string, bool) {
	if f != nil && f.CorrectionServiceDays > 0 {
		return shift(dateOfService, 0, f.CorrectionServiceDays)
	}
	if f == nil || f.CorrectionDays == 0 {
		return "", false
	}
	return shift(notified, 0, f.CorrectionDays)
}

// Until is the day the records behind a claim may stop being kept, counted
// from the latest of the days the payer names. It has none while the payer
// counts from a payment still to come.
func (r *Retention) Until(days ClaimDays) (string, bool) {
	if r == nil {
		return "", false
	}
	var latest string
	for _, start := range r.From {
		switch start.Event {
		case FromService:
			latest = max(latest, days.Service)
		case FromBilled:
			latest = max(latest, days.Billed)
		case FromPayment:
			if days.AwaitingPayment {
				return "", false
			}
			latest = max(latest, days.Payment)
		case FromLastVisit:
			latest = max(latest, days.LastVisit)
		}
	}
	until, ok := shift(latest, r.Years, 0)
	return max(until, r.minorUntil(days)), ok
}

// minorUntil is the day a minor's records may stop being kept, empty for a
// Client who was of age or whose date of birth nobody recorded. It is the last
// day of its year: the day a hold ends is told and logged unsealed, and the
// anniversary itself would give the date of birth away.
func (r *Retention) minorUntil(days ClaimDays) string {
	if r.Minor == nil {
		return ""
	}
	if of, ok := shift(days.BornOn, ageOfMajority, 0); !ok || days.FirstService >= of {
		return ""
	}
	until, _ := shift(days.BornOn, ageOfMajority+r.Minor.YearsFromMajority, 0)
	year, _, _ := strings.Cut(until, "-")
	return year + "-12-31"
}

func shift(date string, years, days int) (string, bool) {
	parsed, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return "", false
	}
	return parsed.AddDate(years, 0, days).Format(time.DateOnly), true
}

func (s Span) valid() bool {
	switch s.Per {
	case PerPregnancy, PerYear, PerDay:
		return s.Length == 0 && s.StartsAt == ""
	case PerDays, PerMonths:
		return s.Length > 0 && (s.StartsAt == "" || s.StartsAt == FromFirstClaim)
	}
	return false
}

func (l Limit) validate() error {
	switch {
	case l.Kind == KindCount && l.Max > 0 && l.valid():
		return nil
	case l.Kind == KindMinimumMinutes && l.Min > 0:
		return nil
	}
	return fmt.Errorf("has the limit %+v, which is not a count with a max and a period or a minimum with minutes", l)
}

func (p Payer) validateClaimsFacts() error {
	listed := func(url string) bool {
		return slices.ContainsFunc(p.ClaimSources, func(s Source) bool { return s.URL == url })
	}
	fail := func(fact, reason string) error {
		return fmt.Errorf("payer rates: %s %s %s", p.ID, fact, reason)
	}
	if c := p.Clearinghouse; c != nil {
		if c.Eligibility == "" || c.Claims == "" || !listed(c.Source) {
			return fail("clearinghouse", "needs an eligibility id, a claims id and a source the payer lists")
		}
		t := c.TransactionSupport
		if !t.EligibilityCheck.known() || !t.ClaimStatus.known() || !t.ProfessionalClaimSubmission.known() || !t.ClaimPayment.known() {
			return fail("clearinghouse", "has a transactionSupport value Stedi's payer list does not use")
		}
		if t.EligibilityCheck == NotSupported || t.ProfessionalClaimSubmission == NotSupported {
			return fail("clearinghouse", "names an id for a transaction the payer does not take")
		}
	}
	if r := p.RegionRule; r != nil {
		regionKnown := func(region string) bool { return slices.Contains(p.Regions, region) }
		if !regionKnown(r.Default) || !listed(r.Source) {
			return fail("regionRule", "needs a default region the payer prices by and a source the payer lists")
		}
		for _, area := range r.Areas {
			if area.Source != "" && !listed(area.Source) {
				return fail("regionRule", "cites "+area.Source+", which the payer does not list")
			}
			if !regionKnown(area.Region) {
				return fail("regionRule", "names "+area.Region+", which the payer does not price by")
			}
			if slices.ContainsFunc(area.Places, func(zip string) bool { return ZIP5(zip) != zip }) {
				return fail("regionRule", "lists "+area.Region+" by something other than five-digit ZIP codes")
			}
		}
	}
	if f := p.Filing; f != nil {
		if f.TimelyDays < 0 || f.FinalMonths < 0 || f.CorrectionDays < 0 || f.CorrectionTries < 0 || f.CorrectionServiceDays < 0 ||
			f.TimelyDays+f.FinalMonths+f.CorrectionDays+f.CorrectionTries+f.CorrectionServiceDays == 0 || !listed(f.Source) {
			return fail("filing", "needs a window it states and a source the payer lists")
		}
		if (f.CorrectionDays > 0 && f.CorrectionServiceDays > 0) || (f.CorrectionSource != "" && (f.CorrectionDays+f.CorrectionServiceDays == 0 || !listed(f.CorrectionSource))) {
			return fail("filing", "needs one correction window, and a source for it the payer lists")
		}
		stated := []ContractWindow{""}
		if p.Kind == KindManagedCare {
			stated = []ContractWindow{ContractFirst, ContractWithin}
		}
		if !slices.Contains(stated, f.Contract) || (f.Contract != "" && f.FinalMonths+f.CorrectionTries > 0) {
			return fail("filing", "needs first or within for a plan's contract, with no final window and no number of corrections, and no contract for any other payer")
		}
		var counts TriesCount
		if f.CorrectionTries > 0 {
			counts = CountEveryResend
		}
		if f.TriesCount != counts {
			return fail("filing", "needs every-resend beside a number of corrections, and nothing beside none")
		}
		if a := f.PayerAccepts; a != nil && (f.CorrectionTries == 0 || a.Corrections <= f.CorrectionTries || !listed(a.Source)) {
			return fail("filing", "needs a number of corrections above its own limit and a source the payer lists")
		}
	}
	if reason := p.validateLateClaims(listed); reason != "" {
		return fmt.Errorf("payer rates: %s %s", p.ID, reason)
	}
	if a := p.AfterDenial; a != nil {
		if (a.Send != SendOriginal && a.Send != SendReplacement) || !listed(a.Source) {
			return fail("afterDenial", "needs original or replacement and a source the payer lists")
		}
	}
	if w := p.WithdrawToChangeDoula; w != nil && !listed(w.Source) {
		return fail("withdrawToChangeDoula", "needs a source the payer lists")
	}
	if r := p.Retention; r != nil {
		unusable := func(s RetentionStart) bool {
			return !slices.Contains([]Counted{FromService, FromBilled, FromPayment, FromLastVisit}, s.Event) || !listed(s.Source)
		}
		if r.Years <= 0 || len(r.From) == 0 || slices.ContainsFunc(r.From, unusable) {
			return fail("retention", "needs years, and service, billed, payment or last-visit to count from, each with a source the payer lists")
		}
		if m := r.Minor; m != nil && (m.YearsFromMajority <= 0 || !listed(m.Source)) {
			return fail("retention", "needs years from majority for a minor and a source the payer lists")
		}
	}
	for at, o := range p.StandingOrders {
		if !isoDate.MatchString(o.From) || !isoDate.MatchString(o.To) || o.To < o.From || !listed(o.Source) {
			return fail("standingOrders", "needs a first and a last day for each order, and a source the payer lists")
		}
		if at > 0 && o.From <= p.StandingOrders[at-1].To {
			return fail("standingOrders", "has two orders in effect together, or not in order")
		}
	}
	if len(p.StandingOrders) > 0 && p.WrittenRecommendation == nil {
		return fail("standingOrders", "need the writtenRecommendation they stand in for")
	}
	if w := p.WrittenRecommendation; w != nil {
		if len(p.StandingOrders) == 0 || len(w.Holds) == 0 || w.SignedBy != ByFirstVisit || w.DaysAfter <= 0 || !listed(w.Source) {
			return fail("writtenRecommendation", "needs a standing order, what is on it, first-visit, the days it lasts after the pregnancy and a source the payer lists")
		}
	}
	if a := p.BirthAttestation; a != nil && !listed(a.Source) {
		return fail("birthAttestation", "needs a source the payer lists")
	}
	if b := p.BilledFirst; b != nil && !listed(b.Source) {
		return fail("billedFirst", "needs a source the payer lists")
	}
	if d := p.Diagnoses; d != nil && (!icd10Code.MatchString(d.Pregnancy) || !icd10Code.MatchString(d.Postpartum) || !listed(d.Source)) {
		return fail("diagnoses", "needs an ICD-10-CM code for the pregnancy, one for after it and a source the payer lists")
	}
	if b := p.BillingProvider; b != nil {
		if (!b.GroupAffiliation && !b.IndividualOwnServicesOnly) || !listed(b.Source) {
			return fail("billingProvider", "needs a rule and a source the payer lists")
		}
	}
	if s := p.CertificationStatement; s != nil {
		if s.Name == "" || s.Asks == "" || s.Years != CertificationYears {
			return fail("certificationStatement", "needs its name, what the payer asks for and one year, the only length DoulaCloud counts")
		}
		for _, rule := range []*Sourced{{Source: s.Source}, s.Group, s.ServiceDate, s.Eligibility} {
			if rule != nil && !listed(rule.Source) {
				return fail("certificationStatement", "needs a source the payer lists for each rule")
			}
		}
	}
	places := map[string]bool{}
	for _, place := range p.PlacesOfService {
		if place.Visit == "" || places[place.Visit] || !placeCode.MatchString(place.Code) || !listed(place.Source) {
			return fail("placesOfService", "needs each place once, with a two-digit code and a source the payer lists")
		}
		places[place.Visit] = true
		if slices.ContainsFunc(place.Modifiers, func(m string) bool { return !modifierCode.MatchString(m) }) {
			return fail("placesOfService", "has a modifier for "+place.Visit+" that is not two letters or digits")
		}
		unlisted := func(id string) bool { _, ok := p.Service(id); return !ok }
		if (len(place.NotFor) > 0) != (place.Because != "") || slices.ContainsFunc(place.NotFor, unlisted) {
			return fail("placesOfService", "refuses "+place.Visit+" without a reason, or for a service the payer does not list")
		}
		blank := func(e Exception) bool { return e.ID == "" || e.Label == "" }
		if (len(place.Unless) > 0 && len(place.NotFor) == 0) || slices.ContainsFunc(place.Unless, blank) {
			return fail("placesOfService", "has an exception for "+place.Visit+" with no id or label, or to nothing refused")
		}
	}
	if t := p.TelehealthConsent; t != nil {
		unknown := func(place string) bool { return !places[place] }
		if p.Kind != KindMedicaid || len(t.Places) == 0 || slices.ContainsFunc(t.Places, unknown) || len(t.Tell) == 0 || t.By != ByFirstVisit || t.Minors != MinorAlone || !listed(t.Source) {
			return fail("telehealthConsent", "needs a Medicaid payer, places it lists, what the Client is told, first-visit, alone for minors and a source the payer lists")
		}
	}
	for _, limit := range p.Unmodeled {
		if limit.Text == "" || limit.Because == "" || (!listed(limit.Source) && !slices.ContainsFunc(p.Sources, func(s Source) bool { return s.URL == limit.Source })) {
			return fail("unmodeled", "needs its text, why it is not counted and a source the payer lists")
		}
	}
	return nil
}

func (f File) validateProgram(p Payer) error {
	if p.Kind != KindManagedCare {
		if p.Program != "" {
			return fmt.Errorf("payer rates: %s follows %s but is not a Managed Care plan", p.ID, p.Program)
		}
		return nil
	}
	program, ok := f.Payer(p.Program)
	if !ok || program.Kind != KindMedicaid || program.Jurisdiction != p.Jurisdiction {
		return fmt.Errorf("payer rates: %s follows %q, which is not a Medicaid payer of %s", p.ID, p.Program, p.Jurisdiction)
	}
	if p.RegionRule != nil || p.StandingOrders != nil || p.WrittenRecommendation != nil || p.NotCovered != nil || p.Unmodeled != nil || p.BillingProvider != nil ||
		p.BirthAttestation != nil || p.Diagnoses != nil || p.BilledFirst != nil {
		return fmt.Errorf("payer rates: %s states a region rule, standing order, written recommendation rule, billing provider rule, birth attestation, diagnosis codes, first-payer rule, not-covered list or unmodeled limit, which it takes from %s", p.ID, program.ID)
	}
	if p.Status != StatusRateNotPublished {
		return fmt.Errorf("payer rates: %s is a Managed Care plan and its status is %q, not %s", p.ID, p.Status, StatusRateNotPublished)
	}
	for _, service := range p.Services {
		followed, ok := program.Service(service.ID)
		if !ok || !slices.Equal(service.Codes, followed.Codes) || !slices.Equal(service.Limits, followed.Limits) || len(service.Rates) > 0 {
			return fmt.Errorf("payer rates: %s lists %s differently from %s, or with a rate", p.ID, service.ID, program.ID)
		}
	}
	return nil
}

// inherit gives each Managed Care plan the program's region rule, standing
// order, written recommendation rule, billing provider rules, birth
// attestation, diagnosis codes, first-payer rule, not-covered list and
// unmodeled limits, so a plan answers every lookup the program does, and the program's places of service where the plan
// states none of its own. Filing, LateClaims, LateReview, AfterDenial and
// WithdrawToChangeDoula are not inherited: they are the program's own, and a
// plan has the ones it publishes or none.
func (f File) inherit() {
	for index, p := range f.Payers {
		if p.Kind != KindManagedCare {
			continue
		}
		program, _ := f.Payer(p.Program)
		p.RegionRule, p.StandingOrders, p.NotCovered, p.Unmodeled = program.RegionRule, program.StandingOrders, program.NotCovered, program.Unmodeled
		p.WrittenRecommendation, p.BillingProvider = program.WrittenRecommendation, program.BillingProvider
		p.BirthAttestation, p.Diagnoses, p.BilledFirst = program.BirthAttestation, program.Diagnoses, program.BilledFirst
		if p.PlacesOfService == nil {
			p.PlacesOfService = program.PlacesOfService
		}
		f.Payers[index] = p
	}
}

// validateOneStatement holds the file to one payer that asks for a
// Certification Statement: the dates a Practice records do not say which payer
// they are for.
func (f File) validateOneStatement() error {
	var asking []string
	for _, p := range f.Payers {
		if p.CertificationStatement != nil {
			asking = append(asking, p.ID)
		}
	}
	if len(asking) > 1 {
		return fmt.Errorf("payer rates: %s each ask for a Certification Statement, and a recorded one does not say which payer it is for", strings.Join(asking, " and "))
	}
	return nil
}

func (f File) validateAdjustments() error {
	for _, source := range f.AdjustmentSources {
		if !isoDate.MatchString(source.Checked) {
			return fmt.Errorf("payer rates: the adjustment sources have a source read on %q, not an ISO date", source.Checked)
		}
	}
	seen := map[Adjustment]bool{}
	for _, adjustment := range f.Adjustments {
		key := Adjustment{Kind: adjustment.Kind, Code: adjustment.Code}
		if (adjustment.Kind != CARC && adjustment.Kind != RARC) || adjustment.Code == "" || adjustment.Plain == "" || seen[key] {
			return fmt.Errorf("payer rates: the adjustment %s %s is not a code with plain words listed once", adjustment.Kind, adjustment.Code)
		}
		seen[key] = true
	}
	return nil
}
