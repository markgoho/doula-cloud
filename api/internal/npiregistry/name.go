package npiregistry

import (
	"slices"
	"strings"
	"unicode"
)

// ignoredWords carry no identity: how a business is formed, and joining words.
var ignoredWords = []string{
	"LLC", "PLLC", "INC", "INCORPORATED", "CORP", "CORPORATION", "CO", "COMPANY", "LTD", "LIMITED", "LP", "LLP", "PC", "PA",
	"THE", "AND", "OF",
}

// IsNamed reports whether the entry could be the one a business calls name.
// Case, punctuation and the form of the business are ignored. A person's entry
// is theirs when both their names are in it: "Maya Chen Doula Care LLC" is
// MAYA CHEN.
func (e Entry) IsNamed(name string) bool {
	ours := words(name)
	if len(ours) == 0 {
		return false
	}
	if e.Kind == Individual {
		theirs := words(e.Name)
		return len(theirs) > 0 && !slices.ContainsFunc(theirs, func(w string) bool { return !slices.Contains(ours, w) })
	}
	return slices.ContainsFunc(append([]string{e.Name}, e.OtherNames...), func(theirs string) bool {
		return slices.Equal(ours, words(theirs))
	})
}

func words(name string) []string {
	bare := strings.NewReplacer("'", "", "’", "", ".", "").Replace(strings.ToUpper(name))
	all := strings.FieldsFunc(bare, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	return slices.DeleteFunc(all, func(w string) bool { return slices.Contains(ignoredWords, w) })
}
