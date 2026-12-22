package main

import (
	"errors"
	"slices"
	"testing"
)

func TestPick_ShardsOfThisModuleHoldEveryPackageOnce(t *testing.T) {
	packages, err := listPackages(t.Context())
	if err != nil {
		t.Fatalf("listPackages: %v", err)
	}
	var want []string
	for _, p := range packages {
		want = append(want, p.ImportPath)
	}
	slices.Sort(want)
	if !slices.Contains(want, "doula-cloud/api/tools/testshard") {
		t.Fatalf("go list left out this package: %v", want)
	}

	for _, of := range []int{1, 2, 3, 4} {
		var got []string
		for shard := 1; shard <= of; shard++ {
			names, err := pick(packages, shard, of)
			if err != nil {
				t.Fatalf("pick(%d, %d): %v", shard, of, err)
			}
			got = append(got, names...)
		}
		slices.Sort(got)
		if !slices.Equal(got, want) {
			t.Errorf("%d shards hold %d packages, want each of %d once", of, len(got), len(want))
		}
	}
}

func TestPick_BalancesByTestCount(t *testing.T) {
	packages := []Package{{"small", 2}, {"none", 0}, {"large", 9}, {"middle", 6}, {"other", 3}}
	for shard, want := range [][]string{{"large", "small"}, {"middle", "other", "none"}} {
		got, err := pick(packages, shard+1, 2)
		if err != nil {
			t.Fatalf("pick: %v", err)
		}
		if !slices.Equal(got, want) {
			t.Errorf("shard %d = %v, want %v", shard+1, got, want)
		}
	}
}

func TestPick_RefusesAShardThatWouldTestNothing(t *testing.T) {
	packages := []Package{{"only", 1}}
	for _, c := range [][2]int{{0, 1}, {2, 1}, {1, 0}, {2, 2}} {
		if names, err := pick(packages, c[0], c[1]); err == nil {
			t.Errorf("pick(%d, %d) = %v, want an error", c[0], c[1], names)
		}
	}
}

func TestParseList_CountsTestFunctionsInBothKindsOfTestFile(t *testing.T) {
	files := map[string]string{
		"/m/a/a_test.go":  "package a\n\nfunc TestOne(t *testing.T) {}\n\nfunc helper() {}\n",
		"/m/a/ax_test.go": "package a_test\n\nfunc TestTwo(t *testing.T) {}\n",
	}
	read := func(name string) ([]byte, error) {
		src, ok := files[name]
		if !ok {
			return nil, errors.New("no such file")
		}
		return []byte(src), nil
	}

	got, err := parseList("m/a\t/m/a\ta_test.go\tax_test.go\nm/b\t/m/b\n", read)
	if err != nil {
		t.Fatalf("parseList: %v", err)
	}
	if want := []Package{{"m/a", 2}, {"m/b", 0}}; !slices.Equal(got, want) {
		t.Errorf("parseList = %v, want %v", got, want)
	}

	for _, bad := range []string{"m/a\n", "m/a\t/m/a\tgone_test.go\n"} {
		if _, err := parseList(bad, read); err == nil {
			t.Errorf("parseList(%q) returned no error", bad)
		}
	}
}
