package migrations

import (
	"maps"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// CI applies a migration before it deploys the code that goes with it, so for
// some minutes the revision already running meets the new schema. These tests
// hold a migration that takes something away to a line saying why that
// revision does not use it (#4396; docs/testing/api.md, "What the running
// revision still uses").

// removal is one thing an Up section drops, renames or revokes.
type removal struct{ object, statement string }

const identifier = `([A-Z0-9_."]+)`

var (
	drops         = regexp.MustCompile(`^DROP (?:FUNCTION|PROCEDURE|ROUTINE|TABLE|VIEW|MATERIALIZED VIEW|TYPE|DOMAIN|SEQUENCE|SCHEMA) (?:IF EXISTS )?(.+)$`)
	leadingName   = regexp.MustCompile(`^` + identifier)
	dropsColumn   = regexp.MustCompile(`^ALTER TABLE (?:IF EXISTS )?(?:ONLY )?` + identifier + ` DROP (?:COLUMN )?(?:IF EXISTS )?` + identifier)
	renamesColumn = regexp.MustCompile(`^ALTER TABLE (?:IF EXISTS )?(?:ONLY )?` + identifier + ` RENAME (?:COLUMN )?` + identifier + ` TO `)
	renames       = regexp.MustCompile(`^ALTER (?:FUNCTION|PROCEDURE|ROUTINE|TABLE|VIEW|MATERIALIZED VIEW|TYPE|DOMAIN|SEQUENCE|SCHEMA) (?:IF EXISTS )?(?:ONLY )?` + identifier + `.* RENAME (?:TO|VALUE|ATTRIBUTE|COLUMN) `)
	revokes       = regexp.MustCompile(`^REVOKE .* ON (?:FUNCTION |TABLE |ALL TABLES IN SCHEMA )?` + identifier + `.* FROM .*\b(?:APP_RUNTIME|OPS_RUNTIME|SITE_BUILDER)\b`)
	notAColumn    = regexp.MustCompile(`^ALTER TABLE .* (?:DROP|RENAME) CONSTRAINT `)

	attests = regexp.MustCompile(`(?m)^\s*-- previous revision: (\S+) .*#\d+`)
)

func removals(up string) []removal {
	var found []removal
	for _, stmt := range SplitStatements(up) {
		norm := strings.ToUpper(collapse(stmt))
		if m := drops.FindStringSubmatch(norm); m != nil {
			for _, object := range splitTopLevel(m[1]) {
				found = append(found, removal{leadingName.FindString(strings.TrimSpace(object)), norm})
			}
			continue
		}
		for _, action := range alterActions(norm) {
			if notAColumn.MatchString(action) {
				continue
			}
			if m := dropsColumn.FindStringSubmatch(action); m != nil {
				found = append(found, removal{m[1] + "." + m[2], action})
			} else if m := renamesColumn.FindStringSubmatch(action); m != nil {
				found = append(found, removal{m[1] + "." + m[2], action})
			} else if m := renames.FindStringSubmatch(action); m != nil {
				found = append(found, removal{m[1], action})
			} else if m := revokes.FindStringSubmatch(action); m != nil {
				found = append(found, removal{m[1], action})
			}
		}
	}
	return found
}

// unattested is every removal in up that no line accounts for.
func unattested(up string) []removal {
	attested := map[string]bool{}
	for _, m := range attests.FindAllStringSubmatch(up, -1) {
		attested[strings.ToUpper(m[1])] = true
	}
	return slices.DeleteFunc(removals(up), func(r removal) bool { return attested[r.object] })
}

// removedBeforeTheCheck are the timestamped migrations already applied when
// the check came. An applied migration is never edited, so they cannot take
// the line. The list is closed. Every five-digit migration is older.
var removedBeforeTheCheck = map[string]bool{
	"20261223080454_certification_statements.sql":     true,
	"20261223144403_outbox_row_per_recipient.sql":     true,
	"20261223152402_on_call_stretches.sql":            true,
	"20261223154234_enrollment_task_links.sql":        true,
	"20261223181201_family_picks.sql":                 true,
	"20261223184752_unnamed_objects.sql":              true,
	"20261223185227_credit_disputes.sql":              true,
	"20261223185541_recovery_vouch_names_no_role.sql": true,
}

func TestAMigrationSaysWhyTheRunningRevisionDoesNotUseWhatItRemoves(t *testing.T) {
	const closedAt = 8
	if len(removedBeforeTheCheck) != closedAt {
		t.Fatalf("removedBeforeTheCheck has %d migrations, want the %d it was closed at: a new one takes the line", len(removedBeforeTheCheck), closedAt)
	}
	excused := maps.Clone(removedBeforeTheCheck)
	for _, name := range migrationFiles(t) {
		if version, _, _ := strings.Cut(name, "_"); len(version) == len("00001") {
			continue
		}
		left := unattested(UpSection(readMigration(t, name)))
		if removedBeforeTheCheck[name] {
			if len(left) > 0 {
				delete(excused, name)
			}
			continue
		}
		for _, r := range left {
			t.Errorf(`%s takes away %s:

    %s

CI applies this before it deploys, so the doula-api and doula-ops revisions
already running meet the schema without it, and a request that uses it fails
until the deploy is done.

Take it away in two pull requests. The first stops the code using it. When
that one is merged and deployed, the second has this migration, with a line in
its Up section that names it:

    -- previous revision: %s unused since #<the first pull request>

To make a function again with another result, make it under a new name, move
the code over, then drop the old one.

If no revision that is running can use it for another reason, say the reason on
that line, with the issue number. See docs/testing/api.md, "What the running
revision still uses".`, name, r.object, r.statement, strings.ToLower(r.object))
		}
	}
	for name := range excused {
		t.Errorf("%s is on the closed list and removes nothing, or is not there; take it off", name)
	}
}

func TestRemovals(t *testing.T) {
	for up, want := range map[string][]string{
		`DROP FUNCTION unnamed_signed_pdfs(text[]);`:                               {"UNNAMED_SIGNED_PDFS"},
		`DROP FUNCTION IF EXISTS a(int, text), b(uuid) CASCADE;`:                   {"A", "B"},
		"drop table\n  old_things, older_things;":                                  {"OLD_THINGS", "OLDER_THINGS"},
		`DROP VIEW v; DROP TYPE k;`:                                                {"V", "K"},
		`ALTER TABLE t ADD COLUMN x int, DROP COLUMN y, DROP z;`:                   {"T.Y", "T.Z"},
		`ALTER TABLE t DROP COLUMN IF EXISTS y;`:                                   {"T.Y"},
		`ALTER TABLE t RENAME COLUMN a TO b;`:                                      {"T.A"},
		`ALTER TABLE t RENAME a TO b;`:                                             {"T.A"},
		`ALTER TABLE t RENAME TO u;`:                                               {"T"},
		`ALTER TYPE k RENAME VALUE 'a' TO 'b';`:                                    {"K"},
		`ALTER FUNCTION f(uuid, text) RENAME TO g;`:                                {"F"},
		`REVOKE SELECT, UPDATE ON t FROM app_runtime;`:                             {"T"},
		`REVOKE EXECUTE ON FUNCTION f(uuid) FROM PUBLIC, ops_runtime;`:             {"F"},
		`REVOKE EXECUTE ON FUNCTION f(uuid) FROM PUBLIC;`:                          nil,
		`ALTER TABLE t DROP CONSTRAINT c; ALTER TABLE t RENAME CONSTRAINT c TO d`:  nil,
		`ALTER TABLE t ALTER COLUMN c DROP DEFAULT, ALTER COLUMN d DROP NOT NULL;`: nil,
		`DROP INDEX i; DROP POLICY p ON t; DROP TRIGGER g ON t;`:                   nil,
		"-- DROP TABLE t;\nCREATE TABLE u (id int);":                               nil,
		`CREATE FUNCTION f() RETURNS void LANGUAGE sql AS $$ DROP TABLE t; $$;`:    nil,
	} {
		var got []string
		for _, r := range removals(up) {
			got = append(got, r.object)
		}
		if !slices.Equal(got, want) {
			t.Errorf("removals(%q) = %q, want %q", up, got, want)
		}
	}
}

func TestUnattested(t *testing.T) {
	const drop = "ALTER TABLE t DROP COLUMN a;\nDROP FUNCTION f(uuid);\n"
	for line, want := range map[string]int{
		"": 2,
		"-- previous revision: t.a unused since #4380\n":                                                       1,
		"-- previous revision: t.a unused since #4380\n-- previous revision: f no caller was merged (#4380)\n": 0,
		"-- previous revision: t.a unused\n":                                                                   2,
		"-- previous revision: t.b unused since #4380\n":                                                       2,
	} {
		if got := unattested(line + drop); len(got) != want {
			t.Errorf("after %q, %d are unattested (%v), want %d", line, len(got), got, want)
		}
	}
}
