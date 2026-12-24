package reqtest

import (
	"regexp"
	"strings"
)

var idsAndTimes = regexp.MustCompile(`(?i)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})|"revision":"\d+"`)

// WithoutIDsAndTimes is text with its ids, timestamps and row revisions
// removed.
func WithoutIDsAndTimes(text string) string {
	return idsAndTimes.ReplaceAllString(text, "")
}

// NumbersIn returns the numbers text holds outside what WithoutIDsAndTimes
// removes, where a short run of digits turns up by chance.
func NumbersIn(text string, numbers ...string) []string {
	rest := WithoutIDsAndTimes(text)
	var found []string
	for _, number := range numbers {
		if strings.Contains(rest, number) {
			found = append(found, number)
		}
	}
	return found
}
