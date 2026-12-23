package practicetimezone_test

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"io/fs"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The lint rule in api/.golangci.yml refuses converting an instant into a
// zone. This refuses the other hand-written day, the one a lint rule cannot
// match: a day read off the clock or off a UTC instant with no zone at all.
// A day that is UTC on purpose says so with practicetimezone.DayOf(at,
// time.UTC), or carries utcDayMarker where the package cannot import that.
const utcDayMarker = "utcday:ignore"

// A timestamptz column cast straight to a date takes the day in the database
// session's zone. Such a column's name ends _at, _since or _after.
var sessionZoneDay = regexp.MustCompile(`(?i)\b\w+_(?:at|since|after)\b\)*\s*::\s*date\b`)

var dayLayouts = []string{"time.DateOnly", "dateLayout", "dayLayout", "paidOnLayout", `"2006-01-02"`}

func utcDays(fset *token.FileSet, file *ast.File) []int {
	marked := map[int]bool{}
	for _, group := range file.Comments {
		for _, c := range group.List {
			if strings.Contains(c.Text, utcDayMarker) {
				marked[fset.Position(c.Pos()).Line] = true
			}
		}
	}
	var lines []int
	ast.Inspect(file, func(n ast.Node) bool {
		if lit, ok := n.(*ast.BasicLit); ok && lit.Kind == token.STRING {
			for _, at := range sessionZoneDay.FindAllStringIndex(lit.Value, -1) {
				line := fset.Position(lit.Pos()).Line + strings.Count(lit.Value[:at[0]], "\n")
				if !marked[line] {
					lines = append(lines, line)
				}
			}
		}
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		method, ok := call.Fun.(*ast.SelectorExpr)
		if !ok {
			return true
		}
		isDayFormat := method.Sel.Name == "Format" && len(call.Args) == 1 && slices.Contains(dayLayouts, types.ExprString(call.Args[0]))
		if !isDayFormat && method.Sel.Name != "Date" {
			return true
		}
		receiver := types.ExprString(method.X)
		if strings.Contains(receiver, "clock.Now(") || strings.Contains(receiver, ".UTC()") {
			if line := fset.Position(method.Sel.Pos()).Line; !marked[line] {
				lines = append(lines, line)
			}
		}
		return true
	})
	return lines
}

func TestNoDayIsReadWithoutThePracticesZone(t *testing.T) {
	const api = "../.."
	fset := token.NewFileSet()
	files := 0
	err := filepath.WalkDir(api, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		file, err := parser.ParseFile(fset, path, nil, parser.ParseComments)
		if err != nil {
			return fmt.Errorf("parse %s: %w", path, err)
		}
		files++
		for _, line := range utcDays(fset, file) {
			t.Errorf("%s:%s reads a day with no zone: use practicetimezone.Today, On or DayOf (ADR-0036), or add %q and the reason",
				strings.TrimPrefix(path, api+"/"), strconv.Itoa(line), utcDayMarker)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if files == 0 {
		t.Fatal("read no source")
	}
}

func TestUTCDaysFindsAPlantedCopy(t *testing.T) {
	const planted = `package p

func f() {
	_ = clock.Now(ctx).UTC().Format(time.DateOnly)
	_ = clock.Now(ctx).Format(dateLayout)
	_, _, _ = at.UTC().Date()
	_ = v.Effective <= at.UTC().Format(time.DateOnly) // ` + utcDayMarker + `: a Platform day
	_ = at.UTC().Format(time.RFC3339)
	_ = day.Format(time.DateOnly)
	_ = ` + "`" + `SELECT 1,
		COALESCE(p.paid_on, p.received_at::date)` + "`" + `
	_ = "SELECT (p.received_at AT TIME ZONE $2)::date, $1::timestamptz"
}
`
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "planted.go", planted, parser.ParseComments)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := utcDays(fset, file), []int{4, 5, 6, 11}; !slices.Equal(got, want) {
		t.Fatalf("lines = %v, want %v", got, want)
	}
}
