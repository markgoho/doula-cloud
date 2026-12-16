package payerenrollment

import (
	"context"
	"database/sql"
	"fmt"
)

// Enrollment answers engagement.EligibilityEnrollment from the Practice's
// Payer enrollments: it is live when the Practice has a live enrollment, for
// the transaction type, with a payer the clearinghouse knows by the id given.
// The date it asks for is today.
type Enrollment struct{}

// Live reports whether the Practice has a live enrollment for transaction
// with the payer the clearinghouse calls chID.
func (Enrollment) Live(ctx context.Context, tx *sql.Tx, practiceID, chID, transaction string) (bool, error) {
	day, err := practiceToday(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, err
	}
	for _, p := range enrollable() {
		if chID != clearinghousePayerID(p, transaction) {
			continue
		}
		live, err := LiveOn(ctx, tx, practiceID, p.ID, transaction, day)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, fmt.Errorf("payerenrollment: %w", err)
		}
		if live {
			return true, nil
		}
	}
	return false, nil
}
