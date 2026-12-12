package client

import (
	"strings"
	"unicode"
)

// normalizePhone returns E.164 for a number it can read and anything else as
// typed, trimmed: refusing a number a doula wrote down would be an error she
// cannot fix.
func normalizePhone(typed string) string {
	typed = strings.TrimSpace(typed)
	if typed == "" {
		return ""
	}
	var digits strings.Builder
	for _, r := range typed {
		switch {
		case isASCIIDigit(r):
			digits.WriteRune(r)
		case unicode.IsSpace(r), strings.ContainsRune("()-.+", r):
		default:
			return typed
		}
	}
	d := digits.String()
	switch {
	case strings.HasPrefix(typed, "+"):
		if len(d) >= 8 && len(d) <= 15 {
			return "+" + d
		}
	case len(d) == 10:
		return "+1" + d
	case len(d) == 11 && d[0] == '1':
		return "+" + d
	}
	return typed
}

func phoneKey(phone string) string {
	var digits strings.Builder
	for _, r := range phone {
		if isASCIIDigit(r) {
			digits.WriteRune(r)
		}
	}
	d := digits.String()
	if len(d) == 11 && d[0] == '1' {
		return d[1:]
	}
	return d
}

func isASCIIDigit(r rune) bool {
	return r >= '0' && r <= '9'
}
