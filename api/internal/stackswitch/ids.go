package stackswitch

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"math/rand/v2"
	"sync"

	"github.com/google/uuid"
)

// idSeed is where the repeatable ids start. Any fixed value does.
var idSeed = [32]byte{46, 60}

// IDs leaves uuid's random source alone with IDsVar unset, and on the stack
// replaces it with one that gives the same ids in the same order after every
// start. The database's own ids are simclock.RepeatIDs's.
//
// A Staff Invitation's token is one of these ids, so with the switch on
// anyone could work one out. That is why it takes the gate.
func IDs(ctx context.Context, getenv func(string) string, db *sql.DB) error {
	switch getenv(IDsVar) {
	case "":
		return nil
	case "1":
	default:
		return fmt.Errorf("stackswitch: %s must be 1 or unset, not %q", IDsVar, getenv(IDsVar))
	}
	if err := requireStack(ctx, getenv, db); err != nil {
		return err
	}
	uuid.SetRand(&lockedReader{from: rand.NewChaCha8(idSeed)})
	return nil
}

// lockedReader lets requests that run at once share a source that is not
// safe for that. uuid reads each id in one call, so no two ids mix.
type lockedReader struct {
	mu   sync.Mutex
	from io.Reader
}

func (r *lockedReader) Read(p []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.from.Read(p) //nolint:wrapcheck // an io.Reader hands on its source's error as it is
}
