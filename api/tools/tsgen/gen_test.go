package tsgen_test

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/tools/tsgen"
	"doula-cloud/api/tools/tsgen/tsgenfixture"
	"doula-cloud/api/tools/tsgen/tsgenfixture/other"
)

const (
	moduleRoot = "../.."
	thingsPath = "/api/things"
	otherPath  = "/api/other"
	neverNull  = "never sends null"
)

const wantEverything = `
export interface TsgenfixtureEverything {
	at: string;
	deep?: number;
	id: string;
	name: string;
	maybe?: string;
	skipped?: string;
	zero?: string;
	rows: TsgenfixtureRow[];
	optional?: TsgenfixtureRow[];
	byName: Record<string, TsgenfixtureMood>;
	anon: { A: number };
	empty: {};
	blob: string;
	any?: unknown;
	count: string;
	mood: TsgenfixtureMood;
	plain: string;
	union: TsgenfixtureMood[];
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
		"a repeated name":            {moduleRoot, reflect.TypeFor[tsgenfixture.Twice](), twiceWord},
		"a generic instance":         {moduleRoot, reflect.TypeFor[tsgenfixture.WithBox](), "generic"},
		"a missing source directory": {"nowhere", reflect.TypeFor[tsgenfixture.Mood](), "read"},
		"a pointer field":            {moduleRoot, reflect.TypeFor[tsgenfixture.WithNullPointer](), neverNull},
		"an any field":               {moduleRoot, reflect.TypeFor[tsgenfixture.WithNullValue](), neverNull},
		"a map of the bare any":      {moduleRoot, reflect.TypeFor[tsgenfixture.WithBareAnyMap](), "bare any"},
		"a list of the bare any":     {moduleRoot, reflect.TypeFor[tsgenfixture.WithBareAnyList](), "bare any"},
		"a list of pointers":         {moduleRoot, reflect.TypeFor[tsgenfixture.WithPointerList](), neverNull},
		"a map of pointers":          {moduleRoot, reflect.TypeFor[tsgenfixture.WithPointerMap](), neverNull},
		"the emitnull format":        {moduleRoot, reflect.TypeFor[tsgenfixture.WithEmitNull](), neverNull},
		"a pointer body":             {moduleRoot, reflect.TypeFor[*tsgenfixture.Row](), neverNull},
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
	const wantAlso = "export interface BffAlsoBodies {\n\t'PUT /api/things/{id}': TsgenfixtureMood;\n}\n"
	if !strings.Contains(got, wantAlso) {
		t.Errorf("the bodies a route also sends are not named by route:\n%s", got)
	}
}

func TestRender_WritesARouteWithNoBodyAsVoidAndADownloadAsBlob(t *testing.T) {
	routes := []tsgen.Route{
		{Method: http.MethodDelete, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[apierr.NoBody]()}},
		{Method: http.MethodGet, Path: "/api/things/pdf", Responses: []reflect.Type{reflect.TypeFor[apierr.Blob]()}},
	}
	got, err := tsgen.Render(moduleRoot, routes)
	if err != nil {
		t.Fatal(err)
	}
	const want = `
export interface BffRoutes {
	'DELETE /api/things': void;
	'GET /api/things/pdf': Blob;
}
`
	if !strings.HasSuffix(got, want) {
		t.Errorf("generated:\n%s\nwant it to end with:\n%s", got, want)
	}
}

func TestRenderFor_NamesTypesBareAndSaysHowToWriteTheModuleAgain(t *testing.T) {
	routes := []tsgen.Route{{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Row]()}}}
	got, err := tsgen.RenderFor(moduleRoot, routes, tsgen.Target{Command: "go test -update .", Where: "api/cmd/x/", Unprefixed: true})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(got, "// Generated by `go test -update .` in api/cmd/x/ ") {
		t.Errorf("header does not name the command and where it runs:\n%s", got)
	}
	if !strings.Contains(got, "export interface Row {") || !strings.Contains(got, "'GET /api/things': Row;") {
		t.Errorf("a type is still named by its package:\n%s", got)
	}
}

func renderBothRows(target tsgen.Target) (string, error) {
	routes := []tsgen.Route{
		{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Row]()}},
		{Method: http.MethodGet, Path: otherPath, Responses: []reflect.Type{reflect.TypeFor[other.Row]()}},
	}
	target.Unprefixed = true
	out, err := tsgen.RenderFor(moduleRoot, routes, target)
	if err != nil {
		return "", fmt.Errorf("render: %w", err)
	}
	return out, nil
}

func TestRenderFor_WritesWhatANamedInterfaceHolds(t *testing.T) {
	routes := []tsgen.Route{{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.WithReplies]()}}}
	got, err := tsgen.RenderFor(moduleRoot, routes, tsgen.Target{Values: map[reflect.Type]string{reflect.TypeFor[tsgenfixture.Reply](): "string | number"}})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(got, "replies: Record<string, string | number>;") || !strings.Contains(got, "also: (string | number)[];") {
		t.Errorf("a named interface is not what the target says it holds:\n%s", got)
	}
}

func TestRenderFor_RefusesTwoTypesThatMeetUnderOneBareName(t *testing.T) {
	_, err := renderBothRows(tsgen.Target{})
	if err == nil || !strings.Contains(err.Error(), "both called") {
		t.Errorf("err = %v, want one naming the two types", err)
	}
}

func TestRenderFor_NamesATypeWhatTheTargetSaysItIsCalled(t *testing.T) {
	got, err := renderBothRows(tsgen.Target{Names: map[reflect.Type]string{reflect.TypeFor[other.Row](): "OtherRow"}})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(got, "export interface Row {") || !strings.Contains(got, "export interface OtherRow {") || !strings.Contains(got, "'GET /api/other': OtherRow;") {
		t.Errorf("two types that share a name were not told apart:\n%s", got)
	}
}

func TestRenderFor_RefusesAGivenNameAnotherTypeHas(t *testing.T) {
	_, err := renderBothRows(tsgen.Target{Names: map[reflect.Type]string{reflect.TypeFor[other.Row](): "Row"}})
	if err == nil || !strings.Contains(err.Error(), "both called Row") {
		t.Errorf("err = %v, want one naming the two types", err)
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

const (
	kindTag   = "kind"
	plainTag  = "plain"
	twiceWord = "twice"
)

func shapeUnion(variants ...tsgen.Variant) tsgen.Union {
	return tsgen.Union{Of: reflect.TypeFor[tsgenfixture.Shape](), Tag: kindTag, Payload: "body", Variants: variants}
}

func renderShape(union tsgen.Union) (string, error) {
	generator := tsgen.Generator{ModulePath: tsgen.ModulePath, Root: moduleRoot, Unions: []tsgen.Union{union}}
	out, err := generator.Generate(reflect.TypeFor[tsgenfixture.Shape]())
	if err != nil {
		return "", fmt.Errorf("generate: %w", err)
	}
	return out, nil
}

func TestGenerate_RendersAUnionOfVariantsToNarrowOnItsTag(t *testing.T) {
	got, err := renderShape(shapeUnion(
		tsgen.Variant{Tag: "circle", Payload: reflect.TypeFor[tsgenfixture.Circle]()},
		tsgen.Variant{Tag: "big_dot", Payload: reflect.TypeFor[tsgenfixture.Dot]()},
		tsgen.Variant{Tag: "nothing"},
	))
	if err != nil {
		t.Fatal(err)
	}
	const want = `
export type TsgenfixtureShape = TsgenfixtureShapeCircle | TsgenfixtureShapeBigDot | TsgenfixtureShapeNothing;

export interface TsgenfixtureShapeBigDot {
	id: string;
	note?: string;
	kind: 'big_dot';
	body: Record<string, never>;
}

export interface TsgenfixtureShapeCircle {
	id: string;
	note?: string;
	kind: 'circle';
	body: TsgenfixtureCircle;
}

export interface TsgenfixtureShapeNothing {
	id: string;
	note?: string;
	kind: 'nothing';
	body: Record<string, never>;
}
`
	if !strings.Contains(got, want) {
		t.Errorf("generated:\n%s\nwant it to contain:\n%s", got, want)
	}
	if !strings.Contains(got, "export interface TsgenfixtureCircle {") || !strings.Contains(got, "export type TsgenfixtureMood = ") {
		t.Errorf("a variant's payload is not declared:\n%s", got)
	}
}

func TestGenerate_RefusesAUnionItCannotBuild(t *testing.T) {
	circle := tsgen.Variant{Tag: "circle", Payload: reflect.TypeFor[tsgenfixture.Circle]()}
	shape := reflect.TypeFor[tsgenfixture.Shape]()
	for name, c := range map[string]struct {
		union tsgen.Union
		want  string
	}{
		"a tag the struct lacks":       {tsgen.Union{Of: shape, Tag: "type", Payload: "body", Variants: []tsgen.Variant{circle}}, `no field "type"`},
		"a payload the struct lacks":   {tsgen.Union{Of: shape, Tag: kindTag, Payload: "data", Variants: []tsgen.Variant{circle}}, `no field "data"`},
		"a tag used twice":             {shapeUnion(circle, circle), twiceWord},
		"a payload it cannot read":     {shapeUnion(tsgen.Variant{Tag: "bad", Payload: reflect.TypeFor[tsgenfixture.WithChannel]()}), "cannot carry"},
		"two variants named one thing": {shapeUnion(tsgen.Variant{Tag: "a_b"}, tsgen.Variant{Tag: "a__b"}), "already declared"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := renderShape(c.union)
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("err = %v, want one naming %q", err, c.want)
			}
		})
	}
}

func markedUnion(variants ...tsgen.Variant) tsgen.Union {
	return tsgen.Union{Of: reflect.TypeFor[tsgenfixture.Marked](), Tag: kindTag, Variants: variants}
}

func renderMarked(union tsgen.Union) (string, error) {
	generator := tsgen.Generator{ModulePath: tsgen.ModulePath, Root: moduleRoot, Unions: []tsgen.Union{union}}
	out, err := generator.Generate(reflect.TypeFor[tsgenfixture.Marked]())
	if err != nil {
		return "", fmt.Errorf("generate: %w", err)
	}
	return out, nil
}

func TestGenerate_RendersAFlatUnionWithEachVariantCarryingOnlyItsFields(t *testing.T) {
	got, err := renderMarked(markedUnion(
		tsgen.Variant{Tag: plainTag},
		tsgen.Variant{Tag: "set", Fields: []string{"at"}},
		tsgen.Variant{Tag: "ended", Fields: []string{"at", "until"}, Maybe: []string{"loud"}},
	))
	if err != nil {
		t.Fatal(err)
	}
	const want = `
export type TsgenfixtureMarked = TsgenfixtureMarkedPlain | TsgenfixtureMarkedSet | TsgenfixtureMarkedEnded;

export interface TsgenfixtureMarkedEnded {
	id: string;
	kind: 'ended';
	at: string;
	until: string;
	loud?: boolean;
}

export interface TsgenfixtureMarkedPlain {
	id: string;
	kind: 'plain';
}

export interface TsgenfixtureMarkedSet {
	id: string;
	kind: 'set';
	at: string;
}
`
	if !strings.Contains(got, want) {
		t.Errorf("generated:\n%s\nwant it to contain:\n%s", got, want)
	}
}

func TestGenerate_RefusesAFlatUnionItCannotBuild(t *testing.T) {
	for name, c := range map[string]struct {
		union tsgen.Union
		want  string
	}{
		"a tag the struct lacks":     {tsgen.Union{Of: reflect.TypeFor[tsgenfixture.Marked](), Tag: "type", Variants: []tsgen.Variant{{Tag: "a"}}}, `no field "type"`},
		"a field the struct lacks":   {markedUnion(tsgen.Variant{Tag: "a", Fields: []string{"when"}}), `no field "when"`},
		"the tag as a field":         {markedUnion(tsgen.Variant{Tag: "a", Maybe: []string{"kind"}}), `no field "kind"`},
		"a tag used twice":           {markedUnion(tsgen.Variant{Tag: "a"}, tsgen.Variant{Tag: "a"}), twiceWord},
		"two variants named one one": {markedUnion(tsgen.Variant{Tag: "a_b"}, tsgen.Variant{Tag: "a__b"}), "already declared"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := renderMarked(c.union)
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("err = %v, want one naming %q", err, c.want)
			}
		})
	}
}

func TestGenerate_RendersATypedUnionWithAVariantThatIsAStructOfItsOwn(t *testing.T) {
	got, err := renderMarked(markedUnion(
		tsgen.Variant{Tag: plainTag},
		tsgen.Variant{Tag: "shut", Type: reflect.TypeFor[tsgenfixture.Shut]()},
	))
	if err != nil {
		t.Fatal(err)
	}
	const want = `
export type TsgenfixtureMarked = TsgenfixtureMarkedPlain | TsgenfixtureMarkedShut;

export interface TsgenfixtureMarkedPlain {
	kind: 'plain';
	id: string;
	at?: string;
	until?: string;
	loud?: boolean;
}

export interface TsgenfixtureMarkedShut {
	kind: 'shut';
	id: string;
	reason: string;
}
`
	if !strings.Contains(got, want) {
		t.Errorf("generated:\n%s\nwant it to contain:\n%s", got, want)
	}
}

func TestRenderFor_DeclaresAVariantsStructOnceNotAlsoAsAnotherBody(t *testing.T) {
	union := markedUnion(
		tsgen.Variant{Tag: plainTag},
		tsgen.Variant{Tag: "shut", Type: reflect.TypeFor[tsgenfixture.Shut]()},
	)
	routes := []tsgen.Route{{Method: http.MethodGet, Path: thingsPath, Responses: []reflect.Type{reflect.TypeFor[tsgenfixture.Marked](), reflect.TypeFor[tsgenfixture.Shut]()}}}
	got, err := tsgen.RenderFor(moduleRoot, routes, tsgen.Target{Unions: []tsgen.Union{union}})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(got, "BffAlsoBodies") || strings.Contains(got, "interface TsgenfixtureShut ") {
		t.Errorf("a variant's struct is declared a second time:\n%s", got)
	}
	if !strings.Contains(got, "interface TsgenfixtureMarkedShut {") {
		t.Errorf("the union lost its variant:\n%s", got)
	}
}

func TestGenerate_RefusesATypedUnionWhoseVariantLacksTheTag(t *testing.T) {
	_, err := renderMarked(markedUnion(tsgen.Variant{Tag: "a", Type: reflect.TypeFor[tsgenfixture.Row]()}))
	if err == nil || !strings.Contains(err.Error(), `no field "kind"`) {
		t.Errorf("err = %v, want one naming the missing tag", err)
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

func TestRenderFor_WritesAUnionOfStringsAndRefusesANameTaken(t *testing.T) {
	routes := []tsgen.Route{{Method: http.MethodGet, Path: "/x", Responses: []reflect.Type{reflect.TypeFor[apierr.NoBody]()}}}
	out, err := tsgen.RenderFor("../..", routes, tsgen.Target{Strings: map[string][]string{"Action": {"a", "b"}}})
	if err != nil || !strings.Contains(out, "export type Action = 'a' | 'b';\n") {
		t.Fatalf("out = %q, err = %v", out, err)
	}
	named := []tsgen.Route{{Method: http.MethodGet, Path: "/x", Responses: []reflect.Type{reflect.TypeFor[Taken]()}}}
	if _, err := tsgen.RenderFor("../..", named, tsgen.Target{Unprefixed: true, Strings: map[string][]string{"Taken": {"a"}}}); err == nil {
		t.Fatal("a union took a type's name, want a refusal")
	}
}

// Taken is a body whose name a string union also asks for.
type Taken struct {
	Name string `json:"name"`
}

func TestRenderFor_GivesEachValueOfALongUnionItsOwnLine(t *testing.T) {
	routes := []tsgen.Route{{Method: http.MethodGet, Path: "/x", Responses: []reflect.Type{reflect.TypeFor[apierr.NoBody]()}}}
	out, err := tsgen.RenderFor("../..", routes, tsgen.Target{Strings: map[string][]string{
		"Short": {"a", "b", "c", "d", "e", "f"},
		"Long":  {"a", "b", "c", "d", "e", "f", "g"},
	}})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"export type Short = 'a' | 'b' | 'c' | 'd' | 'e' | 'f';\n",
		"export type Long =\n\t| 'a'\n\t| 'b'\n\t| 'c'\n\t| 'd'\n\t| 'e'\n\t| 'f'\n\t| 'g';\n",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("out has no %q:\n%s", want, out)
		}
	}
}
