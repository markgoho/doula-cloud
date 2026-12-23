package main

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

const urlName = `[a-z_-]*(?:token|code|secret|signature|sig|key|endpoint|password|credential)`

var (
	credentialName  = regexp.MustCompile(`(?i)^` + urlName + `$`)
	credentialInURL = regexp.MustCompile(`(?i)[?&]` + urlName + `=|/\{` + urlName + `\}`)
)

// urlReaders are the calls that read or write a named part of a URL. A
// header's Get is one too, and is told apart by its receiver.
var urlReaders = map[string]bool{"Get": true, "Has": true, "Set": true, "Add": true, "PathValue": true, "FormValue": true}

// allowedInURLs is every credential the API reads from a URL or writes into
// one, by file, with why it stays, and the names that only look like one. A
// URL is written to the request log (#4012).
var allowedInURLs = map[string][]string{
	// Stedi's name for the position in its own list, in a request we send.
	"internal/clearinghouse/stedi.go": {"pageToken"},
	// A header.
	"internal/clearinghouse/event.go": {"webhook-signature"},
	// The Offer link and its read move in #4012's last change, after #4070,
	// which edits the same files.
	"internal/offer/preaccount.go": {"token", "code"},
	"internal/offer/outbox.go":     {"?token="},
}

// TestNoCredentialIsInAURL reads every production Go file under api/,
// doula-ops included. A handler does not declare its query parameters, so
// the route table cannot answer this.
func TestNoCredentialIsInAURL(t *testing.T) {
	found := map[string]map[string]string{}
	// jscpd:ignore-start -- the walk over production Go files, as apierr's usage test makes it; a _test.go helper cannot be imported across packages
	err := filepath.WalkDir(".", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		// jscpd:ignore-end
		fset := token.NewFileSet()
		file, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
		if err != nil {
			return fmt.Errorf("parse %s: %w", path, err)
		}
		found[filepath.ToSlash(path)] = credentialsInURLs(fset, file)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for path, texts := range found {
		for text, at := range texts {
			if !slices.Contains(allowedInURLs[path], text) {
				t.Errorf("%s: %q puts a credential in a URL, which the request log keeps: send it in a body, or in an emailed link's fragment (docs/api-design.md)", at, text)
			}
		}
	}
	for path, texts := range allowedInURLs {
		for _, text := range texts {
			if found[path][text] == "" {
				t.Errorf("%s: %q is allowed here and is no longer in the code: remove it", path, text)
			}
		}
	}
}

func TestCredentialsInURLs_ReadsEveryForm(t *testing.T) {
	const src = `package p

func f(w W, r R) {
	r.URL.Query().Get("authToken")
	query.Has("accessCode")
	r.PathValue("secret")
	values.Set("endpoint", e)
	link := base + "/accept?token=" + t
	link = "/x?a=1&api_key=" + k
	mux.Handle("GET /api/links/{inviteToken}", h)
	r.Header.Get("X-Signature")
	w.Header().Set("Idempotency-Key", k)
	query.Get("cursor")
	link = base + "/accept#token=" + t
}
`
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "p.go", src, 0)
	if err != nil {
		t.Fatal(err)
	}
	got := credentialsInURLs(fset, file)
	want := []string{"authToken", "accessCode", "secret", "endpoint", "?token=", "&api_key=", "/{inviteToken}"}
	for _, text := range want {
		if got[text] == "" {
			t.Errorf("%q was not found", text)
		}
	}
	if len(got) != len(want) {
		t.Errorf("found %v, want only %q", got, want)
	}
}

func credentialsInURLs(fset *token.FileSet, file *ast.File) map[string]string {
	found := map[string]string{}
	ast.Inspect(file, func(n ast.Node) bool {
		switch v := n.(type) {
		case *ast.CallExpr:
			selector, ok := v.Fun.(*ast.SelectorExpr)
			if !ok || !urlReaders[selector.Sel.Name] || len(v.Args) == 0 || isHeader(selector.X) {
				return true
			}
			if name := literal(v.Args[0]); credentialName.MatchString(name) {
				found[name] = fset.Position(v.Pos()).String()
			}
		case *ast.BasicLit:
			for _, text := range credentialInURL.FindAllString(literal(v), -1) {
				found[text] = fset.Position(v.Pos()).String()
			}
		}
		return true
	})
	return found
}

func literal(expr ast.Expr) string {
	lit, ok := expr.(*ast.BasicLit)
	if !ok || lit.Kind != token.STRING {
		return ""
	}
	text, err := strconv.Unquote(lit.Value)
	if err != nil {
		return ""
	}
	return text
}

func isHeader(expr ast.Expr) bool {
	if call, ok := expr.(*ast.CallExpr); ok {
		expr = call.Fun
	}
	selector, ok := expr.(*ast.SelectorExpr)
	return ok && selector.Sel.Name == "Header"
}
