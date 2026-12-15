package clearinghouse_test

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// DoulaCloud sends and reads the clearinghouse's JSON only. It never builds,
// sends, reads or parses raw X12, which would make it a clearinghouse itself
// instead of the Practice's business associate (#3379, spec #3461). This is
// the port-wide bar: it reads every non-test Go file under api/ and reports
// any identifier or string that names X12 or EDI, an X12 segment, an EDI
// content type or a raw-X12 endpoint. Comments are not read, so a comment may
// say what the code does not do.
var x12Shape = regexp.MustCompile(`(?i)x12|edifact|\bedi\b|(?-i:(?:^|[^A-Z])EDI(?:$|[^A-Za-z]))|application/edi|raw-x12|\bISA\*|~ST\*|\bGS\*|~SE\*`)

// allowedX12Literals are the two labels a webhook event gives a payer's
// response; they name which JSON report to fetch and carry no X12.
var allowedX12Literals = map[string]bool{
	"transaction.x12.277": true,
	"transaction.x12.835": true,
}

func x12Problems(fset *token.FileSet, file *ast.File) []string {
	var problems []string
	ast.Inspect(file, func(n ast.Node) bool {
		switch v := n.(type) {
		case *ast.Ident:
			if x12Shape.MatchString(v.Name) {
				problems = append(problems, fmt.Sprintf("%s: identifier %s", fset.Position(v.Pos()), v.Name))
			}
		case *ast.BasicLit:
			if v.Kind != token.STRING {
				return true
			}
			text, err := strconv.Unquote(v.Value)
			if err != nil {
				text = v.Value
			}
			if x12Shape.MatchString(text) && !allowedX12Literals[text] {
				problems = append(problems, fmt.Sprintf("%s: string %s", fset.Position(v.Pos()), v.Value))
			}
		}
		return true
	})
	return problems
}

func TestNoRawX12InTheAPI(t *testing.T) {
	var problems []string
	// jscpd:ignore-start -- the walk over production Go files, as apierr's usage test makes it; a _test.go helper cannot be imported across packages
	err := filepath.WalkDir("../..", func(path string, d fs.DirEntry, err error) error {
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
		problems = append(problems, x12Problems(fset, file)...)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(problems) != 0 {
		t.Errorf("raw X12 is built, sent, read or parsed in the API (#3379); remove it:\n%s", strings.Join(problems, "\n"))
	}
}

func TestNoRawX12_CatchesWhatItIsFor(t *testing.T) {
	const bad = `package p

import "net/http"

type Client interface {
	SubmitRawX12(body []byte) error
	ParseEDI(body []byte) error
}

func send() { _, _ = http.Post("https://example.test/eligibility/v3/raw-x12", "application/edi-x12", nil) }

const segment = "ISA*00*          *00*"
const label = "transaction.x12.277"
const fine = "transaction.processed"
`
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "p.go", bad, parser.SkipObjectResolution)
	if err != nil {
		t.Fatal(err)
	}
	problems := strings.Join(x12Problems(fset, file), "\n")
	for _, want := range []string{"SubmitRawX12", "ParseEDI", "raw-x12", "application/edi-x12", "ISA*00"} {
		if !strings.Contains(problems, want) {
			t.Errorf("the guard missed %q in:\n%s", want, problems)
		}
	}
	for _, not := range []string{"transaction.processed"} {
		if strings.Contains(problems, not) {
			t.Errorf("the guard flagged %q, which names no X12:\n%s", not, problems)
		}
	}
	if strings.Count(problems, "\n")+1 != 5 {
		t.Errorf("want exactly the five violations, got:\n%s", problems)
	}
}
