package tsgen_test

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"doula-cloud/api/tools/tsgen"
	"doula-cloud/api/tools/tsgen/tsgenfixture"
)

const (
	moduleRoot = "../.."
	thingsPath = "/api/things"
)

const wantEverything = `
export interface TsgenfixtureEverything {
	at: string;
	deep?: number;
	id: string;
	name: string;
	maybe: string | null;
	skipped?: string;
	zero?: string;
	rows: TsgenfixtureRow[];
	pointers?: (TsgenfixtureRow | null)[];
	emitted: string[] | null;
	byName: Record<string, TsgenfixtureMood>;
	anon: { A: number };
	empty: {};
	blob: string;
	any: unknown;
	count: string;
	mood: TsgenfixtureMood;
	plain: string;
	union: (TsgenfixtureMood | null)[];
	'a-b': string;
	NoTag: boolean;
	kept: number;
	flag: boolean;
	byId: Record<string, number>;
}

export type TsgenfixtureMood = 'calm' | 'awake';

export interface TsgenfixtureRow {
	cells: number[];
}
`

func generate(root string, types ...reflect.Type) (string, error) {
	generator := tsgen.Generator{ModulePath: tsgen.ModulePath, Root: root}
	out, err := generator.Generate(types...)
	if err != nil {
		return "", fmt.Errorf("generate: %w", err)
	}
	return out, nil
}

func TestGenerate_ReadsEveryShapeTheWayJSONEncodesIt(t *testing.T) {
	got, err := generate(moduleRoot, reflect.TypeFor[tsgenfixture.Everything]())
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasSuffix(got, wantEverything) {
		t.Errorf("generated:\n%s\nwant it to end with:\n%s", got, wantEverything)
	}
}

func TestGenerate_RefusesWhatItCannotRead(t *testing.T) {
	for name, c := range map[string]struct {
		root string
		typ  reflect.Type
		want string
	}{
		"a type that encodes itself": {moduleRoot, reflect.TypeFor[tsgenfixture.WithMarshaler](), "encodes itself"},
		"a channel":                  {moduleRoot, reflect.TypeFor[tsgenfixture.WithChannel](), "cannot carry"},
		"a map key":                  {moduleRoot, reflect.TypeFor[tsgenfixture.WithKey](), "map key"},
		"a format":                   {moduleRoot, reflect.TypeFor[tsgenfixture.WithFormat](), "format"},
		"a repeated name":            {moduleRoot, reflect.TypeFor[tsgenfixture.Twice](), "twice"},
		"a generic instance":         {moduleRoot, reflect.TypeFor[tsgenfixture.WithBox](), "generic"},
		"a missing source directory": {"nowhere", reflect.TypeFor[tsgenfixture.Mood](), "read"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := generate(c.root, c.typ)
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("err = %v, want one naming %q", err, c.want)
			}
		})
	}
}

func TestRender_NamesTheBodyEachRouteAnswersWith(t *testing.T) {
	routes := []tsgen.Route{
		{Method: "PUT", Path: "/api/things/{id}", Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Row](), reflect.TypeFor[tsgenfixture.Mood]()}},
		{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Mood]()}},
		{Method: http.MethodGet, Path: "/api/untyped"},
	}
	got, err := tsgen.Render(moduleRoot, routes)
	if err != nil {
		t.Fatal(err)
	}
	const want = `
export interface BffRoutes {
	'GET /api/things': TsgenfixtureMood;
	'PUT /api/things/{id}': TsgenfixtureRow;
}
`
	if !strings.HasSuffix(got, want) {
		t.Errorf("generated:\n%s\nwant it to end with:\n%s", got, want)
	}
	if !strings.Contains(got, "export type TsgenfixtureMood = ") {
		t.Errorf("a body a route also sends is not declared:\n%s", got)
	}
}

func TestRender_ReadsARouteRegisteredTwiceOnce(t *testing.T) {
	route := tsgen.Route{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Mood]()}}
	got, err := tsgen.Render(moduleRoot, []tsgen.Route{route, route})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Count(got, "'GET /api/things'") != 1 {
		t.Errorf("a route registered through both tables is listed twice:\n%s", got)
	}
}

func TestRender_RefusesARouteThatDeclaresTwoBodies(t *testing.T) {
	_, err := tsgen.Render(moduleRoot, []tsgen.Route{
		{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Mood]()}},
		{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Row]()}},
	})
	if err == nil || !strings.Contains(err.Error(), "GET /api/things") {
		t.Errorf("err = %v, want one naming the route", err)
	}
}

func TestRender_NamesTheRouteWhoseBodyItCannotRead(t *testing.T) {
	_, err := tsgen.Render(moduleRoot, []tsgen.Route{
		{Method: http.MethodGet, Path: "/api/broken", Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.WithChannel]()}},
	})
	if err == nil || !strings.Contains(err.Error(), "GET /api/broken") {
		t.Errorf("err = %v, want one naming the route", err)
	}
}
