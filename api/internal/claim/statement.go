package claim

import (
	"context"
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

// statementRefusal says which Certification Statement, a rendering Doula's or
// the group's, stops a transaction about these lines from being sent now,
// empty when none does. It guards what a draft's Problems do not: a resend, a
// withdrawal, a status check, and the moment the outbox files a Claim. The
// date of service counts only where the payer is asked to pay: a withdrawal
// gives money back, so a gap in the statements never holds one.
func statementRefusal(ctx context.Context, tx *sql.Tx, practiceID string, lines []Line, asksToPay bool) (string, error) {
	today, err := superbill.PracticeToday(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	for _, l := range lines {
		sending := programenrollment.Sending{StaffID: l.RenderingStaffID, PayerID: l.PayerID, SentOn: today}
		if asksToPay {
			sending.ServiceDate = l.ServiceDate
		}
		reason, stops, err := programenrollment.StatementStops(ctx, tx, practiceID, sending)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", wrap(err)
		}
		if stops && reason.OfGroup() {
			return reason.Text, nil
		}
		if stops {
			return l.RenderingName + ": " + reason.Text, nil
		}
	}
	return "", nil
}

func statementHolds(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View, asksToPay bool) bool {
	refusal, err := statementRefusal(ctx, c.Tx, c.PracticeID, view.Lines, asksToPay)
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
