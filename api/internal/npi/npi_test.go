package npi_test

import (
	"testing"

	"doula-cloud/api/internal/npi"
)

func TestValid(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want bool
	}{
		{"CMS worked example", "1234567893", true},
		{"another well-formed number", "1245319599", true},
		{"a second", "1003000126", true},
		{"wrong check digit", "1234567890", false},
		{"transposed digits", "1234567983", false},
		{"too short", "123456789", false},
		{"too long", "12345678930", false},
		{"empty", "", false},
		{"letters", "123456789A", false},
		{"spaces inside", "1234 67893", false},
		{"leading space", " 1234567893", false},
		{"non-ASCII digits", "１２３４５６７８９３", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := npi.Valid(c.in); got != c.want {
				t.Errorf("Valid(%q) = %v, want %v", c.in, got, c.want)
			}
		})
	}
}

func TestCheckDigit_OfTheNineDigitIdentifier(t *testing.T) {
	if got, ok := npi.CheckDigit("123456789"); !ok || got != 3 {
		t.Errorf("CheckDigit(123456789) = %d, %v; want 3, true", got, ok)
	}
	if _, ok := npi.CheckDigit("12345678"); ok {
		t.Error("CheckDigit accepted eight digits")
	}
}
