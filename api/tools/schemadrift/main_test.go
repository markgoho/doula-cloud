package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func dumpFile(t *testing.T, body string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "dump.sql")
	text := "--\n-- Name: f(); Type: FUNCTION; Schema: public; Owner: -\n--\n\n" + body + "\n\n--\n-- PostgreSQL database dump complete\n--\n"
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatalf("write dump: %v", err)
	}
	return path
}

func TestRun(t *testing.T) {
	one, two := dumpFile(t, "SELECT 1;"), dumpFile(t, "SELECT 2;")
	notADump := filepath.Join(t.TempDir(), "empty.sql")
	if err := os.WriteFile(notADump, nil, 0o600); err != nil {
		t.Fatalf("write empty file: %v", err)
	}

	cases := map[string]struct {
		args []string
		code int
		says string
	}{
		"the same schema":     {[]string{one, dumpFile(t, "SELECT 1;")}, 0, "no difference in 1 objects"},
		"another definition":  {[]string{one, two}, 1, "FUNCTION f(): differs\n    - SELECT 1;\n    + SELECT 2;"},
		"a dump with no end":  {[]string{notADump, two}, 2, "deployed schema: the dump has no end"},
		"a file that is gone": {[]string{one, notADump + ".gone"}, 2, "no such file"},
		"one file only":       {[]string{one}, 2, "usage:"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			var out strings.Builder
			if code := run(c.args, &out, &out); code != c.code {
				t.Errorf("exit code %d, want %d", code, c.code)
			}
			if !strings.Contains(out.String(), c.says) {
				t.Errorf("wrote %q, want it to say %q", out.String(), c.says)
			}
		})
	}
}
