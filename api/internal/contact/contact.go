// Package contact is the one rule for what an email address and a phone
// number must look like, shared by a Client's record and a Consultation
// Request (#3618), so a value one accepts the other never refuses.
package contact

import (
	"net/mail"
	"strings"
	"unicode"
	"unicode/utf8"
)

// NormalizePhone returns E.164 for a number Phone accepts and anything else
// as typed, trimmed.
func NormalizePhone(typed string) string {
	normalized, _ := readPhone(typed)
	return normalized
}

// Phone reports whether typed is a number this package can read: ten
// digits, eleven starting with 1, or 8 to 15 after a "+", with spaces and
// ( ) - . between them. Empty is not a phone number; a caller that allows
// none checks for "" first.
func Phone(typed string) bool {
	_, ok := readPhone(typed)
	return ok
}

func readPhone(typed string) (string, bool) {
	typed = strings.TrimSpace(typed)
	var digits strings.Builder
	for _, r := range typed {
		switch {
		case r >= '0' && r <= '9':
			digits.WriteRune(r)
		case unicode.IsSpace(r), strings.ContainsRune("()-.+", r):
		default:
			return typed, false
		}
	}
	d := digits.String()
	switch {
	case strings.HasPrefix(typed, "+"):
		if len(d) >= 8 && len(d) <= 15 {
			return "+" + d, true
		}
	case len(d) == 10:
		return "+1" + d, true
	case len(d) == 11 && d[0] == '1':
		return "+" + d, true
	}
	return typed, false
}

// Email reports whether s is one bare address with a dotted domain. s must
// already be trimmed.
func Email(s string) bool {
	if !utf8.ValidString(s) {
		return false
	}
	for _, r := range s {
		if unicode.IsControl(r) || unicode.IsSpace(r) {
			return false
		}
	}
	if strings.ContainsAny(s, "<>,;\"") {
		return false
	}
	addr, err := mail.ParseAddress(s)
	if err != nil || addr.Address != s {
		return false
	}
	domain := s[strings.LastIndex(s, "@")+1:]
	return strings.Contains(domain, ".") && !strings.HasPrefix(domain, ".") && !strings.HasSuffix(domain, ".")
}
