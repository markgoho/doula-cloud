package tsgen_test

import (
	"fmt"
	"os"
	"reflect"
	"strings"
	"testing"

	"doula-cloud/api/tools/tsgen"
	"doula-cloud/api/tools/tsgen/tsgenfixture"
)

const moduleRoot = "../.."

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

// TestResponses_AreCurrent is the drift check (ADR-0081): the module the app
// reads its response types from is what the Go types give now. A change to a
// DTO a registered response holds fails here until the module is written
// again, and the app's own type check then fails where it read the old shape.
func TestResponses_AreCurrent(t *testing.T) {
	want, err := tsgen.Render(moduleRoot)
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(tsgen.OutputPath(moduleRoot))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != want {
		t.Fatal("app/src/lib/bff.generated.ts is out of date with the Go types: run `go run ./tools/tsgen/cmd/tsgen` in api/ and commit the result")
	}
}
