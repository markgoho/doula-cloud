package main

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path"
	"path/filepath"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

const modulePath = "doula-cloud/api/"

var (
	omitemptyReason = regexp.MustCompile(`omitempty: \S`)
	majorVersion    = regexp.MustCompile(`/v\d+$`)
)

// TestNoOmitemptyOnAFieldThatCanEncodeAsAnEmptyObject reads every production
// Go file under api/. Under encoding/json/v2 `omitempty` drops a value that
// encodes as {}, so a struct that is there and has nothing set in it reads as
// missing (#3701, #3712). `omitzero` drops only the nil one.
func TestNoOmitemptyOnAFieldThatCanEncodeAsAnEmptyObject(t *testing.T) {
	src := goSource{}
	err := filepath.WalkDir(".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && name == "tools" {
			return filepath.SkipDir
		}
		if d.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			return nil
		}
		return src.add(name, nil)
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, at := range src.omitemptyObjects() {
		t.Errorf("%s: `omitempty` drops this field when its value encodes as {}, so a value that is there reads as missing: use `omitzero`, or say why on the line as `// omitempty: <reason>` (docs/api-design.md)", at)
	}
}

func TestOmitemptyObjects_FindsEachFormAndNoOther(t *testing.T) {
	src := goSource{}
	files := map[string]string{
		"internal/a/a.go": `package a

import (
	"encoding/json/jsontext"
	"time"

	"doula-cloud/api/internal/b"
	named "doula-cloud/api/internal/b"
)

type Inner struct{ X int }
type Word string

type T struct {
	Pointer   *Inner         ` + "`json:\"p,omitempty\"`" + `
	Value     jsontext.Value ` + "`json:\"v,omitempty\"`" + `
	Any       any            ` + "`json:\"a,omitempty\"`" + `
	Elsewhere *b.Struct      ` + "`json:\"e,omitempty\"`" + `
	Renamed   named.Alias    ` + "`json:\"r,omitempty\"`" + `
	Literal   struct{ Y int } ` + "`json:\"l,omitempty\"`" + `
	Outside   *time.Time     ` + "`json:\"o,omitempty\"`" + `
	Generic   *b.Of[string]  ` + "`json:\"g,omitempty\"`" + `

	Reasoned *Inner            ` + "`json:\"x1,omitempty\"` // omitempty: an empty one means none" + `
	Zero     *Inner            ` + "`json:\"x2,omitzero\"`" + `
	Text     Word              ` + "`json:\"x3,omitempty\"`" + `
	Count    *int              ` + "`json:\"x4,omitempty\"`" + `
	List     []Inner           ` + "`json:\"x5,omitempty\"`" + `
	Map      map[string]string ` + "`json:\"x6,omitempty\"`" + `
	Kind     b.Kind            ` + "`json:\"x7,omitempty\"`" + `
	Untagged *Inner
}
`,
		"internal/b/b.go": `package b

type Struct struct{ X int }
type Alias = Struct
type Kind string
type Of[V any] struct{ V V }
`,
	}
	for name, text := range files {
		if err := src.add(name, text); err != nil {
			t.Fatal(err)
		}
	}
	const firstField = 15
	got := src.omitemptyObjects()
	if len(got) != 8 {
		t.Fatalf("found %d fields, want 8: %v", len(got), got)
	}
	for i, at := range got {
		if want := fmt.Sprintf("internal/a/a.go:%d", firstField+i); !strings.HasPrefix(at, want+":") {
			t.Errorf("field %d is at %s, want %s", i, at, want)
		}
	}
}

type declared struct {
	file *ast.File
	expr ast.Expr
}

// goSource is the type declarations of each package, by directory and name.
type goSource struct {
	fset  token.FileSet
	files []sourceFile
	types map[string]map[string]declared
}

type sourceFile struct {
	dir  string
	file *ast.File
}

func (s *goSource) add(name string, text any) error {
	file, err := parser.ParseFile(&s.fset, name, text, parser.ParseComments|parser.SkipObjectResolution)
	if err != nil {
		return fmt.Errorf("parse %s: %w", name, err)
	}
	dir := path.Dir(filepath.ToSlash(name))
	s.files = append(s.files, sourceFile{dir: dir, file: file})
	if s.types == nil {
		s.types = map[string]map[string]declared{}
	}
	if s.types[dir] == nil {
		s.types[dir] = map[string]declared{}
	}
	for _, decl := range file.Decls {
		gen, ok := decl.(*ast.GenDecl)
		if !ok {
			continue
		}
		for _, spec := range gen.Specs {
			if typ, ok := spec.(*ast.TypeSpec); ok {
				s.types[dir][typ.Name.Name] = declared{file: file, expr: typ.Type}
			}
		}
	}
	return nil
}

// omitemptyObjects is where each field is that takes `omitempty`, gives no
// reason for it, and can encode as {}.
func (s *goSource) omitemptyObjects() []string {
	var found []string
	for _, f := range s.files {
		ast.Inspect(f.file, func(n ast.Node) bool {
			field, ok := n.(*ast.Field)
			if !ok || field.Tag == nil {
				return true
			}
			raw, _ := strconv.Unquote(field.Tag.Value)
			_, options, _ := strings.Cut(reflect.StructTag(raw).Get("json"), ",")
			isReasoned := omitemptyReason.MatchString(field.Comment.Text())
			if strings.Contains(options, "omitempty") && !isReasoned && s.isObject(f.dir, f.file, field.Type) {
				found = append(found, s.fset.Position(field.Pos()).String())
			}
			return true
		})
	}
	return found
}

// isObject says whether expr is a struct, an interface or a raw JSON value,
// or a pointer to one. A type from outside the module is taken for one.
func (s *goSource) isObject(dir string, file *ast.File, expr ast.Expr) bool {
	switch v := expr.(type) {
	case *ast.StructType, *ast.InterfaceType:
		return true
	case *ast.StarExpr:
		return s.isObject(dir, file, v.X)
	case *ast.IndexExpr:
		return s.isObject(dir, file, v.X)
	case *ast.Ident:
		if in, ok := s.types[dir][v.Name]; ok {
			return s.isObject(dir, in.file, in.expr)
		}
		return v.Name == "any"
	case *ast.SelectorExpr:
		from := importedAs(file, v.X.(*ast.Ident).Name)
		local, isLocal := strings.CutPrefix(from, modulePath)
		return !isLocal || s.isObject(local, file, v.Sel)
	}
	return false
}

func importedAs(file *ast.File, name string) string {
	for _, spec := range file.Imports {
		from, _ := strconv.Unquote(spec.Path.Value)
		if spec.Name != nil && spec.Name.Name == name {
			return from
		}
		if spec.Name == nil && path.Base(majorVersion.ReplaceAllString(from, "")) == name {
			return from
		}
	}
	return ""
}
