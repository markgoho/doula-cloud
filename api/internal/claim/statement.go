package claim

import (
	"context"
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

// statementRefusal names the first rendering Doula whose Certification
// Statement stops a transaction about these lines from being sent now, empty
// when none does. It guards what a draft's Problems do not: a resend, a
// withdrawal, a status check, and the moment the outbox files a Claim.
func statementRefusal(ctx context.Context, tx *sql.Tx, practiceID string, lines []Line) (string, error) {
	today, err := superbill.PracticeToday(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	for _, l := range lines {
		reason, stops, err := programenrollment.StatementStops(ctx, tx, practiceID, l.RenderingStaffID, l.PayerID, today)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", wrap(err)
		}
		if stops {
			return l.RenderingName + ": " + reason.Text, nil
		}
	}
	return "", nil
}

func statementHolds(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View) bool {
	refusal, err := statementRefusal(ctx, c.Tx, c.PracticeID, view.Lines)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	if refusal != "" {
		refuse(w, refusal)
		return false
	}
	return true
}
