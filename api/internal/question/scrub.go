package question

import "regexp"

var (
	emailPattern = regexp.MustCompile(`[^\s@<>()\[\],;:"]+@[^\s@<>()\[\],;:"]+\.[^\s@<>()\[\],;:"]*[\pL\pN]`)
	// Nine or more digits, with or without the marks people put between them.
	// Ten digits, and eleven that start with 1, are read as a phone number.
	digitsPattern = regexp.MustCompile(`\+?\(?\p{Nd}(?:[ \x{00A0}.()_\x{2010}-\x{2015}-]{0,3}\p{Nd}){8,}`)
	notDigit      = regexp.MustCompile(`\P{Nd}+`)
	phoneDigits   = regexp.MustCompile(`^1?\p{Nd}{10}$`)
)

// scrub takes email addresses, phone numbers and long numbers out of a
// question, before a model or the database sees it. A name or an address
// can't be found reliably, and nothing here claims to.
func scrub(words string) string {
	words = emailPattern.ReplaceAllString(words, "[email removed]")
	return digitsPattern.ReplaceAllStringFunc(words, func(found string) string {
		if phoneDigits.MatchString(notDigit.ReplaceAllString(found, "")) {
			return "[phone number removed]"
		}
		return "[number removed]"
	})
}
