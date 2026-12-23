// Package storedobject keeps the object store in step with the rows that name
// its objects (#4292, #4335). An upload comes before the row that names it is
// saved, so a request that fails between the two leaves an object nothing can
// find or erase: Discard deletes it, and Sweeper deletes what Discard could not.
package storedobject

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log"
	"time"

	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/objectstore"
)

// The prefix of each kind of object the BFF stores. objects_no_row_names
// (20261223184752) says which row names an object of each, so a new kind is
// added there and to the outbox registrations.
const (
	SignedPDFs         = "contracts/"
	MessageAttachments = "messages/"
	EnrollmentTaskPDFs = "enrollment-tasks/"
	StaffPictures      = "staff-pictures/"
)

const discardTimeout = 10 * time.Second

// Put uploads r to path, which must never have been used before, and holds
// path until tx ends so that Sweeper leaves it alone meanwhile. The caller
// saves the row that names path on the same tx, and calls Discard if it
// cannot. When Put itself fails, it has already discarded.
func Put(ctx context.Context, tx *sql.Tx, store objectstore.ObjectStore, path, contentType string, r io.Reader) error {
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('stored-object|' || $1, 0))`, path); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("storedobject: hold %s: %w", path, err)
	}
	if err := store.Put(ctx, path, contentType, r); err != nil {
		Discard(ctx, tx, store, path)
		return fmt.Errorf("storedobject: put: %w", err)
	}
	return nil
}

// Discard deletes the upload of a request that failed. It rolls back first,
// because the middleware commits even on an error answer and a committed row
// must never name a deleted object.
func Discard(ctx context.Context, tx *sql.Tx, store objectstore.ObjectStore, path string) {
	dbtx.Rollback(tx)
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), discardTimeout)
	defer cancel()
	if err := store.Delete(ctx, path); err != nil {
		log.Printf("storedobject: delete the upload of a failed request: %v", err)
	}
}

// Sweeper deletes every object under Prefix that no row names. It is an
// outbox.Processor on the drain, as idempotency.Sweeper is. unnamed_objects
// decides which those are, and never answers with one whose upload is still
// under way.
type Sweeper struct {
	Store  objectstore.ObjectStore
	Prefix string
}

// ProcessPending deletes what it can and reports what it could not; the next
// tick finds those again. It logs each path, so that a restore of the
// database can find the objects to restore with it (docs/infrastructure.md,
// "Recovery point"). A path holds ids and no name.
func (s Sweeper) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	// Listed before the database is asked, so every path here was uploaded
	// under a lock the question then finds held or let go.
	stored, err := s.Store.List(ctx, s.Prefix)
	if err != nil {
		return fmt.Errorf("storedobject: list: %w", err)
	}
	unnamed, err := dbtx.Strings(ctx, tx, `SELECT unnamed_objects($1::text[])`, stored)
	if err != nil {
		return fmt.Errorf("storedobject: find unnamed under %s: %w", s.Prefix, err)
	}
	var failed error
	for _, path := range unnamed {
		if err := s.Store.Delete(ctx, path); err != nil {
			failed = errors.Join(failed, fmt.Errorf("storedobject: delete unnamed: %w", err))
			continue
		}
		log.Printf("storedobject: deleted %s, which no row names", path)
	}
	return failed
}
