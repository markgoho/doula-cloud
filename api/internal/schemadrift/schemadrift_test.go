package schemadrift_test

import (
	"database/sql"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"doula-cloud/api/internal/migrateup"
	"doula-cloud/api/internal/schemadrift"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func migration(up string) *fstest.MapFile {
	return &fstest.MapFile{Data: []byte("-- +goose Up\n-- +goose StatementBegin\n" + up + "\n-- +goose StatementEnd\n")}
}

const (
	earlier = "20270101000000_earlier.sql"
	later   = "20270102000000_later.sql"
)

func apply(t *testing.T, db *sql.DB, files fstest.MapFS) {
	t.Helper()
	if err := migrateup.Up(t.Context(), db, files); err != nil {
		t.Fatalf("apply migrations: %v", err)
	}
}

// inBothOrders returns what Compare says of a database that applied the
// later version first and one that applied both in version order.
func inBothOrders(t *testing.T, first, second string) []string {
	t.Helper()
	both := fstest.MapFS{earlier: migration(first), later: migration(second)}

	deployed := testdb.New(t)
	apply(t, deployed.Admin, fstest.MapFS{later: both[later]})
	apply(t, deployed.Admin, both)

	fromEmpty := testdb.New(t)
	apply(t, fromEmpty.Admin, both)

	compared, differences, err := schemadrift.Compare(
		testdb.PgDump(t, deployed, schemadrift.DumpArgs()...),
		testdb.PgDump(t, fromEmpty, schemadrift.DumpArgs()...))
	if err != nil {
		t.Fatalf("compare: %v", err)
	}
	if compared < 1000 {
		t.Fatalf("compared %d objects, fewer than the migrations make", compared)
	}
	return differences
}

func function(name, result string) string {
	return "CREATE OR REPLACE FUNCTION " + name + "() RETURNS text LANGUAGE sql AS $$ SELECT '" + result + "' $$;"
}

func TestCompare_ReportsTwoMigrationsThatReplaceOneFunctionInTheOtherOrder(t *testing.T) {
	differences := inBothOrders(t, function("greeting", "from the earlier"), function("greeting", "from the later"))

	if len(differences) != 1 {
		t.Fatalf("got %d differences, want 1: %q", len(differences), differences)
	}
	for _, want := range []string{
		"FUNCTION greeting()",
		"-     AS $$ SELECT 'from the earlier' $$;",
		"+     AS $$ SELECT 'from the later' $$;",
	} {
		if !strings.Contains(differences[0], want) {
			t.Errorf("the difference does not contain %q:\n%s", want, differences[0])
		}
	}
}

func TestCompare_ReportsAGrantAndARevokeInTheOtherOrder(t *testing.T) {
	differences := inBothOrders(t,
		"GRANT DELETE ON practices TO site_builder;",
		"REVOKE DELETE ON practices FROM site_builder;")

	if len(differences) != 1 || !strings.Contains(differences[0], "ACL TABLE practices") {
		t.Fatalf("want one difference, in the grants on practices, got %q", differences)
	}
}

func TestCompare_FindsNoDifferenceWhenTheOrderDoesNotMatter(t *testing.T) {
	cases := map[string][2]string{
		"two functions": {
			function("greeting", "hello"),
			function("farewell", "goodbye"),
		},
		"a column each on one table": {
			"ALTER TABLE practices ADD COLUMN first_new text NOT NULL DEFAULT 'a, b';",
			"ALTER TABLE practices ADD COLUMN second_new int CONSTRAINT second_new_positive CHECK (second_new > 0);",
		},
		"a label each on one enum": {
			"ALTER TYPE staff_notice_kind ADD VALUE 'first_new';",
			"ALTER TYPE staff_notice_kind ADD VALUE 'second_new';",
		},
		"a grant each on one table": {
			"GRANT DELETE ON practices TO site_builder;",
			"GRANT TRUNCATE ON practices TO ops_runtime;",
		},
		"an index and a policy each": {
			"CREATE INDEX first_new ON practices (name); CREATE POLICY first_new ON practices USING (true);",
			"CREATE INDEX second_new ON practices (name); CREATE POLICY second_new ON practices USING (true);",
		},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			if differences := inBothOrders(t, c[0], c[1]); len(differences) != 0 {
				t.Errorf("want no difference, got:\n%s", strings.Join(differences, "\n"))
			}
		})
	}
}

// The dump reads the public schema alone, and Compare leaves out the grants
// on the schema itself, so neither a second schema nor such a grant would be
// compared.
func TestEveryMigrationKeepsToThePublicSchema(t *testing.T) {
	var others string
	err := testdb.New(t).Admin.QueryRowContext(t.Context(), `
		SELECT coalesce(string_agg(nspname, ', '), '') FROM pg_namespace
		WHERE nspname NOT IN ('public', 'information_schema') AND nspname NOT LIKE 'pg\_%'`).Scan(&others)
	if err != nil {
		t.Fatalf("read schemas: %v", err)
	}
	if others != "" {
		t.Errorf("a migration made schema %s; add it to pg_dump.args", others)
	}

	var grants string
	err = testdb.New(t).Admin.QueryRowContext(t.Context(),
		"SELECT nspacl::text FROM pg_namespace WHERE nspname = 'public'").Scan(&grants)
	if err != nil {
		t.Fatalf("read the grants on public: %v", err)
	}
	if grants != "{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner}" {
		t.Errorf("a migration granted on schema public (%s); Compare must stop leaving those grants out", grants)
	}
}

func object(name, kind, body string) string {
	return "--\n-- Name: " + name + "; Type: " + kind + "; Schema: public; Owner: -\n--\n\n" + body + "\n\n\n"
}

const (
	preamble = "--\n-- PostgreSQL database dump\n--\n\n\\restrict k3y\n\n-- Dumped from database version 16.14\n\nSET lock_timeout = 0;\n\n"
	epilogue = "--\n-- PostgreSQL database dump complete\n--\n\n\\unrestrict k3y\n\n"
)

func TestCompare(t *testing.T) {
	view := object("v", "VIEW", "CREATE VIEW public.v AS\n SELECT 1 AS a,\n    2 AS b;")
	index := object("i", "INDEX", "CREATE INDEX i ON public.t USING btree (a);")
	cases := []struct {
		name, deployed, fromEmpty string
		want                      []string
	}{
		{
			name:      "another key, version, object order and SET line",
			deployed:  preamble + view + index + epilogue,
			fromEmpty: strings.ReplaceAll(preamble, "16.14", "16.15") + index + "SET default_tablespace = '';\n\n" + view + strings.ReplaceAll(epilogue, "k3y", "0ther"),
		},
		{
			name:      "Cloud SQL's own grant on the schema",
			deployed:  preamble + view + object("SCHEMA public", "ACL", "GRANT ALL ON SCHEMA public TO cloudsqlsuperuser;") + epilogue,
			fromEmpty: preamble + object("public", "SCHEMA", "CREATE SCHEMA public;") + object("SCHEMA public", "COMMENT", "COMMENT ON SCHEMA public IS 'standard public schema';") + view + epilogue,
		},
		{
			name:      "an object only one side has",
			deployed:  preamble + view + epilogue,
			fromEmpty: preamble + index + epilogue,
			want: []string{
				"INDEX i: missing from the deployed schema\n    + CREATE INDEX i ON public.t USING btree (a);",
				"VIEW v: only in the deployed schema\n    - CREATE VIEW public.v AS\n    -  SELECT 1 AS a,\n    -     2 AS b;",
			},
		},
		{
			name:      "the same lines in another order",
			deployed:  preamble + object("v", "VIEW", "a\nb") + epilogue,
			fromEmpty: preamble + object("v", "VIEW", "b\na") + epilogue,
			want:      []string{"VIEW v: differs in the order of its lines\n    - a\n    - b\n    + b\n    + a"},
		},
		{
			name:      "two objects under one name",
			deployed:  preamble + object("i", "INDEX", "one") + object("i", "INDEX", "two") + epilogue,
			fromEmpty: preamble + object("i", "INDEX", "two") + object("i", "INDEX", "one") + epilogue,
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, got, err := schemadrift.Compare(c.deployed, c.fromEmpty)
			if err != nil {
				t.Fatalf("compare: %v", err)
			}
			if strings.Join(got, "\n") != strings.Join(c.want, "\n") {
				t.Errorf("got:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(c.want, "\n"))
			}
		})
	}
}

func TestCompare_RefusesADumpItCannotTrust(t *testing.T) {
	whole := preamble + object("i", "INDEX", "CREATE INDEX i;") + epilogue
	for name, broken := range map[string]string{
		"empty":                 "",
		"holding no object":     preamble + epilogue,
		"cut short by a signal": strings.TrimSuffix(whole, epilogue),
	} {
		t.Run(name, func(t *testing.T) {
			if _, _, err := schemadrift.Compare(broken, whole); err == nil {
				t.Error("a deployed dump like this was accepted")
			}
			if _, _, err := schemadrift.Compare(whole, broken); err == nil {
				t.Error("a from-empty dump like this was accepted")
			}
		})
	}
}
