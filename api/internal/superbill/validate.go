package superbill

import (
	"fmt"
	"net/http"
	"regexp"
	"time"

	"doula-cloud/api/internal/apierr"
)

const (
	maxMinutes     = 10000
	maxUnits       = 1000
	maxChargeCents = 100_000_000
)

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func validDate(s string) bool {
	_, err := time.Parse(time.DateOnly, s)
	return err == nil
}

func lineKey(i int, field string) string { return fmt.Sprintf("lines[%d].%s", i, field) }

func lineError(w http.ResponseWriter, i int, field, detail string) {
	apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
		"A line is not valid.", map[string]string{lineKey(i, field): detail})
}

// checkLines refuses the first line that breaks a rule, writing the 400
// itself: details names the line and field, worded for a person.
func checkLines(w http.ResponseWriter, lines []LineRequest, today string) bool {
	if len(lines) > maxLines {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			"A Superbill holds at most 200 lines.", map[string]string{"lines": "Remove lines until there are 200 or fewer"})
		return false
	}
	for i, l := range lines {
		if field, detail := lineFault(l, today); field != "" {
			lineError(w, i, field, detail)
			return false
		}
	}
	return true
}

func lineFault(l LineRequest, today string) (field, detail string) {
	switch {
	case !validDate(l.ServiceDate):
		return "serviceDate", "Enter the date of service as a real date, like 2027-04-23"
	case l.ServiceDate > today:
		return "serviceDate", "The date of service cannot be in the future"
	case !l.ServiceType.Valid():
		return "serviceType", "Select the kind of care"
	case !ValidProcedureCode(l.ProcedureCode):
		return "procedureCode", "Enter a procedure code of 5 letters or numbers, like T1032"
	case l.Modifier != nil && !ValidModifier(*l.Modifier):
		return "modifier", "Enter a modifier of 2 letters or numbers, or leave it blank"
	case !ValidPlaceOfService(l.PlaceOfService):
		return "placeOfService", "Select a place of service from the list"
	case !ValidDiagnosis(l.DiagnosisCode):
		return "diagnosisCode", "Select a diagnosis code from the list"
	case l.Minutes != nil && (*l.Minutes < 0 || *l.Minutes > maxMinutes):
		return "minutes", "Enter the minutes as a whole number"
	case l.Units != nil && (*l.Units < 0 || *l.Units > maxUnits):
		return "units", "Enter the units as a whole number"
	case l.ChargeCents < 0 || l.ChargeCents > maxChargeCents:
		return "chargeCents", "Enter a charge of zero or more"
	case l.VisitID != nil && !uuidPattern.MatchString(*l.VisitID):
		return "visitId", "Choose a Visit from the list"
	case l.StaffID != nil && !uuidPattern.MatchString(*l.StaffID):
		return "staffId", "Choose a Doula from the list"
	}
	return "", ""
}
