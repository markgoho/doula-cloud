// Package schemadrift compares two pg_dump outputs object by object, so
// the deployed schema can be held to the one the migrations build from
// empty in version order (#4105).
package schemadrift

import (
	_ "embed"
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"
)

//go:embed pg_dump.args
var dumpArgs string

// DumpArgs returns the pg_dump arguments both dumps are made with.
// scripts/schema-drift.sh reads the same file.
func DumpArgs() []string {
	return strings.Fields(dumpArgs)
}

var (
	header       = regexp.MustCompile(`(?m)^--\n-- Name: (.*); Type: (.*); Schema: .*; Owner: .*\n--\n`)
	epilogue     = regexp.MustCompile(`(?m)^--\n-- PostgreSQL database dump complete\n--\n`)
	sessionState = regexp.MustCompile(`(?m)^SET default_(tablespace|table_access_method) = .*;\n`)
)

// theSchemaItself names the entries for public itself. No migration makes
// or grants on it, and Cloud SQL adds a grant of its own to it (#2408).
var theSchemaItself = []string{"SCHEMA public", "COMMENT SCHEMA public", "ACL SCHEMA public"}

// Compare returns how many objects it compared, and one entry for each
// object the two dumps define differently. The order of objects, of a
// table's columns, of an enum's labels and of one object's grants is not a
// difference: it follows the order migrations ran in, and for columns and
// labels no later migration can put it right.
func Compare(deployed, fromEmpty string) (compared int, differences []string, err error) {
	have, err := objects(deployed)
	if err != nil {
		return 0, nil, fmt.Errorf("deployed schema: %w", err)
	}
	want, err := objects(fromEmpty)
	if err != nil {
		return 0, nil, fmt.Errorf("schema from empty: %w", err)
	}

	all := maps.Clone(have)
	maps.Copy(all, want)
	for _, name := range slices.Sorted(maps.Keys(all)) {
		if d := describe(have[name], want[name]); d != "" {
			differences = append(differences, name+": "+d)
		}
	}
	return len(all), differences, nil
}

func objects(dump string) (map[string][]string, error) {
	end := epilogue.FindStringIndex(dump)
	if end == nil {
		return nil, errors.New("the dump has no end")
	}
	dump = dump[:end[0]]

	found := map[string][]string{}
	heads := header.FindAllStringSubmatchIndex(dump, -1)
	for i, h := range heads {
		next := len(dump)
		if i+1 < len(heads) {
			next = heads[i+1][0]
		}
		kind := dump[h[4]:h[5]]
		name := kind + " " + dump[h[2]:h[3]]
		if slices.Contains(theSchemaItself, name) {
			continue
		}
		found[name] = append(found[name], normalize(kind, dump[h[1]:next]))
	}
	if len(found) == 0 {
		return nil, errors.New("the dump holds no object")
	}
	lines := make(map[string][]string, len(found))
	for name, bodies := range found {
		slices.Sort(bodies)
		lines[name] = strings.Split(strings.Join(bodies, "\n"), "\n")
	}
	return lines, nil
}

func normalize(kind, body string) string {
	body = strings.TrimSpace(sessionState.ReplaceAllString(body, ""))
	switch kind {
	case "TABLE", "TYPE", "ACL":
		lines := strings.Split(body, "\n")
		for i, line := range lines {
			lines[i] = strings.TrimSuffix(line, ",")
		}
		slices.Sort(lines)
		return strings.Join(lines, "\n")
	default:
		return body
	}
}

func describe(have, want []string) string {
	switch {
	case slices.Equal(have, want):
		return ""
	case want == nil:
		return "only in the deployed schema" + marked("-", have)
	case have == nil:
		return "missing from the deployed schema" + marked("+", want)
	}
	removed, added := without(have, want), without(want, have)
	if len(removed)+len(added) == 0 {
		return "differs in the order of its lines" + marked("-", have) + marked("+", want)
	}
	return "differs" + marked("-", removed) + marked("+", added)
}

// without returns lines less one occurrence of each line in other.
func without(lines, other []string) []string {
	left := map[string]int{}
	for _, line := range other {
		left[line]++
	}
	var rest []string
	for _, line := range lines {
		if left[line] > 0 {
			left[line]--
			continue
		}
		rest = append(rest, line)
	}
	return rest
}

func marked(sign string, lines []string) string {
	var b strings.Builder
	for _, line := range lines {
		b.WriteString("\n    " + sign + " " + line)
	}
	return b.String()
}
