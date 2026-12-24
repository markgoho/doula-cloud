// Command schemadrift compares two pg_dump files, and exits 1 with one
// entry for each object they define differently (#4105).
//
// Usage, from api/:
//
//	go run ./tools/schemadrift <deployed.sql> <from-empty.sql>
package main

import (
	"fmt"
	"io"
	"os"

	"doula-cloud/api/internal/schemadrift"
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	const (
		same = iota
		different
		unusable
	)
	if len(args) != 2 {
		_, _ = fmt.Fprintln(stderr, "usage: schemadrift <deployed.sql> <from-empty.sql>")
		return unusable
	}
	dumps := make([]string, len(args))
	for i, path := range args {
		body, err := os.ReadFile(path) //nolint:gosec // G304: the caller names the two dumps to read
		if err != nil {
			_, _ = fmt.Fprintf(stderr, "schemadrift: %v\n", err)
			return unusable
		}
		dumps[i] = string(body)
	}
	compared, differences, err := schemadrift.Compare(dumps[0], dumps[1])
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "schemadrift: %v\n", err)
		return unusable
	}
	for _, d := range differences {
		_, _ = fmt.Fprintln(stdout, d)
	}
	if len(differences) > 0 {
		_, _ = fmt.Fprintf(stdout, "\n%d of %d objects differ (- deployed, + from empty in version order)\n", len(differences), compared)
		return different
	}
	_, _ = fmt.Fprintf(stdout, "no difference in %d objects\n", compared)
	return same
}
