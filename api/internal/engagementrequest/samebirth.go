package engagementrequest

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/engagementstatus"
	"doula-cloud/api/internal/practicetimezone"
)

// sameBirthDays is how near two dates of one Client's births are before they
// are one birth, dated twice: about six months, which no two births are.
const sameBirthDays = 180

// SameBirthResponse is the refusal of care for a birth the Client already has
// care for (ADR-0090). One birth is one Engagement and one Credit, so the
// answer names the Engagement that more care is added to.
type SameBirthResponse struct {
	Code         apierr.Code             `json:"code"`
	Message      string                  `json:"message"`
	EngagementID string                  `json:"engagementId"`
	Kind         engagementkind.Kind     `json:"kind"`
	Status       engagementstatus.Status `json:"status"`
}

const msgSameBirth = "This Client already has care for this birth. Adding to it doesn't use a Credit."

// sameBirthError carries the Engagement a Request repeats.
type sameBirthError struct{ care SameBirthResponse }

func (sameBirthError) Error() string {
	// coverage:ignore reason: every caller answers with writeSameBirth, never with these words
	return msgSameBirth
}

// refuseSameBirth returns a sameBirthError where clientID has care for the
// birth that this ask is for. With a due date, that is care whose birth is
// within sameBirthDays of it. Without one, it is care whose birth is still to
// come or was within engagementkind.CareDaysAfterBirth, the time care for a
// birth runs. A birth is dated by the day the pregnancy ended, else the due
// date; care with neither was started for a birth near the day it began. An
// Engagement entered in error was no care.
func refuseSameBirth(ctx context.Context, tx *sql.Tx, practiceID, clientID string, dueDate sql.NullString) error {
	today, err := practicetimezone.Today(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagementrequest: read the Practice's day: %w", err)
	}
	care := SameBirthResponse{Code: apierr.CodeSameBirth, Message: msgSameBirth}
	err = tx.QueryRowContext(ctx,
		`SELECT id, kind::text, status::text
		   FROM (SELECT e.id, e.kind, e.status, e.created_at,
		                COALESCE(e.pregnancy_ended_on, e.due_date, (e.created_at AT TIME ZONE p.timezone)::date) AS birth
		           FROM engagements e
		           JOIN practices p ON p.id = e.practice_id
		          WHERE e.client_id = $1 AND e.ending_reason IS DISTINCT FROM 'entered_in_error') care
		  WHERE CASE WHEN $2::date IS NULL THEN birth >= $3::date - $4::int
		             ELSE abs(birth - $2::date) <= $5 END
		  ORDER BY status = 'completed', birth DESC, created_at DESC
		  LIMIT 1`,
		clientID, dueDate, string(today), engagementkind.CareDaysAfterBirth, sameBirthDays,
	).Scan(&care.EngagementID, &care.Kind, &care.Status)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagementrequest: look for care for the same birth: %w", err)
	}
	return sameBirthError{care: care}
}

func writeSameBirth(w http.ResponseWriter, err sameBirthError) {
	apierr.WriteJSON(w, http.StatusConflict, err.care)
}
