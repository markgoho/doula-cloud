package question

import (
	"regexp"
	"strings"
	"unicode"
)

var (
	emailPattern = regexp.MustCompile(`[^\s@<>()\[\],;:"]+@[^\s@<>()\[\],;:"]+\.[^\s@<>()\[\],;:"]*[\pL\pN]`)
	// Nine or more digits, with or without the marks people put between them.
	// Ten digits, and eleven that start with 1, are read as a phone number.
	digitsPattern = regexp.MustCompile(`\+?\(?\p{Nd}(?:[ \x{00A0}.()_\x{2010}-\x{2015}-]{0,3}\p{Nd}){8,}`)
	// Shorter than nine digits, or with slashes, which a date has too.
	phonePattern = regexp.MustCompile(`\b(?:\p{Nd}{3}/)?\p{Nd}{3}[-./]\p{Nd}{4}\b`)
	notDigit     = regexp.MustCompile(`\P{Nd}+`)
	phoneDigits  = regexp.MustCompile(`^1?\p{Nd}{10}$`)
)

// scrub takes email addresses, phone numbers and long numbers out of a
// question, before a model or the database sees it. A name or an address
// can't be found reliably, and nothing here claims to.
func scrub(words string) string {
	words = emailPattern.ReplaceAllString(words, "[email removed]")
	words = digitsPattern.ReplaceAllStringFunc(words, func(found string) string {
		if phoneDigits.MatchString(notDigit.ReplaceAllString(found, "")) {
			return "[phone number removed]"
		}
		return "[number removed]"
	})
	return phonePattern.ReplaceAllString(words, "[phone number removed]")
}

// withoutControls takes out characters nobody types, which Postgres may refuse
// once the models have been paid.
func withoutControls(words string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) && !unicode.IsSpace(r) {
			return -1
		}
		return r
	}, words)
}
