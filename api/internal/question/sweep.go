package question

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/clock"
)

// RetentionMonths is how long a question is kept, counted from when it was
// asked, and limitsKeptFor how long a rate limit's counters and refusals are,
// which hold a raw IP address. The Privacy Policy says both.
const (
	RetentionMonths = 24
	limitsKeptFor   = 24 * time.Hour
)

// Sweeper deletes each question past RetentionMonths and each limit's row past
// limitsKeptFor. It is an outbox.Processor, so the drain's one tick runs it.
// What the models cost is kept: it holds no words.
type Sweeper struct{}

// ProcessPending runs both sweeps behind the worker door their functions check.
func (Sweeper) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx, `SELECT sweep_qa_questions($1), sweep_qa_question_rate_limits($2)`,
		now.AddDate(0, -RetentionMonths, 0), now.Add(-limitsKeptFor)); err != nil {
		return fmt.Errorf("question: sweep: %w", err)
	}
	return nil
}
