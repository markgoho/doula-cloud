package contracts

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"

	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/objectstore"
)

// SignedPDFSweeper deletes every stored Signed PDF its Contract does not name
// (#4292): what a signature left when it failed and could not delete its own
// upload. It is an outbox.Processor on the drain, as idempotency.Sweeper is.
// unnamed_signed_pdfs decides which those are, and never answers with the
// document of a signature still under way.
type SignedPDFSweeper struct {
	Store objectstore.ObjectStore
}

// ProcessPending deletes what it can and reports what it could not; the next
// tick finds those again.
func (s SignedPDFSweeper) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	// Listed before the database is asked, so every path here was uploaded
	// under a lock the question then waits out or skips.
	stored, err := s.Store.List(ctx, signedPDFPrefix)
	if err != nil {
		return fmt.Errorf("contracts: list signed pdfs: %w", err)
	}
	unnamed, err := dbtx.Strings(ctx, tx, `SELECT unnamed_signed_pdfs($1::text[])`, stored)
	if err != nil {
		return fmt.Errorf("contracts: find unnamed signed pdfs: %w", err)
	}
	var failed error
	deleted := 0
	for _, path := range unnamed {
		if err := s.Store.Delete(ctx, path); err != nil {
			failed = errors.Join(failed, fmt.Errorf("contracts: delete unnamed signed pdf: %w", err))
			continue
		}
		deleted++
	}
	if deleted > 0 {
		log.Printf("contracts: deleted %d signed PDFs that no Contract names", deleted)
	}
	return failed
}
