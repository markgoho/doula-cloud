package apierr_test

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"maps"
	"slices"
	"sort"
	"strings"
	"testing"
	"unicode"
	"unicode/utf8"
)

// The gate below is #1884's: APIError.Message is the sentence a person
// reads. The app prints an untargeted refusal's message in an error
// summary as it is (app/src/lib/formErrors.ts's targetedErrors), and a
// program reads `code`, never the prose (docs/api-design.md section 7
// rule 3), so a message has one reader, the person at the screen. Rule 4
// of that section holds it to the Voice section of docs/design/brief.md.

// thirdPersonPronouns are the words the Voice section's rule 1 keeps off
// every screen. A message that names a person names them by the domain
// noun, or says "you" to the reader.
var thirdPersonPronouns = []string{"she", "her", "hers", "herself", "he", "him", "his", "himself"}

// TestMessagesUseNoThirdPersonPronoun fails the build on a message or a Details
// value that says "she", "her" or another third-person pronoun about anyone.
func TestMessagesUseNoThirdPersonPronoun(t *testing.T) {
	offenses := runDetailGate(t, pronounOffenses)
	if len(offenses) > 0 {
		sort.Strings(offenses)
		t.Fatalf("an APIError message or Details value uses a third-person pronoun (docs/design/brief.md, Voice rule 1):\n%s",
			strings.Join(offenses, "\n"))
	}
}

// TestMessagesOpenWithACapital fails the build on a message in the
// engineer form ("contract not found"): a message is a sentence.
func TestMessagesOpenWithACapital(t *testing.T) {
	offenders := runDetailGate(t, lowercaseOpeners)
	if len(offenders) > 0 {
		sort.Strings(offenders)
		t.Fatalf("an APIError message opens in lowercase. It is the sentence a person reads (docs/api-design.md section 7 rule 4): open it with a capital.\n%s",
			strings.Join(offenders, "\n"))
	}
}

// messageTexts returns every message the gate can read in file, keyed by
// its position: the message argument of apierr.WriteError, apierr.Write,
// apierr.WriteFieldError, apierr.WriteRateLimited, apierr.FieldDetails and
// staffauth.EngagementReach. A message is read as a literal, as a
// same-package string constant, as the format string of a fmt.Sprintf
// call, or as the first part of a concatenation. Anything else (a function
// call such as contracts.Transition.Check) is skipped, the same restraint
// stringValue applies; such a message carries its own test beside the code
// that builds it.
func messageTexts(file *ast.File, fset *token.FileSet, rel string, consts map[string]string) map[string]string {
	texts := map[string]string{}
	ast.Inspect(file, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		index := messageIndex(call, file.Name.Name)
		if index < 0 || index >= len(call.Args) {
			return true
		}
		expr := call.Args[index]
		if inner, ok := expr.(*ast.CallExpr); ok && isSprintfCall(inner) && len(inner.Args) > 0 {
			expr = inner.Args[0]
		}
		if text, ok := stringValue(firstPart(expr), consts); ok {
			texts[fmt.Sprintf("%s:%d", rel, fset.Position(expr.Pos()).Line)] = text
		}
		return true
	})
	return texts
}

// engagementReach is the option that carries a 404's message to staffauth.
const engagementReach = "EngagementReach"

// messageIndex is which argument of call is the message a person reads, or
// -1. apierr's own files call Write and WriteError with no package name.
func messageIndex(call *ast.CallExpr, pkg string) int {
	name := apierrCallName(call)
	switch fun := call.Fun.(type) {
	case *ast.Ident:
		if pkg == "apierr" || fun.Name == engagementReach {
			name = fun.Name
		}
	case *ast.SelectorExpr:
		if fun.Sel.Name == engagementReach {
			name = fun.Sel.Name
		}
	}
	switch name {
	case engagementReach:
		return 0
	case "WriteError", "WriteRateLimited", "FieldDetails":
		return 1
	case "Write":
		return 3
	case "WriteFieldError":
		return 4
	}
	return -1
}

// firstPart is the operand a concatenation opens with, and expr itself when
// it is not one.
func firstPart(expr ast.Expr) ast.Expr {
	for {
		sum, ok := expr.(*ast.BinaryExpr)
		if !ok {
			return expr
		}
		expr = sum.X
	}
}

func isSprintfCall(call *ast.CallExpr) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	pkg, ok := sel.X.(*ast.Ident)
	return ok && pkg.Name == "fmt" && sel.Sel.Name == "Sprintf"
}

func pronounOffenses(file *ast.File, fset *token.FileSet, rel string, consts map[string]string, _ bool) []string {
	// A WriteFieldError sentence is a message and a Details value at once,
	// so the same offense is counted one time.
	found := map[string]bool{}
	for _, texts := range []map[string]string{messageTexts(file, fset, rel, consts), detailTexts(file, fset, rel, consts)} {
		for at, text := range texts {
			for _, word := range thirdPersonPronouns {
				if containsWord(text, word) {
					found[fmt.Sprintf("%s: %q contains %q", at, text, word)] = true
				}
			}
		}
	}
	return slices.Collect(maps.Keys(found))
}

func lowercaseOpeners(file *ast.File, fset *token.FileSet, rel string, consts map[string]string, _ bool) []string {
	var offenders []string
	for at, text := range messageTexts(file, fset, rel, consts) {
		if opensInLowercase(text) {
			offenders = append(offenders, fmt.Sprintf("%s: %q", at, text))
		}
	}
	return offenders
}

// opensInLowercase reports whether text's first character is a lowercase
// letter. A message that opens with a format verb ("%s ...") is not
// counted: what it opens with is only known at run time.
func opensInLowercase(text string) bool {
	first, _ := utf8.DecodeRuneInString(strings.TrimSpace(text))
	return unicode.IsLower(first)
}

// TestMessageGateReadsEveryForm is the two gates' own proof: without it a
// pass would look the same as a gate that reads nothing. Each message
// form the gate resolves is here, beside forms it must skip.
func TestMessageGateReadsEveryForm(t *testing.T) {
	const src = `package p

const msgBad = "a contractor does not search where she works"

func f(w W) {
	apierr.WriteError(w, "this client has no email -- add one before invoicing her", 422)
	apierr.Write(w, 409, CodeConflict, msgBad, nil)
	apierr.WriteError(w, fmt.Sprintf("contract cannot be %s", s), 409)
	apierr.WriteFieldError(w, 422, CodeInvalidArgument, "email", "Enter his email address")
	apierr.FieldDetails("name", "Enter a name")
	apierr.WriteError(w, fmt.Sprintf("%s cannot be found", s), 404)
	apierr.WriteError(w, check(s), 409)
	apierr.WriteError(w, "The history of this Practice", 409)
	other.WriteError(w, "skipped, not apierr", 409)
	apierr.WriteRateLimited(w, "too many requests", "ip")
	apierr.WriteError(w, "invalid "+label+" id", 400)
	staffauth.EngagementReach("engagement not found")
	apierr.Write(w, 400, CodeInvalidArgument, "Check the form", map[string]string{"name": "Enter her name"})
	details["name"] = "Enter his name"
}
`
	fset, file, consts := parseSnippet(t, src)

	assertSorted(t, "pronouns", pronounOffenses(file, fset, "p.go", consts, true), []string{
		`p.go:9: "Enter his email address" contains "his"`,
		`p.go:18: "Enter her name" contains "her"`,
		`p.go:19: "Enter his name" contains "his"`,
		`p.go:6: "this client has no email -- add one before invoicing her" contains "her"`,
		`p.go:7: "a contractor does not search where she works" contains "she"`,
	})
	assertSorted(t, "lowercase openers", lowercaseOpeners(file, fset, "p.go", consts, true), []string{
		`p.go:6: "this client has no email -- add one before invoicing her"`,
		`p.go:7: "a contractor does not search where she works"`,
		`p.go:8: "contract cannot be %s"`,
		`p.go:15: "too many requests"`,
		`p.go:16: "invalid "`,
		`p.go:17: "engagement not found"`,
	})
}

// parseSnippet parses src as p.go and reads its string constants, the
// input every gate proof below hands the gate it is proving.
func parseSnippet(t *testing.T, src string) (*token.FileSet, *ast.File, map[string]string) {
	t.Helper()
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "p.go", src, 0)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	consts := map[string]string{}
	collectStringConsts(file, consts)
	return fset, file, consts
}

func assertSorted(t *testing.T, name string, got, want []string) {
	t.Helper()
	sort.Strings(got)
	sort.Strings(want)
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("%s = %q, want %q", name, got, want)
	}
}
