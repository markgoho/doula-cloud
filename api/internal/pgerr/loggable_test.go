package pgerr_test

import (
	"encoding/json/v2"
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func TestLoggable_KeepsAValueOutOfTheText(t *testing.T) {
	const name, withheld = "Jane Client", "value withheld"
	db := testdb.New(t).App
	var number int
	_, refused := db.ExecContext(t.Context(), `SELECT $1::text::date`, name)
	_, unencodable := db.ExecContext(t.Context(), `SELECT $1::int`, name)

	_, notANumber := strconv.Atoi(name)
	_, notADate := time.Parse(time.DateOnly, name)

	for what, tc := range map[string]struct {
		err  error
		want string
	}{
		"a value Postgres refused":        {refused, "value withheld (SQLSTATE 22007)"},
		"a parameter pgx could not send":  {unencodable, withheld},
		"a column that would not convert": {db.QueryRowContext(t.Context(), `SELECT $1::text`, name).Scan(&number), withheld},
		"text that is not a number":       {fmt.Errorf("units: %w", notANumber), withheld},
		"text that is not a date":         {fmt.Errorf("service date: %w", notADate), withheld},
	} {
		if tc.err == nil || !strings.Contains(tc.err.Error(), name) {
			t.Fatalf("%s: error = %v, want one that quotes the value, or this test proves nothing", what, tc.err)
		}
		if got := pgerr.Loggable(tc.err).Error(); strings.Contains(got, name) || !strings.Contains(got, tc.want) {
			t.Errorf("%s: Loggable = %q, want %q and no value", what, got, tc.want)
		}
	}
}

func TestLoggable_LeavesEveryOtherErrorAsItIs(t *testing.T) {
	if got := pgerr.Loggable(nil); got != nil {
		t.Errorf("Loggable(nil) = %v", got)
	}
	_, missing := testdb.New(t).App.ExecContext(t.Context(), `SELECT 1 FROM no_such_table`)
	if got := pgerr.Loggable(missing); got == nil || got.Error() != missing.Error() {
		t.Errorf("Loggable = %v, want %v", got, missing)
	}
}

func TestLoggable_WithholdsJSONThatDoesNotFit(t *testing.T) {
	var into struct {
		Units int `json:"units"`
	}
	err := json.Unmarshal([]byte(`{"units":"Jane Client"}`), &into)
	if got := pgerr.Loggable(err); got == nil || got.Error() != "a value could not be converted, value withheld" {
		t.Errorf("Loggable(%v) = %v, want the value withheld", err, got)
	}
}
