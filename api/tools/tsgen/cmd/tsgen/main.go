// Command tsgen writes app/src/lib/bff.generated.ts from the Go types the
// BFF encodes. Run it from api/: go run ./tools/tsgen/cmd/tsgen
package main

import (
	"fmt"
	"os"

	"doula-cloud/api/tools/tsgen"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	source, err := tsgen.Render(".")
	if err != nil {
		return fmt.Errorf("render: %w", err)
	}
	if err := os.WriteFile(tsgen.OutputPath("."), []byte(source), 0o600); err != nil {
		return fmt.Errorf("write: %w", err)
	}
	return nil
}
