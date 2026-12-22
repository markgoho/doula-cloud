// Package superbill holds a Practice's itemized, coded receipt for care a
// Client has already paid for (#3378). This file is its vocabulary: the
// procedure, place-of-service and diagnosis codes a line carries, and the
// pure rules that default them.
package superbill

import (
	"regexp"
	"slices"
	"time"

	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/visit"
)

// ServiceType is what a line's care was: the Visit type ADR-0015 derives,
// named in a claim's words.
type ServiceType string

// The three service types, matching the superbill_service_type enum.
const (
	Prenatal      ServiceType = "prenatal"
	LaborAndBirth ServiceType = "labor_and_birth"
	Postpartum    ServiceType = "postpartum"
)

// Valid reports whether s is one of the three service types.
func (s ServiceType) Valid() bool {
	return s == Prenatal || s == LaborAndBirth || s == Postpartum
}

var (
	// superbillServices are the services of the payer whose codes a line
	// may carry, in the shared rates file (ADR-0074).
	superbillServices = superbillPayer().Services

	// ProcedureVisit is the default code for a prenatal or postpartum visit.
	ProcedureVisit = superbillCode("visit")
	// ProcedureBirth is the default code for labor and birth support.
	ProcedureBirth = superbillCode("birth")
)

func superbillPayer() payerrates.Payer {
	payer, _ := payerrates.Must().Payer(payerrates.SuperbillPayerID)
	return payer
}

func superbillCode(serviceID string) string {
	at := slices.IndexFunc(superbillServices, func(s payerrates.Service) bool { return s.ID == serviceID })
	return superbillServices[at].Codes[0]
}

const (
	placeHome     = "12"
	placeHospital = "21"

	diagnosisBirthInstruction = "Z32.2"
	diagnosisPostpartum       = "Z39.2"

	minutesPerUnit = 15
)

// Option is one choice a picker offers: the value a line carries and the
// words a person reads.
type Option struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// ServiceTypeOptions is the three kinds of care.
var ServiceTypeOptions = []Option{
	{string(Prenatal), "Prenatal visit"},
	{string(LaborAndBirth), "Labor and birth support"},
	{string(Postpartum), "Postpartum visit"},
}

// PlaceOfServiceOptions is the short list of CMS place-of-service codes a
// line may carry.
var PlaceOfServiceOptions = []Option{
	{placeHome, "12 Home"},
	{placeHospital, "21 Inpatient hospital"},
	{"25", "25 Birthing center"},
	{"11", "11 Office"},
	{"10", "10 Telehealth provided in patient's home"},
}

// DiagnosisOptions is every diagnosis code a line may carry. There is no free
// entry: each states why the meeting took place and none is a finding about
// the Client.
var DiagnosisOptions = []Option{
	{diagnosisBirthInstruction, "Z32.2 Childbirth instruction"},
	{"Z32.3", "Z32.3 Childcare instruction"},
	{"Z33.1", "Z33.1 Pregnant state, incidental"},
	{diagnosisPostpartum, "Z39.2 Routine postpartum follow-up"},
}

// LineDefaults is what a line added by hand starts with.
type LineDefaults struct {
	ServiceType    ServiceType `json:"serviceType"`
	ProcedureCode  string      `json:"procedureCode"`
	PlaceOfService string      `json:"placeOfService"`
	DiagnosisCode  string      `json:"diagnosisCode"`
}

// NewLineDefaults is the prenatal visit a line added by hand starts as.
func NewLineDefaults() LineDefaults {
	return LineDefaults{
		ServiceType: Prenatal, ProcedureCode: DefaultProcedureCode(Prenatal),
		PlaceOfService: DefaultPlaceOfService(Prenatal), DiagnosisCode: DefaultDiagnosis(Prenatal),
	}
}

// SuggestedProcedureCodes is the picker's list; any other five-character
// code may be typed, because the insurer decides which it recognizes.
var SuggestedProcedureCodes = suggestedProcedureCodes()

func suggestedProcedureCodes() []string {
	codes := make([]string, 0, len(superbillServices))
	for _, service := range superbillServices {
		codes = append(codes, service.Codes[0])
	}
	return codes
}

var (
	procedureCodePattern = regexp.MustCompile(`^[A-Z0-9]{5}$`)
	modifierPattern      = regexp.MustCompile(`^[A-Z0-9]{2}$`)
)

// ValidProcedureCode reports whether code is five upper-case letters or
// digits.
func ValidProcedureCode(code string) bool { return procedureCodePattern.MatchString(code) }

// ValidModifier reports whether m is two upper-case letters or digits.
func ValidModifier(m string) bool { return modifierPattern.MatchString(m) }

// ValidDiagnosis reports whether code is on DiagnosisOptions.
func ValidDiagnosis(code string) bool { return hasValue(DiagnosisOptions, code) }

// ValidPlaceOfService reports whether code is on PlaceOfServiceOptions.
func ValidPlaceOfService(code string) bool { return hasValue(PlaceOfServiceOptions, code) }

func hasValue(options []Option, value string) bool {
	return slices.ContainsFunc(options, func(o Option) bool { return o.Value == value })
}

// DefaultServiceType reads a Visit against the day the pregnancy
// ended through visit.DeriveType, the one place ADR-0015's rule is written. A
// postpartum-kind Engagement has no pregnancy end, so every line is
// postpartum unless a Staff member said otherwise.
func DefaultServiceType(m visit.Moment, pregnancyEndedOn *string, zone *time.Location, engagementKind string) ServiceType {
	if engagementKind == "postpartum" && m.Recorded == nil {
		return Postpartum
	}
	switch visit.DeriveType(m, pregnancyEndedOn, zone) {
	case visit.TypeBirth:
		return LaborAndBirth
	case visit.TypePostpartum:
		return Postpartum
	case visit.TypePrenatal:
	}
	return Prenatal
}

// DefaultProcedureCode is T1033 for labor and birth support and T1032 for a
// visit.
func DefaultProcedureCode(st ServiceType) string {
	if st == LaborAndBirth {
		return ProcedureBirth
	}
	return ProcedureVisit
}

// DefaultPlaceOfService is 21 inpatient hospital for labor and birth support
// and 12 home for a visit.
func DefaultPlaceOfService(st ServiceType) string {
	if st == LaborAndBirth {
		return placeHospital
	}
	return placeHome
}

// DefaultDiagnosis is Z39.2 for a postpartum visit and Z32.2 otherwise.
func DefaultDiagnosis(st ServiceType) string {
	if st == Postpartum {
		return diagnosisPostpartum
	}
	return diagnosisBirthInstruction
}

// UnitsFromMinutes is the whole 15-minute increments completed for T1032,
// never rounded up (70 minutes is 4), and 0 until minutes are entered. Every
// other code is 1.
func UnitsFromMinutes(code string, minutes *int) int {
	if code != ProcedureVisit {
		return 1
	}
	if minutes == nil {
		return 0
	}
	return *minutes / minutesPerUnit
}
