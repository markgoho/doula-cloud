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

	"doula-cloud/api/internal/clock"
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

// PageSize is how many objects one run of a Sweeper reads: the most GCS gives
// for one list request.
const PageSize = 1000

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

// Sweeper deletes the objects under Prefix that no row names, one page of the
// bucket a run, and starts again after the last page. It is an
// outbox.Processor on the drain, as idempotency.Sweeper is. unnamed_objects
// decides which those are, and never answers with one whose upload is still
// under way.
type Sweeper struct {
	Store  objectstore.ObjectStore
	Prefix string
}

// ProcessPending deletes what it can. A file the store refuses to delete
// (objectstore.ErrRefused) is skipped, and tried again on each pass. Any other
// failure is the store's and not a file's, and so are more than MaxRefused
// such files, or access denied to several and none deleted: the run fails and
// keeps its place. It logs each path, so that a
// restore of the database can find the objects to restore with it
// (docs/infrastructure.md, "Recovery point"). A path holds ids and no name.
func (s Sweeper) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx, `INSERT INTO stored_object_sweeps (prefix) VALUES ($1) ON CONFLICT DO NOTHING`, s.Prefix); err != nil {
		return fmt.Errorf("storedobject: start sweeping %s: %w", s.Prefix, err)
	}
	var from string
	err := tx.QueryRowContext(ctx, `SELECT next_path FROM stored_object_sweeps WHERE prefix = $1 FOR UPDATE SKIP LOCKED`, s.Prefix).Scan(&from)
	if errors.Is(err, sql.ErrNoRows) {
		return nil // another drain is on this page
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("storedobject: read where %s was left: %w", s.Prefix, err)
	}

	// Listed before the database is asked, so every path here was uploaded
	// under a lock the question then finds held or let go.
	stored, err := s.Store.List(ctx, s.Prefix, from, PageSize)
	if err != nil {
		return fmt.Errorf("storedobject: list: %w", err)
	}
	unnamed, err := dbtx.Strings(ctx, tx, `SELECT unnamed_objects($1::text[])`, stored)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("storedobject: find unnamed under %s: %w", s.Prefix, err)
	}
	refused, err := readRefusals(ctx, tx, s.Prefix)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	now, deleted, denied := clock.Now(ctx), 0, 0
	var denial error
	for _, path := range unnamed {
		err := s.Store.Delete(ctx, path)
		switch {
		case err == nil:
			deleted++
			log.Printf("storedobject: deleted %s, which no row names", path)
		case errors.Is(err, objectstore.ErrRefused):
			if refused.add(path, now, err); len(refused) > MaxRefused {
				return fmt.Errorf("storedobject: the store refuses more than %d files under %s: %w", MaxRefused, s.Prefix, err)
			}
			if errors.Is(err, objectstore.ErrDenied) {
				denied, denial = denied+1, err
			}
		default:
			return fmt.Errorf("storedobject: delete unnamed: %w", err)
		}
	}
	if denied > 1 && deleted == 0 {
		return fmt.Errorf("storedobject: access denied to every file tried under %s, %d of them: %w", s.Prefix, denied, denial)
	}
	// unnamed_objects gives at most 200, so a page that a file was deleted
	// from may hold more. The next run reads it again.
	if deleted == 0 {
		if err := s.goOn(ctx, tx, from, stored, refused); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return refused.report(ctx, tx, s.Prefix)
}

// goOn moves the sweep past the page it has finished with, which began at
// from.
func (s Sweeper) goOn(ctx context.Context, tx *sql.Tx, from string, stored []string, refused refusals) error {
	next := ""
	if len(stored) == PageSize {
		next = stored[PageSize-1]
	}
	if _, err := tx.ExecContext(ctx, `UPDATE stored_object_sweeps SET next_path = $2 WHERE prefix = $1`, s.Prefix, next); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("storedobject: note where %s was left: %w", s.Prefix, err)
	}
	return refused.forget(ctx, tx, from, next)
}
