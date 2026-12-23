package payerrates_test

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

const internalImport = "doula-cloud/api/internal/"

// claimsPackages are read whole. Any other file under api/internal is read
// when it imports one of them, so a new package that acts on a claims fact is
// read without being named here.
var claimsPackages = []string{
	"billingneeds", "claim", "claimcharge", "claimmoney", "clearinghouse", "payerenrollment", "payerrates", "programenrollment",
}

// alsoClaims decide a claims fact and import no claims package.
var alsoClaims = []string{"visit/type.go", "visit/place.go"}

// notClaims import a claims package and decide nothing about a Claim.
var notClaims = map[string]string{
	"activityfeed": "the feed asks who may read a Claim so as to fold its entries; no payer's claim rule applies to it",
	"superbill":    "a Superbill goes to the Client, who sends it to an insurer; no payer's claim rule applies to it",
}

var (
	codeShaped = regexp.MustCompile(`^[A-Z0-9][A-Z0-9.]{0,10}$`)
	hasDigit   = regexp.MustCompile(`\d`)
	oneLetter  = regexp.MustCompile(`^[A-Z]$`)
	inSQL      = regexp.MustCompile(`\b(?:SELECT|INSERT|UPDATE|DELETE|WHERE|JOIN|INTERVAL|interval)\b`)
	sqlValue   = regexp.MustCompile(`'([A-Z0-9]*\d[A-Z0-9.]*)'|(?:^|[\s(])(\d{2,})\b|interval '([^']+)'`)
	refusal    = regexp.MustCompile(`^(?:[Cc]ode|[Rr]eason|[Mm]sg|err)[A-Z]`)
)

// claimsAnchors is every value the claims code holds and every refusal it can
// give, as package.declaration=value and package.name.
func claimsAnchors(t *testing.T, root string) map[string]bool {
	t.Helper()
	found := map[string]bool{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		relative, _ := filepath.Rel(root, path)
		relative = filepath.ToSlash(relative)
		source, err := os.ReadFile(path) // #nosec G304 G122 -- walks this repository's own source
		if err != nil {
			return fmt.Errorf("read %s: %w", relative, err)
		}
		maps.Copy(found, anchorsIn(t, relative, source))
		return nil
	})
	if err != nil {
		t.Fatalf("read the claims code: %v", err)
	}
	return found
}

func anchorsIn(t *testing.T, relative string, source []byte) map[string]bool {
	t.Helper()
	file, err := parser.ParseFile(token.NewFileSet(), relative, source, 0)
	if err != nil {
		t.Fatalf("parse %s: %v", relative, err)
	}
	found := map[string]bool{}
	pkg := filepath.ToSlash(filepath.Dir(relative))
	if !readsClaims(relative, pkg, file) {
		return found
	}
	for _, decl := range file.Decls {
		switch d := decl.(type) {
		case *ast.FuncDecl:
			collect(found, pkg+"."+d.Name.Name, d.Body, false)
		case *ast.GenDecl:
			for _, spec := range d.Specs {
				values, ok := spec.(*ast.ValueSpec)
				if !ok {
					continue
				}
				for at, name := range values.Names {
					if refusal.MatchString(name.Name) {
						found[pkg+"."+name.Name] = true
					}
					if at < len(values.Values) {
						collect(found, pkg+"."+name.Name, values.Values[at], true)
					}
				}
			}
		}
	}
	return found
}

func readsClaims(relative, pkg string, file *ast.File) bool {
	if notClaims[pkg] != "" {
		return false
	}
	if slices.Contains(claimsPackages, pkg) || slices.Contains(alsoClaims, relative) {
		return true
	}
	return slices.ContainsFunc(file.Imports, func(i *ast.ImportSpec) bool {
		imported, _ := strconv.Unquote(i.Path.Value)
		return slices.Contains(claimsPackages, strings.TrimPrefix(imported, internalImport))
	})
}

// collect leaves out a bare 0 or 1 inside a function, which counts and
// compares everywhere, and keeps one given to a named field or a constant.
func collect(found map[string]bool, name string, in ast.Node, isValue bool) {
	named := map[ast.Expr]bool{}
	if root, ok := in.(ast.Expr); ok && isValue {
		named[root] = true
	}
	ast.Inspect(in, func(node ast.Node) bool {
		switch n := node.(type) {
		case *ast.KeyValueExpr:
			if _, isField := n.Key.(*ast.Ident); isField {
				named[n.Value] = true
			}
		case *ast.CallExpr:
			if called, isMethod := n.Fun.(*ast.SelectorExpr); isMethod && called.Sel.Name == "AddDate" {
				for _, argument := range n.Args {
					if literal, ok := argument.(*ast.BasicLit); ok && literal.Value != "0" {
						named[argument] = true
					}
				}
			}
		case *ast.BasicLit:
			if n.Kind == token.INT || n.Kind == token.FLOAT {
				if (n.Value != "0" && n.Value != "1") || named[n] {
					found[name+"="+n.Value] = true
				}
			}
			if n.Kind == token.STRING {
				text, _ := strconv.Unquote(n.Value)
				if (codeShaped.MatchString(text) && hasDigit.MatchString(text)) || oneLetter.MatchString(text) {
					found[name+"="+text] = true
				}
				if inSQL.MatchString(text) {
					for _, match := range sqlValue.FindAllStringSubmatch(text, -1) {
						found[name+"=sql "+match[1]+match[2]+match[3]] = true
					}
				}
			}
		}
		return true
	})
}
