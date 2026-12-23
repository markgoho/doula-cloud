package npiregistry_test

import (
	"testing"

	"doula-cloud/api/internal/npiregistry"
)

func TestIsNamed(t *testing.T) {
	organization := npiregistry.Entry{Kind: npiregistry.Organization, Name: "ROOTED BIRTH & POSTPARTUM, L.L.C.", OtherNames: []string{"MAYA'S DOULAS"}}
	person := npiregistry.Entry{Kind: npiregistry.Individual, Name: "MAYA CHEN"}
	for _, c := range []struct {
		entry npiregistry.Entry
		name  string
		want  bool
	}{
		{organization, "Rooted Birth and Postpartum", true},
		{organization, "The Rooted Birth & Postpartum LLC", true},
		{organization, "Maya’s Doulas", true},
		{organization, "Rooted Birth", false},
		{organization, "St. Mary Hospital", false},
		{organization, "LLC", false},
		{person, "maya chen", true},
		{person, "Chen, Maya", true},
		{person, "Maya Chen Doula Care LLC", true},
		{person, "Maya Ochieng", false},
		{npiregistry.Entry{Kind: npiregistry.Individual}, "Maya Chen", false},
		{npiregistry.Entry{Kind: npiregistry.Organization}, "Maya Chen", false},
	} {
		if got := c.entry.IsNamed(c.name); got != c.want {
			t.Errorf("%q against %q = %v, want %v", c.name, c.entry.Name, got, c.want)
		}
	}
}
