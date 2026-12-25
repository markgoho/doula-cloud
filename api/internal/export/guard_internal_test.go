package export

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/testdb"
)

// readColumns is every table.column some query of the archive reads. Postgres
// itself answers: a view records each column its query names, so a column of
// the same name on a joined table cannot stand in for one.
func readColumns(t *testing.T, db *testdb.DB) map[string]bool {
	t.Helper()
	queries := []string{memberPicturesQuery, claimFilesQuery, storedFilesQuery, client.ExportNotesQuery}
	for _, e := range entities() {
		if e.read == nil {
			queries = append(queries, e.query)
		}
	}
	for i, query := range queries {
		names := make([]string, 0, 80)
		for n := range 80 {
			names = append(names, fmt.Sprintf("c%d", n))
		}
		query = strings.ReplaceAll(query, "$1", "'00000000-0000-0000-0000-000000000000'")
		// The wrapper renames the columns, since two of a query's may share a name.
		wrapped := fmt.Sprintf( //nolint:gosec // this package's own queries, run against a test database
			"CREATE VIEW export_probe_%d AS WITH q AS (%s) SELECT * FROM q AS r(%s)",
			i, query, strings.Join(names[:columnCount(t, db, query)], ", "))
		if _, err := db.Admin.ExecContext(t.Context(), wrapped); err != nil {
			t.Fatalf("view of %s: %v", query, err)
		}
	}
	read := map[string]bool{}
	for _, name := range testdb.Column[string](t, db.Admin,
		`SELECT DISTINCT c.relname || '.' || a.attname
		   FROM pg_rewrite w
		   JOIN pg_class v ON v.oid = w.ev_class AND v.relname LIKE 'export\_probe\_%'
		   JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = w.oid AND d.refclassid = 'pg_class'::regclass
		   JOIN pg_class c ON c.oid = d.refobjid
		   JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = d.refobjsubid`) {
		read[name] = true
	}
	return read
}

func columnCount(t *testing.T, db *testdb.DB, query string) int {
	t.Helper()
	rows, err := db.Admin.QueryContext(t.Context(), query)
	if err != nil {
		t.Fatalf("%s: %v", query, err)
	}
	defer func() { _ = rows.Close() }()
	columns, err := rows.Columns()
	if err != nil {
		t.Fatal(err)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return len(columns)
}

// exportGaps names every table and column of the live schema that the archive
// neither reads nor gives a reason for, and every reason that no longer holds.
// A column that ends in _object_path is read to fetch the document it points
// at, and its value is in no file.
func exportGaps(t *testing.T, db *testdb.DB, omitted map[string]string) []string {
	t.Helper()
	read := readColumns(t, db)
	var problems []string
	add := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }

	mapped := map[string]client.DataTable{}
	for _, d := range client.DataTables() {
		mapped[d.Name] = d
		for _, columns := range d.Omitted {
			for _, column := range columns {
				if read[d.Name+"."+column] && !strings.HasSuffix(column, "_object_path") {
					add("%s.%s is exported: drop it from Omitted in client/datamap.go", d.Name, column)
				}
			}
		}
	}

	columns := testdb.Column[string](t, db.Admin,
		`SELECT c.table_name || '.' || c.column_name FROM information_schema.columns c
		   JOIN information_schema.tables t USING (table_schema, table_name)
		  WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.table_name NOT LIKE 'export\_probe\_%'
		  ORDER BY 1`)
	exists, carried := map[string]bool{}, map[string]bool{}
	for _, name := range columns {
		table, column, _ := strings.Cut(name, ".")
		exists[table], exists[name] = true, true
		if read[name] {
			carried[table] = true
		}
		d, inMap := mapped[table]
		switch {
		case read[name], omitted[table] != "", omitted[name] != "":
		case inMap && d.NotExported != "":
		case inMap && slices.ContainsFunc(mapValues(d.Omitted), func(c string) bool { return c == column }):
		case inMap:
			add("%s: export it in entities.go, or name it under Omitted in client/datamap.go with the reason", name)
		default:
			add("%s: export it in entities.go, or add it to notExported in export/omitted.go with the reason", name)
		}
	}
	for name := range omitted {
		table, _, column := strings.Cut(name, ".")
		switch {
		case !exists[name]:
			add("%s is in notExported and is not in the schema", name)
		case mapped[table].Name != "":
			add("%s is in notExported, and client/datamap.go already answers for %s", name, table)
		case column && read[name], !column && carried[table]:
			add("%s is in notExported and is exported", name)
		}
	}
	slices.Sort(problems)
	return slices.Compact(problems)
}

func mapValues(m map[string][]string) []string {
	var out []string
	for _, v := range m {
		out = append(out, v...)
	}
	return out
}

func TestExport_EveryColumnIsExportedOrHasAReason(t *testing.T) {
	for _, problem := range exportGaps(t, testdb.New(t), notExported) {
		t.Error(problem)
	}
}

func TestExport_TheGuardNamesWhatIsUndeclared(t *testing.T) {
	db := testdb.New(t)
	for _, statement := range []string{
		`CREATE TABLE planted_table (id uuid PRIMARY KEY, words text)`,
		// A name another table of the same query already exports.
		`ALTER TABLE engagements ADD COLUMN notes text`,
		`ALTER TABLE practices ADD COLUMN planted_column text`,
	} {
		if _, err := db.Admin.ExecContext(t.Context(), statement); err != nil {
			t.Fatal(err)
		}
	}
	stale := map[string]string{"gone_table": bookkeeping, "practices.name": bookkeeping, "visits.notes": bookkeeping}
	maps.Copy(stale, notExported)

	problems := strings.Join(exportGaps(t, db, stale), "\n")

	for _, want := range []string{
		"planted_table.id: export it", "planted_table.words: export it", "practices.planted_column: export it",
		"engagements.notes: export it in entities.go, or name it under Omitted",
		"gone_table is in notExported and is not in the schema", "practices.name is in notExported and is exported",
		"client/datamap.go already answers for visits",
	} {
		if !strings.Contains(problems, want) {
			t.Errorf("no problem says %q in:\n%s", want, problems)
		}
	}
}
