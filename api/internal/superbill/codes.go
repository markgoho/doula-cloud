// Package superbill holds a Practice's itemized, coded receipt for care a
// Client has already paid for (#3378). This file is its vocabulary: the
// procedure, place-of-service and diagnosis codes a line carries, and the
// pure rules that default them.
package superbill

import (
	"regexp"
	"slices"
	"time"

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

const (
	// ProcedureVisit is the default code for a prenatal or postpartum visit.
	ProcedureVisit = "T1032"
	// ProcedureBirth is the default code for labor and birth support.
	ProcedureBirth = "T1033"

	placeHome     = "12"
	placeHospital = "21"

	diagnosisBirthInstruction = "Z32.2"
	diagnosisPostpartum       = "Z39.2"

	minutesPerUnit = 15
)

// PlacesOfService is the short list of CMS place-of-service codes a line may
// carry: 12 home, 21 inpatient hospital, 25 birthing center, 11 office, 10
// telehealth provided in the patient's home.
var PlacesOfService = []string{placeHome, placeHospital, "25", "11", "10"}

// DiagnosisCodes is every diagnosis code a line may carry. There is no free
// entry: each states why the meeting took place and none is a finding about
// the Client.
var DiagnosisCodes = []string{diagnosisBirthInstruction, "Z32.3", "Z33.1", diagnosisPostpartum}

// SuggestedProcedureCodes is the picker's list; any other five-character
// code may be typed, because the insurer decides which it recognizes.
var SuggestedProcedureCodes = []string{ProcedureVisit, ProcedureBirth, "S9445", "99600", "59899"}

var (
	procedureCodePattern = regexp.MustCompile(`^[A-Z0-9]{5}$`)
	modifierPattern      = regexp.MustCompile(`^[A-Z0-9]{2}$`)
)

// ValidProcedureCode reports whether code is five upper-case letters or
// digits.
func ValidProcedureCode(code string) bool { return procedureCodePattern.MatchString(code) }

// ValidModifier reports whether m is two upper-case letters or digits.
func ValidModifier(m string) bool { return modifierPattern.MatchString(m) }

// ValidDiagnosis reports whether code is on DiagnosisCodes.
func ValidDiagnosis(code string) bool { return slices.Contains(DiagnosisCodes, code) }

// ValidPlaceOfService reports whether code is on PlacesOfService.
func ValidPlaceOfService(code string) bool { return slices.Contains(PlacesOfService, code) }

// DefaultServiceType reads a Visit's date against the day the pregnancy
// ended through visit.DeriveType, the one place ADR-0015's rule is written. A
// postpartum-kind Engagement has no pregnancy end, so every line is
// postpartum.
func DefaultServiceType(at time.Time, pregnancyEndedOn *string, zone *time.Location, engagementKind string) ServiceType {
	if engagementKind == "postpartum" {
		return Postpartum
	}
	switch visit.DeriveType(at, pregnancyEndedOn, zone) {
	case visit.TypeBirth:
		return LaborAndBirth
	case visit.TypePostpartum:
		return Postpartum
	default:
		return Prenatal
	}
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
