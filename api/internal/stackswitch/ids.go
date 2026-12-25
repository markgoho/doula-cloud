package stackswitch

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// nextID draws from simclock.RepeatIDs's count. The search_path that points
// at it is a role's, so the function is named in full.
const nextID = `SELECT uuid_send(sim.gen_random_uuid())`

const idTimeout = 5 * time.Second

// IDs leaves uuid's random source alone with IDsVar unset. On the stack it
// replaces that with the database's own count (simclock.RepeatIDs), so an id
// the BFF makes and one a column's DEFAULT makes come from one place, the same
// on every run, and a seed that moves the count moves both. It returns what
// releases the source.
//
// The source has a pool of its own, because an id is often drawn inside a
// request's transaction (Clock says why that can't wait on the request pool).
//
// A Staff Invitation's token is one of these ids, so with the switch on
// anyone could work one out. That is why it takes the gate.
func IDs(ctx context.Context, getenv func(string) string, db *sql.DB) (func() error, error) {
	switch getenv(IDsVar) {
	case "":
		return closeNothing, nil
	case "1":
	default:
		return nil, fmt.Errorf("stackswitch: %s must be 1 or unset, not %q", IDsVar, getenv(IDsVar))
	}
	if err := requireStack(ctx, getenv, db); err != nil {
		return nil, err
	}
	own, err := sql.Open("pgx", getenv(DatabaseURLVar))
	if err != nil {
		// coverage:ignore reason: pgx's sql.Open never fails; it connects on first use
		return nil, fmt.Errorf("stackswitch: open the ids' pool: %w", err)
	}
	own.SetMaxOpenConns(1)
	if err := own.PingContext(ctx); err != nil {
		_ = own.Close()
		return nil, fmt.Errorf("stackswitch: reach the ids: %w", err)
	}
	uuid.SetRand(databaseIDs{own})
	return own.Close, nil
}

// databaseIDs reads the database's next id. uuid asks for the 16 bytes of
// each id in one call.
type databaseIDs struct{ own *sql.DB }

func (d databaseIDs) Read(p []byte) (int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), idTimeout)
	defer cancel()
	var id []byte
	if err := d.own.QueryRowContext(ctx, nextID).Scan(&id); err != nil {
		return 0, fmt.Errorf("stackswitch: draw an id: %w", err)
	}
	return copy(p, id), nil
}
