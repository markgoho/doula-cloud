package client_test

import (
	"archive/zip"
	"bytes"
	"encoding/csv"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"io"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/export"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func itoa(i int) string { return strconv.Itoa(i) }

func newDataEnv(t *testing.T) *env {
	t.Helper()
	store := objectstore.NewMemoryStore()
	// Each stored object holds its own seeded path, so the archive carries the
	// marker of a path column exactly when it carries the file.
	for column := range strings.FieldsFuncSeq(strings.Join(seedStatements, " "), func(r rune) bool { return r == '\'' }) {
		if strings.HasPrefix(column, "zz:") && strings.HasSuffix(column, "_object_path") {
			if err := store.Put(t.Context(), column, "", strings.NewReader(column)); err != nil {
				t.Fatal(err)
			}
		}
	}
	mount := fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
		client.Mount(g, ir)
		export.Mount(g, store)
	})
	return &env{fixture.NewScene(t, mount, signedInAs(fixture.Owner()))}
}

// The two Stays answers that say a table has no Client column of its own.
const (
	followsEngagement = "no client_id: follows its Engagement"
	followsRow        = "no client_id: follows the row it belongs to"
)

// schema is the public schema as the guard reads it: every column of every
// table, which of them hold text or bytes, which foreign key columns point at
// clients, and which tables lead there.
type schema struct {
	columns map[string]map[string]bool // table -> column -> holds text or bytes
	direct  map[string][]string        // table -> its foreign key columns to clients
	reached map[string]bool
}

func readPairs(t *testing.T, db *testdb.DB, query string, each func(table, column string, flag bool)) {
	t.Helper()
	rows, err := db.Admin.QueryContext(t.Context(), query)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var table, column string
		var flag bool
		if err := rows.Scan(&table, &column, &flag); err != nil {
			t.Fatal(err)
		}
		each(table, column, flag)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}

func readSchema(t *testing.T, db *testdb.DB) schema {
	t.Helper()
	s := schema{columns: map[string]map[string]bool{}, direct: map[string][]string{}, reached: map[string]bool{}}
	readPairs(t, db, `SELECT c.relname, a.attname,
	        coalesce(nullif(y.typelem, 0), y.oid) IN ('text'::regtype, 'varchar'::regtype, 'bpchar'::regtype, 'json'::regtype, 'jsonb'::regtype, 'bytea'::regtype)
	        OR y.typname IN ('citext', '_citext')
	   FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
	   JOIN pg_type y ON y.oid = a.atttypid
	  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')`,
		func(table, column string, text bool) {
			if s.columns[table] == nil {
				s.columns[table] = map[string]bool{}
			}
			s.columns[table][column] = text
		})
	readPairs(t, db, `SELECT c.conrelid::regclass::text, a.attname, true FROM pg_constraint c
	   JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
	  WHERE c.contype = 'f' AND c.confrelid = 'clients'::regclass`,
		func(table, column string, _ bool) { s.direct[table] = append(s.direct[table], column) })
	readPairs(t, db, `WITH RECURSIVE r(oid) AS (
	     SELECT 'clients'::regclass::oid
	     UNION
	     SELECT c.conrelid FROM pg_constraint c JOIN r ON c.confrelid = r.oid WHERE c.contype = 'f'
	 )
	 SELECT oid::regclass::text, '', true FROM r`,
		func(table, _ string, _ bool) { s.reached[table] = true })
	return s
}

// schemaProblems names every table and column the declaration fails to answer
// for, and every declared one the schema does not bear out.
func schemaProblems(s schema, tables []client.DataTable) []string {
	var problems []string
	add := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }
	declared := map[string]bool{}
	for _, d := range tables {
		if declared[d.Name] {
			add("%s is declared twice", d.Name)
		}
		declared[d.Name] = true
		columns, exists := s.columns[d.Name]
		switch {
		case !exists:
			add("%s is declared and is not a table", d.Name)
			continue
		case d.NoForeignKey == s.reached[d.Name]:
			add("%s: NoForeignKey is %t, and the schema says otherwise", d.Name, d.NoForeignKey)
		}
		if (d.ExportFile == "") == (d.NotExported == "") {
			add("%s has no declared answer for export: give ExportFile or NotExported", d.Name)
		}
		if d.Moves == (d.Stays != "") {
			add("%s has no declared answer for merge: give Moves or Stays", d.Name)
		}
		answers := map[string]int{}
		for _, column := range d.Erased {
			answers[column]++
		}
		for why, kept := range d.Kept {
			if why == "" {
				add("%s keeps %v with no reason", d.Name, kept)
			}
			for _, column := range kept {
				answers[column]++
			}
		}
		for column, times := range answers {
			if _, ok := columns[column]; !ok || times > 1 {
				add("%s.%s is not a column, or is declared more than once", d.Name, column)
			}
		}
		for _, omitted := range d.Omitted {
			for _, column := range omitted {
				if _, ok := columns[column]; !ok {
					add("%s.%s is omitted from the export and is not a column", d.Name, column)
				}
			}
		}
		if (d.Stays == followsEngagement || d.Stays == followsRow) && len(s.direct[d.Name]) > 0 {
			add("%s has a foreign key to clients, so its merge answer cannot be that it follows", d.Name)
		}
		if d.Deleted {
			continue
		}
		for column, text := range columns {
			if text && answers[column] == 0 {
				add("%s.%s has no declared answer for erasure: add it to Erased or Kept", d.Name, column)
			}
		}
	}
	for table := range s.reached {
		if !declared[table] {
			add("%s leads to clients and has no declared answer for erasure, merge or export", table)
		}
	}
	slices.Sort(problems)
	return problems
}

// snapshot is each table's rows by primary key, each column as its JSON text.
type snapshot map[string]map[string]map[string]string

func takeSnapshot(t *testing.T, db *testdb.DB, tables []client.DataTable) snapshot {
	t.Helper()
	out := snapshot{}
	for _, d := range tables {
		var key string
		if err := db.Admin.QueryRowContext(t.Context(),
			`SELECT coalesce(string_agg(format('t.%I', a.attname), ', ' ORDER BY a.attnum), 't.ctid') FROM pg_index i
			   JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
			  WHERE i.indrelid = $1::regclass AND i.indisprimary`, d.Name).Scan(&key); err != nil {
			t.Fatalf("%s: primary key: %v", d.Name, err)
		}
		out[d.Name] = tableRows(t, db, d.Name, key)
	}
	return out
}

func tableRows(t *testing.T, db *testdb.DB, table, key string) map[string]map[string]string {
	t.Helper()
	rows, err := db.Admin.QueryContext(t.Context(), `SELECT row(`+key+`)::text, to_jsonb(t)::text FROM `+table+` t`) //nolint:gosec // names from the declaration and the catalog
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	out := map[string]map[string]string{}
	for rows.Next() {
		var id, doc string
		if err := rows.Scan(&id, &doc); err != nil {
			t.Fatal(err)
		}
		values := map[string]jsontext.Value{}
		if err := json.Unmarshal([]byte(doc), &values); err != nil {
			t.Fatal(err)
		}
		row := map[string]string{}
		for column, value := range values {
			row[column] = string(value)
		}
		out[id] = row
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// seeded is the rows of after that are not in baseline.
func seeded(baseline, after snapshot) snapshot {
	out := snapshot{}
	for table, rows := range after {
		out[table] = maps.Clone(rows)
		maps.DeleteFunc(out[table], func(id string, _ map[string]string) bool { return baseline[table][id] != nil })
	}
	return out
}

func empty(value string) bool { return value == "" || value == "null" }

// neverFilled is the kept columns a CHECK holds empty on a row that names a
// Client, so no seed can show what Erasure does with them.
var neverFilled = []string{
	"consultation_requests.name", "consultation_requests.email", "consultation_requests.phone", "consultation_requests.dedupe_digest",
	"client_drafts.email", "client_drafts.phone",
	"credit_ledger.billing_state", "credit_ledger.refund_request_key", "credit_ledger.stripe_payment_intent_id", "credit_ledger.stripe_refund_id",
}

// erasureProblems compares the seeded rows with what Erasure left of them.
func erasureProblems(before, after snapshot, tables []client.DataTable) []string {
	var problems []string
	add := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }
	for _, d := range tables {
		if len(before[d.Name]) == 0 {
			add("%s has no seeded row: add one to seedStatements", d.Name)
			continue
		}
		held := map[string]bool{}
		changed := map[string]bool{}
		for id, was := range before[d.Name] {
			is, ok := after[d.Name][id]
			if ok == d.Deleted {
				add("%s: Deleted is %t, and Erasure did otherwise", d.Name, d.Deleted)
			}
			for column, value := range was {
				if !empty(value) {
					held[column] = true
				}
				if ok && is[column] != value {
					changed[column] = true
				}
			}
			if !ok {
				continue
			}
			for _, column := range d.Erased {
				if marker := "zz:" + d.Name + "." + column; !empty(was[column]) && (is[column] == was[column] || strings.Contains(is[column], marker)) {
					add("%s.%s is declared erased, and Erasure left it", d.Name, column)
				}
			}
		}
		for _, column := range d.Erased {
			if !held[column] {
				add("%s.%s is declared erased and the seed never fills it", d.Name, column)
			}
		}
		for why, kept := range d.Kept {
			for _, column := range kept {
				if !held[column] && !slices.Contains(neverFilled, d.Name+"."+column) {
					add("%s.%s is declared kept and the seed never fills it", d.Name, column)
				}
				if changed[column] {
					add("%s.%s is declared kept (%s), and Erasure changed it", d.Name, column, why)
				}
			}
		}
	}
	slices.Sort(problems)
	return slices.Compact(problems)
}

// mergeProblems compares the absorbed record's rows before and after a merge
// into survivorID: a column that points at a Client moves only where declared.
func mergeProblems(s schema, before, after snapshot, survivorID string, tables []client.DataTable) []string {
	var problems []string
	add := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }
	for _, d := range tables {
		pointers := s.direct[d.Name]
		if d.Name == "push_subscriptions" {
			pointers = []string{"owner_id"}
		}
		if d.Name == "clients" {
			pointers = []string{"id"}
		}
		movable := false
		for id, was := range before[d.Name] {
			for _, column := range pointers {
				if was[column] != `"`+seedClient+`"` {
					continue
				}
				movable = true
				is := after[d.Name][id][column]
				moved := is == `"`+survivorID+`"`
				switch {
				case column == "client_id" && moved != d.Moves:
					add("%s: Moves is %t, and the merge did otherwise", d.Name, d.Moves)
				case column != "client_id" && is != was[column]:
					add("%s.%s changed in a merge", d.Name, column)
				}
			}
		}
		if d.Moves && !movable {
			add("%s is declared to move and no seeded row points at the absorbed record", d.Name)
		}
	}
	slices.Sort(problems)
	return slices.Compact(problems)
}

// exportProblems reads the archive for each seeded table and marker.
func exportProblems(before snapshot, files map[string]string, tables []client.DataTable) []string {
	var problems []string
	add := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }
	all := strings.Join(slices.Collect(maps.Values(files)), "\n")
	seeds := strings.Join(seedStatements, "\n")
	for _, d := range tables {
		omitted := slices.Concat(slices.Collect(maps.Values(d.Omitted))...)
		if d.ExportFile != "" && !rowsIn(before[d.Name], files[d.ExportFile], "zz:"+d.Name+".") {
			add("%s is declared exported in %s, and the file does not carry it", d.Name, d.ExportFile)
		}
		columns := slices.Clone(d.Erased)
		columns = append(columns, slices.Concat(slices.Collect(maps.Values(d.Kept))...)...)
		if d.Deleted {
			for column := range seededColumns(seeds, d.Name) {
				columns = append(columns, column)
			}
		}
		for _, column := range columns {
			marker := "zz:" + d.Name + "." + column
			if !strings.Contains(seeds, marker) {
				continue
			}
			want := d.ExportFile != "" && !slices.Contains(omitted, column)
			if got := strings.Contains(all, marker); got != want {
				add("%s.%s: the export carries it is %t, and the declaration says %t", d.Name, column, got, want)
			}
		}
	}
	slices.Sort(problems)
	return problems
}

func seededColumns(seeds, table string) map[string]bool {
	out := map[string]bool{}
	for _, after := range strings.Split(seeds, "zz:"+table+".")[1:] {
		end := strings.IndexFunc(after, func(r rune) bool { return r != '_' && (r < 'a' || r > 'z') && (r < '0' || r > '9') })
		out[after[:end]] = true
	}
	return out
}

// rowsIn reports whether file carries one of rows, by its id, by its Invoice's
// id where the table has none of its own, or by one of the table's own markers.
func rowsIn(rows map[string]map[string]string, file, marker string) bool {
	if strings.Contains(file, marker) {
		return true
	}
	for _, row := range rows {
		columns := []string{"id", "address"}
		if _, ok := row["id"]; !ok {
			columns = append(columns, "invoice_id")
		}
		for _, column := range columns {
			if v := strings.Trim(row[column], `"`); v != "" && strings.Contains(file, v) {
				return true
			}
		}
	}
	return false
}

func readDataArchive(t *testing.T, body []byte) map[string]string {
	t.Helper()
	zr, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	files := map[string]string{}
	for _, f := range zr.File {
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(rc)
		_ = rc.Close()
		if err != nil {
			t.Fatal(err)
		}
		files[f.Name] = string(content)
	}
	return files
}

func report(t *testing.T, problems []string) {
	t.Helper()
	for _, p := range problems {
		t.Error(p)
	}
}

// named requires a problem holding each of wants, so a case below proves the
// guard fails for the reason it claims.
func named(t *testing.T, problems []string, wants ...string) {
	t.Helper()
	for _, want := range wants {
		if !slices.ContainsFunc(problems, func(p string) bool { return strings.Contains(p, want) }) {
			t.Errorf("no problem names %q in %q", want, problems)
		}
	}
}

// altered is DataTables with one table's answer changed.
func altered(name string, change func(*client.DataTable)) []client.DataTable {
	tables := client.DataTables()
	i := slices.IndexFunc(tables, func(d client.DataTable) bool { return d.Name == name })
	tables[i].Erased = slices.Clone(tables[i].Erased)
	tables[i].Kept = maps.Clone(tables[i].Kept)
	change(&tables[i])
	return tables
}

func TestDataTables_AnswerForTheSchema(t *testing.T) {
	db := testdb.New(t)
	report(t, schemaProblems(readSchema(t, db), client.DataTables()))
}

func TestDataTables_GuardNamesWhatIsUndeclared(t *testing.T) {
	db := testdb.New(t)
	for _, statement := range []string{
		`CREATE TABLE probe_direct (id uuid PRIMARY KEY, client_id uuid REFERENCES clients (id))`,
		`CREATE TABLE probe_far (id uuid PRIMARY KEY, visit_id uuid REFERENCES visits (id), words text)`,
		`ALTER TABLE visits ADD COLUMN probe_words text, ADD COLUMN probe_list text[]`,
	} {
		if _, err := db.Admin.ExecContext(t.Context(), statement); err != nil {
			t.Fatal(err)
		}
	}
	s := readSchema(t, db)
	named(t, schemaProblems(s, client.DataTables()),
		"probe_direct leads to clients", "probe_far leads to clients", "visits.probe_words has no", "visits.probe_list has no")
	named(t, schemaProblems(s, altered("visits", func(d *client.DataTable) { d.ExportFile, d.Stays = "", "" })),
		"no declared answer for export", "no declared answer for merge")
	named(t, schemaProblems(s, altered("client_notes", func(d *client.DataTable) { d.Moves, d.Stays = false, followsEngagement })),
		"client_notes has a foreign key to clients")
}

// seededDataEnv is newDataEnv with a row in every table, and those rows.
func seededDataEnv(t *testing.T) (*env, []client.DataTable, snapshot) {
	t.Helper()
	e := newDataEnv(t)
	tables := client.DataTables()
	baseline := takeSnapshot(t, e.DB, tables)
	seedDataTables(t, e.DB, e.Practice.ID, e.Staff.ID)
	return e, tables, seeded(baseline, takeSnapshot(t, e.DB, tables))
}

func TestDataTables_ErasureAndExportDoWhatTheyDeclare(t *testing.T) {
	e, tables, before := seededDataEnv(t)

	files := readDataArchive(t, reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL("/export"), http.StatusOK, e.SignedIn))
	report(t, exportProblems(before, files, tables))

	reqtest.ExpectStatus(t, http.MethodPost, e.clientURL(seedClient, "/erasure"), http.StatusOK, e.SignedIn)
	after := takeSnapshot(t, e.DB, tables)
	report(t, erasureProblems(before, after, tables))

	named(t, erasureProblems(before, after, altered("visits", func(d *client.DataTable) { d.Erased = []string{"notes"} })),
		"visits.notes is declared erased")
	named(t, erasureProblems(before, after, altered("visit_requests", func(d *client.DataTable) {
		d.Kept = map[string][]string{"untrue": {"note"}}
	})), "visit_requests.note is declared kept")
	named(t, erasureProblems(before, after, altered("visits", func(d *client.DataTable) { d.Deleted = true })),
		"visits: Deleted is true")
	named(t, exportProblems(before, files, altered("visits", func(d *client.DataTable) { d.ExportFile = "" })),
		"visits.notes: the export carries it is true")
	named(t, exportProblems(before, files, altered("client_notes", func(d *client.DataTable) { d.ExportFile = "" })),
		"client_notes.body: the export carries it is true")
	maps.DeleteFunc(files, func(name, _ string) bool { return strings.HasSuffix(name, ".pdf") })
	named(t, exportProblems(before, files, tables), "contracts.signed_pdf_object_path: the export carries it is false")
}

// Row-Level Security hides a row without saying so, so a file that comes out
// empty is the only sign that the export cannot read its table (#4038).
func TestExport_EveryFileCarriesARow(t *testing.T) {
	e := newDataEnv(t)
	seedDataTables(t, e.DB, e.Practice.ID, e.Staff.ID, practiceSeedStatements...)
	// An Owner the seed never names, so no policy keyed on authorship or
	// attachment can let a row through.
	bystander := e.As(e.Colleague(fixture.Owner()))

	files := readDataArchive(t, reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL("/export"), http.StatusOK, bystander))
	for name, content := range files {
		if !strings.HasSuffix(name, ".csv") {
			continue
		}
		records, err := csv.NewReader(strings.NewReader(content)).ReadAll()
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if len(records) < 2 {
			t.Errorf("%s carries no row: seed one in seedStatements or practiceSeedStatements, and if it is there, the Owner cannot read the table", name)
		}
	}
}

func TestDataTables_MergeMovesWhatItDeclares(t *testing.T) {
	e := newDataEnv(t)
	tables := client.DataTables()
	survivorID := e.attachedClient("Survivor", "survivor@example.com")
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET created_at = '2000-01-01Z' WHERE id = $1`, survivorID); err != nil {
		t.Fatal(err)
	}
	baseline := takeSnapshot(t, e.DB, tables)
	seedDataTables(t, e.DB, e.Practice.ID, e.Staff.ID)
	before := seeded(baseline, takeSnapshot(t, e.DB, tables))

	preview := reqtest.Expect[client.MergePreview](t, http.MethodGet,
		e.clientURL(survivorID, "/merge-preview?other="+seedClient), http.StatusOK, e.SignedIn)
	done := e.mergeOK(survivorID, client.MergeRequest{GivenName: "Survivor", OtherClientID: seedClient, EndPortalAccess: true})
	if done.Moved != preview.Moves {
		t.Errorf("merge moved %+v, preview said %+v", done.Moved, preview.Moves)
	}

	s := readSchema(t, e.DB)
	after := takeSnapshot(t, e.DB, tables)
	report(t, mergeProblems(s, before, after, survivorID, tables))
	named(t, mergeProblems(s, before, after, survivorID, altered("client_notes", func(d *client.DataTable) { d.Moves = false })),
		"client_notes: Moves is false")
	named(t, mergeProblems(s, before, after, survivorID, altered("idempotency_keys", func(d *client.DataTable) { d.Moves = true })),
		"idempotency_keys: Moves is true")
}

// deletionProblems compares the seeded rows with what the Deletion of a
// covered Practice left of them (#4696).
func deletionProblems(before, after snapshot, tables []client.DataTable) []string {
	var problems []string
	add := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }
	for _, d := range tables {
		goes := d.Deleted || d.AfterDeletion == ""
		for id, was := range before[d.Name] {
			is, stayed := after[d.Name][id]
			if stayed == goes {
				add("%s: declared gone after a covered Practice's Deletion is %t, and the Deletion did otherwise", d.Name, goes)
			}
			if !stayed {
				continue
			}
			for _, column := range slices.Concat(d.Erased, d.ErasedByDeletion) {
				if !empty(was[column]) && is[column] == was[column] {
					add("%s.%s is declared erased by a covered Practice's Deletion, and is still there", d.Name, column)
				}
			}
		}
	}
	slices.Sort(problems)
	return slices.Compact(problems)
}

func TestDataTables_ACoveredPracticesDeletionDoesWhatItDeclares(t *testing.T) {
	e, tables, before := seededDataEnv(t)
	// Erased by hand first, so the Deletion has a hold to finish as well.
	reqtest.ExpectStatus(t, http.MethodPost, e.clientURL(seedClient, "/erasure"), http.StatusOK, e.SignedIn)
	testdb.SeedActivity(t, e.DB, e.Practice.ID, activity.SubjectPractice, e.Practice.ID, string(activity.ActionBAAAccepted), activity.StaffActor(e.Staff.ID))
	testdb.SeedPendingDeletion(t, e.DB, e.Practice.ID)
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at) VALUES ($1, 'finalize', now() - interval '1 hour')`, e.Practice.ID); err != nil {
		t.Fatal(err)
	}

	worker := practicedeletion.Worker{Sender: &mail.FakeSender{}, Now: time.Now, AppBaseURL: "https://app.example.test", From: "a@b.test", ReplyTo: "a@b.test"}
	e.DB.RunAsRosterWorker(t, worker.ProcessPending)
	if got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT status::text || COALESCE(' ' || last_error, '') FROM practice_deletion_outbox WHERE practice_id = $1`, e.Practice.ID); got != "sent" {
		t.Fatalf("the finalization is %q, want it done", got)
	}

	after := takeSnapshot(t, e.DB, tables)
	report(t, deletionProblems(before, after, tables))
	named(t, deletionProblems(before, after, altered("visits", func(d *client.DataTable) { d.AfterDeletion = "untrue" })),
		"visits: declared gone")
	named(t, deletionProblems(before, after, altered("invoices", func(d *client.DataTable) { d.ErasedByDeletion = []string{"reference"} })),
		"invoices.reference is declared erased")
}
