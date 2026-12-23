package tsgen

import (
	"fmt"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
)

// ModulePath is the Go module the types live in.
const ModulePath = "doula-cloud/api/"

// OutputPath is where the generated module lives, from the api/ directory
// (root "."), or from a package directory two levels down in a test.
func OutputPath(root string) string {
	return filepath.Join(root, "..", "app", "src", "lib", "bff.generated.ts")
}

// Route is one mounted route and the bodies its handler declares it encodes:
// Responses[0] is what the route answers with, the rest are other bodies it
// sends under another status.
type Route struct {
	Method    string
	Path      string
	Responses []reflect.Type
}

// Key is the route as the app names it: `GET /api/practices/{practiceId}/claim-payments`.
func (r Route) Key() string {
	return r.Method + " " + r.Path
}

// Render is the generated module's source for routes, read from the Go source
// under root. A route that declares no response is not in it: the module holds
// what the route table says, and the table says it only for a handler that
// declared its type.
func Render(root string, routes []Route, unions ...Union) (string, error) {
	return RenderFor(root, routes, AppTarget(unions, nil))
}

// AppTarget is the app's module: the unions it narrows on, and what each named
// interface type of values holds.
func AppTarget(unions []Union, values map[reflect.Type]string) Target {
	return Target{Command: "go test -run TestResponses_AreCurrent -update-bff-types .", Where: "api/", Unions: unions, Values: values}
}

// Target is the module a set of routes is written to: what writes it again, and
// whether its type names drop their package's.
type Target struct {
	Unions     []Union
	Names      map[reflect.Type]string
	Values     map[reflect.Type]string
	Strings    map[string][]string
	Command    string
	Where      string
	Unprefixed bool
}

// RenderFor is Render for a module other than the app's.
func RenderFor(root string, routes []Route, target Target) (string, error) {
	declared, err := typed(routes)
	if err != nil {
		return "", err
	}
	generator := Generator{ModulePath: ModulePath, Root: root, Command: target.Command, Where: target.Where, Unprefixed: target.Unprefixed, Unions: target.Unions, Names: target.Names, Values: target.Values, Strings: target.Strings}
	return generator.GenerateRoutes(declared)
}

// OpsOutputPath is where doula-ops's generated module lives, from the api/
// directory (root ".") or from a package directory below it.
func OpsOutputPath(root string) string {
	return filepath.Join(root, "..", "ops", "src", "lib", "bff.generated.ts")
}

func typed(routes []Route) ([]Route, error) {
	var out []Route
	seen := map[string][]reflect.Type{}
	for _, route := range routes {
		if len(route.Responses) == 0 {
			continue
		}
		if earlier, again := seen[route.Key()]; again {
			if !slices.Equal(earlier, route.Responses) {
				return nil, fmt.Errorf("%w: %s declares %v and %v", errUnsupported, route.Key(), earlier, route.Responses)
			}
			continue
		}
		seen[route.Key()] = route.Responses
		out = append(out, route)
	}
	slices.SortFunc(out, func(a, b Route) int { return strings.Compare(a.Key(), b.Key()) })
	return out, nil
}
