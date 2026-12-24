package storedobject

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"time"

	"doula-cloud/api/internal/clock"
)

// MaxRefused is how many files of one kind the store may refuse to delete
// before the sweep of that kind fails. More than this is a fault in the
// bucket or in the runtime's access to it, not files to skip.
const MaxRefused = 20

const reportEvery = 24 * time.Hour

// refusal is a file the store refuses to delete. seen is this run's answer.
type refusal struct {
	since, reportedAt time.Time
	seen              error
}

type refusals map[string]*refusal

func readRefusals(ctx context.Context, tx *sql.Tx, prefix string) (refusals, error) {
	rows, err := tx.QueryContext(ctx, `SELECT path, refused_since, reported_at FROM refused_stored_objects WHERE prefix = $1`, prefix)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("storedobject: read what is refused under %s: %w", prefix, err)
	}
	defer func() { _ = rows.Close() }()
	known := refusals{}
	for rows.Next() {
		var path string
		var r refusal
		if err := rows.Scan(&path, &r.since, &r.reportedAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("storedobject: scan what is refused under %s: %w", prefix, err)
		}
		known[path] = &r
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("storedobject: read what is refused under %s: %w", prefix, err)
	}
	return known, nil
}

func (known refusals) add(path string, now time.Time, err error) {
	if known[path] == nil {
		known[path] = &refusal{since: now}
	}
	known[path].seen = err
}

// forget drops each file from from to last ("" is the end) that this run,
// which tried every unnamed file there, was not refused.
func (known refusals) forget(ctx context.Context, tx *sql.Tx, from, last string) error {
	for path, r := range known {
		if r.seen != nil || path < from || (last != "" && path > last) {
			continue
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM refused_stored_objects WHERE path = $1`, path); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("storedobject: forget %s: %w", path, err)
		}
		delete(known, path)
	}
	return nil
}

// report logs each file refused in this run that was not reported in the last
// day. docs/infrastructure.md, "A file the store refuses to delete", names
// the line.
func (known refusals) report(ctx context.Context, tx *sql.Tx, prefix string) error {
	now := clock.Now(ctx)
	for path, r := range known {
		if r.seen == nil || now.Sub(r.reportedAt) < reportEvery {
			continue
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO refused_stored_objects (path, prefix, refused_since, reported_at) VALUES ($1, $2, $3, $4)
			 ON CONFLICT (path) DO UPDATE SET reported_at = EXCLUDED.reported_at`, path, prefix, r.since, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("storedobject: note that %s is refused: %w", path, err)
		}
		log.Printf("storedobject: the store refuses to delete %s, since %s, one of %d under %s: %v",
			path, r.since.UTC().Format(time.RFC3339), len(known), prefix, r.seen)
	}
	return nil
}
