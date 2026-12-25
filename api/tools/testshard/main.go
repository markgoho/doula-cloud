// Command testshard prints the packages one CI shard tests, separated by
// spaces (#3899). The shards together hold every package `go list`
// names, each one once.
//
// Usage, from api/:
//
//	go test $(go run ./tools/testshard -shard=1 -of=3)
package main

import (
	"cmp"
	"context"
	_ "embed"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

func main() {
	shard := flag.Int("shard", 1, "which shard to print, from 1")
	of := flag.Int("of", 1, "how many shards there are")
	flag.Parse()

	packages, err := listPackages(context.Background())
	if err == nil {
		var names []string
		if names, err = pick(packages, *shard, *of); err == nil {
			fmt.Println(strings.Join(names, " "))
			return
		}
	}
	fmt.Fprintf(os.Stderr, "testshard: %v\n", err)
	os.Exit(1)
}

// Package is one Go package and how long its tests are expected to take.
type Package struct {
	ImportPath string
	Seconds    float64
}

//go:embed seconds.txt
var measured string

// secondsPerTest stands in for the time of a package that was not measured:
// a package's time follows how many tests clone a database.
const secondsPerTest = 0.5

// parseSeconds reads seconds.txt: a package and its seconds on each line,
// and comments.
func parseSeconds(text string) (map[string]float64, error) {
	seconds := map[string]float64{}
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		name, value, _ := strings.Cut(line, " ")
		n, err := strconv.ParseFloat(value, 64)
		if err != nil {
			return nil, fmt.Errorf("seconds.txt line %q: %w", line, err)
		}
		seconds[name] = n
	}
	return seconds, nil
}

const listFormat = `{{.ImportPath}}{{"\t"}}{{.Dir}}{{range .TestGoFiles}}{{"\t"}}{{.}}{{end}}{{range .XTestGoFiles}}{{"\t"}}{{.}}{{end}}`

func listPackages(ctx context.Context) ([]Package, error) {
	cmd := exec.CommandContext(ctx, "go", "list", "-f", listFormat, "doula-cloud/api/...")
	cmd.Stderr = os.Stderr
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("go list: %w", err)
	}
	seconds, err := parseSeconds(measured)
	if err != nil {
		return nil, err
	}
	return parseList(string(out), seconds, os.ReadFile)
}

var testFunc = regexp.MustCompile(`(?m)^func Test`)

func parseList(out string, seconds map[string]float64, readFile func(string) ([]byte, error)) ([]Package, error) {
	var packages []Package
	for line := range strings.Lines(out) {
		fields := strings.Split(strings.TrimSpace(line), "\t")
		if len(fields) < 2 {
			return nil, fmt.Errorf("malformed go list line: %q", line)
		}
		tests := 0
		for _, name := range fields[2:] {
			src, err := readFile(filepath.Join(fields[1], name))
			if err != nil {
				return nil, fmt.Errorf("read %s: %w", name, err)
			}
			tests += len(testFunc.FindAllIndex(src, -1))
		}
		expected, ok := seconds[fields[0]]
		if !ok {
			expected = float64(tests) * secondsPerTest
		}
		packages = append(packages, Package{ImportPath: fields[0], Seconds: expected})
	}
	return packages, nil
}

// pick deals the packages out, longest first, each to the shard with
// the least time so far, and returns the import paths of one shard.
func pick(packages []Package, shard, of int) ([]string, error) {
	if of < 1 || shard < 1 || shard > of {
		return nil, fmt.Errorf("no shard %d of %d", shard, of)
	}
	sorted := slices.Clone(packages)
	slices.SortFunc(sorted, func(a, b Package) int {
		return cmp.Or(cmp.Compare(b.Seconds, a.Seconds), strings.Compare(a.ImportPath, b.ImportPath))
	})

	shards := make([][]string, of)
	load := make([]float64, of)
	for _, p := range sorted {
		least := slices.Index(load, slices.Min(load))
		shards[least] = append(shards[least], p.ImportPath)
		load[least] += max(p.Seconds, secondsPerTest)
	}
	names := shards[shard-1]
	if len(names) == 0 {
		return nil, fmt.Errorf("shard %d of %d has no package", shard, of)
	}
	return names, nil
}
