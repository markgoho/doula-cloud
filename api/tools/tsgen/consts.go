package tsgen

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
)

// stringConstants returns the values of the string constants declared with
// type t in its package, in source order. A named string type with none is a
// plain string on the wire as far as the type can say.
func (g *Generator) stringConstants(t reflect.Type) ([]string, error) {
	dir := filepath.Join(g.Root, strings.TrimPrefix(t.PkgPath(), g.ModulePath))
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("%w: read %s: %w", errUnsupported, dir, err)
	}
	var values []string
	for _, entry := range entries {
		name := entry.Name()
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(token.NewFileSet(), filepath.Join(dir, name), nil, 0)
		if err != nil {
			return nil, fmt.Errorf("%w: parse %s: %w", errUnsupported, name, err)
		}
		for _, decl := range file.Decls {
			values = append(values, declaredValues(decl, t.Name())...)
		}
	}
	return values, nil
}

func declaredValues(decl ast.Decl, typeName string) []string {
	general, ok := decl.(*ast.GenDecl)
	if !ok || general.Tok != token.CONST {
		return nil
	}
	var values []string
	for _, spec := range general.Specs {
		value, ok := spec.(*ast.ValueSpec)
		if !ok || len(value.Values) != 1 {
			continue
		}
		kind, ok := value.Type.(*ast.Ident)
		if !ok || kind.Name != typeName {
			continue
		}
		literal, ok := value.Values[0].(*ast.BasicLit)
		if !ok || literal.Kind != token.STRING {
			continue
		}
		if unquoted, err := strconv.Unquote(literal.Value); err == nil {
			values = append(values, unquoted)
		}
	}
	return values
}
