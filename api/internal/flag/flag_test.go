package flag

import (
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

func TestRegistered_EachFlagHasItsOwnKeyADescriptionAndAnIssue(t *testing.T) {
	seen := map[Key]bool{}
	for _, f := range Registered() {
		if f.Key() == "" || strings.TrimSpace(f.Description()) == "" || f.Issue() <= 0 {
			t.Errorf("Flag %+v is missing its key, its description or the issue that owns it", f)
		}
		if seen[f.Key()] {
			t.Errorf("key %q is registered twice", f.Key())
		}
		seen[f.Key()] = true
	}
}

func TestByKey_FindsARegisteredFlagAndNoOther(t *testing.T) {
	if f, ok := ByKey(Example.Key()); !ok || f != Example {
		t.Errorf("ByKey(%q) = %+v, %v", Example.Key(), f, ok)
	}
	if _, ok := ByKey("never-registered"); ok {
		t.Error("ByKey found a key nothing registers")
	}
	if !slices.Contains(Keys(), Example.Key()) {
		t.Errorf("Keys() = %v, want it to hold %q", Keys(), Example.Key())
	}
}

func listInSegment(t *testing.T, db *testdb.DB, practiceID string) string {
	t.Helper()
	id := testdb.Scalar[string](t, db.Admin, `INSERT INTO segments (name) VALUES ('Founding') RETURNING id`)
	testdb.Exec(t, db, `INSERT INTO segment_practices (segment_id, practice_id) VALUES ($1, $2)`, id, practiceID)
	return id
}

func TestEnabled(t *testing.T) {
	db := testdb.New(t)
	practice := testdb.SeedPractice(t, db, "Rooted")
	other := testdb.SeedPractice(t, db, "Other")
	segment := listInSegment(t, db, practice)

	for _, tc := range []struct {
		name             string
		setUp            string
		args             []any
		practice, others bool
		everyone         bool
	}{
		{name: "no row", setUp: `SELECT 1`},
		{name: "off for everyone", setUp: `INSERT INTO flags VALUES ($1, false)`, args: []any{Example.Key()}},
		{name: "on for everyone", setUp: `INSERT INTO flags VALUES ($1, true)`, args: []any{Example.Key()}, practice: true, others: true, everyone: true},
		{name: "the Practice listed", setUp: `INSERT INTO flag_practices VALUES ($1, $2)`, args: []any{Example.Key(), practice}, practice: true},
		{name: "in a listed Segment", setUp: `INSERT INTO flag_segments VALUES ($1, $2)`, args: []any{Example.Key(), segment}, practice: true},
		{name: "in a Segment another Flag lists", setUp: `INSERT INTO flag_segments VALUES ('another', $1)`, args: []any{segment}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			testdb.Exec(t, db, `TRUNCATE flags, flag_practices, flag_segments`)
			testdb.Exec(t, db, tc.setUp, tc.args...)

			if got := Enabled(t.Context(), db.App, Example, practice); got != tc.practice {
				t.Errorf("Enabled = %v, want %v", got, tc.practice)
			}
			if got := Enabled(t.Context(), db.App, Example, other); got != tc.others {
				t.Errorf("Enabled for another Practice = %v, want %v", got, tc.others)
			}
			if got := EnabledForEveryone(t.Context(), db.App, Example); got != tc.everyone {
				t.Errorf("EnabledForEveryone = %v, want %v", got, tc.everyone)
			}
		})
	}
}

func TestEnabled_IsFalseWithNoPracticeEvenWhenOnForEveryone(t *testing.T) {
	db := testdb.New(t)
	testdb.Exec(t, db, `INSERT INTO flags VALUES ($1, true)`, Example.Key())

	if Enabled(t.Context(), db.App, Example, "") {
		t.Error("Enabled = true with no Practice, want false")
	}
}

func TestEnabled_IsFalseWhenTheDatabaseCannotAnswer(t *testing.T) {
	db := testdb.New(t)
	practice := testdb.SeedPractice(t, db, "Rooted")
	testdb.Exec(t, db, `INSERT INTO flags VALUES ($1, true)`, Example.Key())
	testdb.Exec(t, db, `REVOKE EXECUTE ON FUNCTION flags_on_for_practice(uuid) FROM app_runtime`)

	if Enabled(t.Context(), db.App, Example, practice) {
		t.Error("Enabled = true on a database error, want false")
	}
	if EnabledForEveryone(t.Context(), db.App, Example) {
		t.Error("EnabledForEveryone = true on a database error, want false")
	}
}

func TestOnFor_LeavesOutAKeyNothingRegisters(t *testing.T) {
	db := testdb.New(t)
	practice := testdb.SeedPractice(t, db, "Rooted")
	testdb.Exec(t, db, `INSERT INTO flags VALUES ('removed-last-year', true), ($1, true)`, Example.Key())

	on, err := OnFor(t.Context(), db.App, practice)

	if err != nil || !slices.Equal(on, []Key{Example.Key()}) {
		t.Errorf("OnFor = %v, %v, want only %q", on, err, Example.Key())
	}
}

func TestFlagTables_DoulaAPICanNeitherReadNorWriteThem(t *testing.T) {
	db := testdb.New(t)
	for _, table := range []string{"flags", "flag_practices", "flag_segments", "segments", "segment_practices"} {
		for _, privilege := range []string{"SELECT", "INSERT", "UPDATE", "DELETE"} {
			for _, role := range []string{"app_runtime", "ops_runtime"} {
				if testdb.Scalar[bool](t, db.Admin, `SELECT has_table_privilege($1, $2, $3)`, role, table, privilege) {
					t.Errorf("%s holds %s on %s, want it to go through a function", role, privilege, table)
				}
			}
		}
	}
}
