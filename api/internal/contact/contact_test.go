package contact

import "testing"

const (
	sevenDigits   = "555 0144"
	withExtension = "585 555 0144 ext 3"
)

func TestNormalizePhone(t *testing.T) {
	cases := map[string]string{
		"":                  "",
		"  585 555 0144 ":   "+15855550144",
		"(585) 555-0144":    "+15855550144",
		"1-585-555-0144":    "+15855550144",
		"+44 20 7946 0958":  "+442079460958",
		"+1234567":          "+1234567",
		sevenDigits:         sevenDigits,
		withExtension:       withExtension,
		"+1234567890123456": "+1234567890123456",
	}
	for typed, want := range cases {
		if got := NormalizePhone(typed); got != want {
			t.Errorf("NormalizePhone(%q) = %q, want %q", typed, got, want)
		}
	}
}

func TestPhone(t *testing.T) {
	for _, ok := range []string{"585 555 0144", "15855550144", "+44 20 7946 0958", "+12345678"} {
		if !Phone(ok) {
			t.Errorf("Phone(%q) = false, want true", ok)
		}
	}
	for _, bad := range []string{"", sevenDigits, withExtension, "+1234567", "25855550144", "call me"} {
		if Phone(bad) {
			t.Errorf("Phone(%q) = true, want false", bad)
		}
	}
}

func TestEmail(t *testing.T) {
	for _, ok := range []string{"name@example.com", "a.b+c@mail.example.org"} {
		if !Email(ok) {
			t.Errorf("Email(%q) = false, want true", ok)
		}
	}
	for _, bad := range []string{
		"", "sarah@", "sarah", "@example.com", "sarah@example", "sarah@.example.com",
		"sarah@example.com.", "Sarah <sarah@example.com>", "a b@example.com",
		"sarah@example.com,b@example.com", "sarah\x00@example.com", "\"a\"@example.com", "sarah\xff@example.com",
	} {
		if Email(bad) {
			t.Errorf("Email(%q) = true, want false", bad)
		}
	}
}
