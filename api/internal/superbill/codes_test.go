package superbill_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/visit"
)

func TestUnitsFromMinutes(t *testing.T) {
	tests := []struct {
		name    string
		code    string
		minutes *int
		want    int
	}{
		{"70 minutes of T1032 is 4 units, never rounded up", procedureVisit, new(70), 4},
		{"exactly 15 minutes is 1 unit", procedureVisit, new(15), 1},
		{"14 minutes is no whole unit", procedureVisit, new(14), 0},
		{"no minutes entered leaves T1032 at 0", procedureVisit, nil, 0},
		{"T1033 is 1 whatever the minutes", procedureBirth, new(600), 1},
		{"another code is 1", "99600", new(70), 1},
		{"another code with no minutes is 1", "S9445", nil, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := superbill.UnitsFromMinutes(tt.code, tt.minutes); got != tt.want {
				t.Fatalf("UnitsFromMinutes(%q) = %d, want %d", tt.code, got, tt.want)
			}
		})
	}
}

func TestDefaultServiceType(t *testing.T) {
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	ended := birthDay
	at := func(day string) time.Time {
		d, err := time.ParseInLocation(time.DateOnly, day, zone)
		if err != nil {
			t.Fatal(err)
		}
		return d.Add(10 * time.Hour)
	}
	tests := []struct {
		name  string
		kind  engagementkind.Kind
		day   string
		ended *string
		want  superbill.ServiceType
	}{
		{"before the pregnancy ended", kindBirth, firstDay, &ended, superbill.Prenatal},
		{"on the day it ended", kindBirth, birthDay, &ended, superbill.LaborAndBirth},
		{"after it ended", kindBirth, todayDay, &ended, superbill.Postpartum},
		{"pregnancy not ended", kindBirth, todayDay, nil, superbill.Prenatal},
		{"a postpartum Engagement is always postpartum", "postpartum", firstDay, nil, superbill.Postpartum},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := superbill.DefaultServiceType(visit.Moment{Start: at(tt.day)}, tt.ended, zone, tt.kind); got != tt.want {
				t.Fatalf("DefaultServiceType = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestDefaultServiceType_AStaffMembersWordWins(t *testing.T) {
	birth := visit.TypeBirth
	m := visit.Moment{Start: time.Date(2027, 1, 5, 15, 0, 0, 0, time.UTC), Recorded: &birth}
	if got := superbill.DefaultServiceType(m, nil, time.UTC, "postpartum"); got != superbill.LaborAndBirth {
		t.Fatalf("DefaultServiceType = %q", got)
	}
}

func TestDefaultsForAServiceType(t *testing.T) {
	tests := []struct {
		st                              superbill.ServiceType
		procedure, place, diagnosisCode string
	}{
		{superbill.Prenatal, procedureVisit, "12", diagnosisInstruction},
		{superbill.LaborAndBirth, procedureBirth, "21", diagnosisInstruction},
		{superbill.Postpartum, procedureVisit, "12", diagnosisPostpartum},
	}
	for _, tt := range tests {
		t.Run(string(tt.st), func(t *testing.T) {
			if got := superbill.DefaultProcedureCode(tt.st); got != tt.procedure {
				t.Errorf("procedure = %q, want %q", got, tt.procedure)
			}
			if got := superbill.DefaultPlaceOfService(tt.st); got != tt.place {
				t.Errorf("place of service = %q, want %q", got, tt.place)
			}
			if got := superbill.DefaultDiagnosis(tt.st); got != tt.diagnosisCode {
				t.Errorf("diagnosis = %q, want %q", got, tt.diagnosisCode)
			}
		})
	}
}

func TestCodeChecks(t *testing.T) {
	for _, code := range []string{procedureVisit, "S9445", "99600", "59899", "A1234"} {
		if !superbill.ValidProcedureCode(code) {
			t.Errorf("%q should be a procedure code", code)
		}
	}
	for _, code := range []string{"", "T103", "T10322", "t1032", "T10 2", "T1032\n"} {
		if superbill.ValidProcedureCode(code) {
			t.Errorf("%q should not be a procedure code", code)
		}
	}
	for _, m := range []string{"U1", "GT", "99"} {
		if !superbill.ValidModifier(m) {
			t.Errorf("%q should be a modifier", m)
		}
	}
	for _, m := range []string{"", "A", "ABC", "u1", "U-"} {
		if superbill.ValidModifier(m) {
			t.Errorf("%q should not be a modifier", m)
		}
	}
	for _, d := range []string{diagnosisInstruction, "Z32.3", "Z33.1", diagnosisPostpartum} {
		if !superbill.ValidDiagnosis(d) {
			t.Errorf("%q should be on the diagnosis list", d)
		}
	}
	for _, d := range []string{"Z37.9", "", "z32.2"} {
		if superbill.ValidDiagnosis(d) {
			t.Errorf("%q should be off the diagnosis list", d)
		}
	}
	for _, p := range []string{"12", "21", "25", "11", "10"} {
		if !superbill.ValidPlaceOfService(p) {
			t.Errorf("%q should be a place of service", p)
		}
	}
	for _, p := range []string{"13", "", "2"} {
		if superbill.ValidPlaceOfService(p) {
			t.Errorf("%q should not be a place of service", p)
		}
	}
	if !superbill.Prenatal.Valid() || superbill.ServiceType("x").Valid() {
		t.Error("service type validity")
	}
}

func TestProcedureCodesComeFromTheRatesFile(t *testing.T) {
	if superbill.ProcedureVisit != procedureVisit || superbill.ProcedureBirth != procedureBirth {
		t.Fatalf("defaults = %q and %q, want %q and %q", superbill.ProcedureVisit, superbill.ProcedureBirth, procedureVisit, procedureBirth)
	}
	got := superbill.SuggestedProcedureCodes
	if len(got) != 5 || got[0] != procedureVisit || got[1] != procedureBirth {
		t.Fatalf("SuggestedProcedureCodes = %v, want five starting with the two defaults", got)
	}
}
