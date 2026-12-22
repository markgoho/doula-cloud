// Command testshard prints the packages one CI shard tests, separated by
// spaces (#3899). The shards together hold every package `go list`
// names, each one once.
//
// Usage, from api/:
//
//	go test $(go run ./tools/testshard -shard=1 -of=3)
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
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

// Package is one Go package and how many Test functions it holds, which
// stands in for how long it takes: a package's time follows how many
// tests clone a database.
type Package struct {
	ImportPath string
	Tests      int
}

const listFormat = `{{.ImportPath}}{{"\t"}}{{.Dir}}{{range .TestGoFiles}}{{"\t"}}{{.}}{{end}}{{range .XTestGoFiles}}{{"\t"}}{{.}}{{end}}`

func listPackages(ctx context.Context) ([]Package, error) {
	cmd := exec.CommandContext(ctx, "go", "list", "-f", listFormat, "doula-cloud/api/...")
	cmd.Stderr = os.Stderr
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("go list: %w", err)
	}
	return parseList(string(out), os.ReadFile)
}

var testFunc = regexp.MustCompile(`(?m)^func Test`)

func parseList(out string, readFile func(string) ([]byte, error)) ([]Package, error) {
	var packages []Package
	for line := range strings.Lines(out) {
		fields := strings.Split(strings.TrimSpace(line), "\t")
		if len(fields) < 2 {
			return nil, fmt.Errorf("malformed go list line: %q", line)
		}
		p := Package{ImportPath: fields[0]}
		for _, name := range fields[2:] {
			src, err := readFile(filepath.Join(fields[1], name))
			if err != nil {
				return nil, fmt.Errorf("read %s: %w", name, err)
			}
			p.Tests += len(testFunc.FindAllIndex(src, -1))
		}
		packages = append(packages, p)
	}
	return packages, nil
}

// pick deals the packages out, most tests first, each to the shard with
// the fewest tests so far, and returns the import paths of one shard.
func pick(packages []Package, shard, of int) ([]string, error) {
	if of < 1 || shard < 1 || shard > of {
		return nil, fmt.Errorf("no shard %d of %d", shard, of)
	}
	sorted := slices.Clone(packages)
	slices.SortFunc(sorted, func(a, b Package) int {
		if a.Tests != b.Tests {
			return b.Tests - a.Tests
		}
		return strings.Compare(a.ImportPath, b.ImportPath)
	})

	shards := make([][]string, of)
	load := make([]int, of)
	for _, p := range sorted {
		least := slices.Index(load, slices.Min(load))
		shards[least] = append(shards[least], p.ImportPath)
		load[least] += max(p.Tests, 1)
	}
	names := shards[shard-1]
	if len(names) == 0 {
		return nil, fmt.Errorf("shard %d of %d has no package", shard, of)
	}
	return names, nil
}
