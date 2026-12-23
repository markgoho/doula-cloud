package engagement_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

const (
	detailDueBefore = "dueDateBefore"
	detailDueAfter  = "dueDateAfter"
)

// firstDue is a first due date; 2027-04-26 is 56 days after it and
// 2027-01-04 is 56 days before.
const firstDue = "2027-03-01"

func (e *env) overrideDueDate(date string, want int) dueDateResponseBody {
	e.T.Helper()
	return reqtest.Expect[dueDateResponseBody](e.T, http.MethodPut, e.engagementURL("/due-date"), want, e.SignedIn,
		reqtest.JSON(map[string]any{dueDateField: date, "override": true}))
}

// TestChangeDueDateHandler_StaysNearTheFirstDate proves the distance is
// measured from the first date the Engagement held, so several small moves
// meet the same refusal as one large one (#4318).
func TestChangeDueDateHandler_StaysNearTheFirstDate(t *testing.T) {
	e := newOwnerEnv(t, withEngagement(fixture.DueDate(firstDue)))

	e.changeDueDate("2027-04-01", http.StatusOK)
	e.changeDueDate("2027-04-26", http.StatusOK)
	if got := e.changeDueDate("2027-04-27", http.StatusConflict); got.Code != apierr.CodeDueDateTooFar {
		t.Fatalf("code = %q, want %s", got.Code, apierr.CodeDueDateTooFar)
	}
	e.changeDueDate("2027-01-04", http.StatusOK)
	e.changeDueDate("2027-01-03", http.StatusConflict)

	if got := e.storedDueDate(); got != "2027-01-04" {
		t.Fatalf("due date = %q, want the last one accepted", got)
	}
}

// TestChangeDueDateHandler_AFirstDateGivenLaterIsTheFirst covers an
// Engagement that held no due date when it began.
func TestChangeDueDateHandler_AFirstDateGivenLaterIsTheFirst(t *testing.T) {
	e := newOwnerEnv(t)

	e.changeDueDate(firstDue, http.StatusOK)

	e.changeDueDate("2028-03-01", http.StatusConflict)
}

// TestChangeDueDateHandler_OverrideIsAnOwnersOrAnAdmins walks the second act
// for a mistyped date, and what the Activity row says about it.
func TestChangeDueDateHandler_OverrideIsAnOwnersOrAnAdmins(t *testing.T) {
	for _, tc := range []struct {
		role   fixture.RoleCase
		wantOK bool
	}{
		{fixture.OwnerCase, true},
		{fixture.AdminCase, true},
		{fixture.EmployeeDoulaCase, false},
	} {
		t.Run(tc.role.Name, func(t *testing.T) {
			e := newEnv(t, signedInAs(tc.role.Opts...), withEngagement(fixture.DueDate(firstDue)))

			e.overrideDueDate("2028-03-01", okOrForbidden(tc.wantOK))

			if !tc.wantOK {
				if got := e.storedDueDate(); got != firstDue {
					t.Fatalf("due date = %q, want it unchanged", got)
				}
				return
			}
			assertDiff(t, readFactDiff(t, e.DB, e.Engagement.ID, "due_date_changed"), map[string]any{
				detailDueBefore: firstDue,
				detailDueAfter:  "2028-03-01",
				"overridden":    true,
			})
		})
	}
}

// TestBirthOutcome_NeverClearedOnceCompleted proves a reopen does not give
// back the clear, that a correction stays open, and that the database holds
// the rule without the handler.
func TestBirthOutcome_NeverClearedOnceCompleted(t *testing.T) {
	e := newOwnerEnv(t, withEngagement(fixture.DueDate(firstDue)))
	e.recordOutcome(outcomeBody(engagement.OutcomeLiveBirth, lossOn, false), http.StatusOK)
	if e.detail().BirthOutcomeKept {
		t.Fatal("birthOutcomeKept before the work was ever completed")
	}
	e.Exec(`UPDATE engagements SET status = 'completed', ending_reason = 'care_complete' WHERE id = $1`, e.Engagement.ID)
	e.Exec(`UPDATE engagements SET status = 'active', ending_reason = NULL WHERE id = $1`, e.Engagement.ID)

	body := e.recordOutcome(outcomeBody("", "", true), http.StatusConflict)
	if body.Message != engagement.MsgOutcomeKeptOnCompleted {
		t.Fatalf("message = %q", body.Message)
	}
	if !e.detail().BirthOutcomeKept {
		t.Fatal("birthOutcomeKept = false on reopened work")
	}
	e.recordOutcome(outcomeBody(engagement.OutcomeLoss, lossOn, true), http.StatusOK)

	for name, statement := range map[string]string{
		"clear":            `UPDATE engagements SET birth_outcome = NULL, pregnancy_ended_on = NULL WHERE id = $1`,
		"forget":           `UPDATE engagements SET ever_completed = false, birth_outcome = NULL, pregnancy_ended_on = NULL WHERE id = $1`,
		"a far date":       `UPDATE engagements SET due_date = '2028-06-01' WHERE id = $1`,
		"a new first date": `UPDATE engagements SET first_due_date = '2028-06-01', due_date = '2028-06-01' WHERE id = $1`,
	} {
		tx, err := e.DB.Admin.BeginTx(t.Context(), nil)
		if err != nil {
			t.Fatalf("begin: %v", err)
		}
		if _, err := tx.ExecContext(t.Context(), `SELECT set_config('app.allow_outcome_correction', 'on', true)`); err != nil {
			t.Fatalf("open the correction door: %v", err)
		}
		if _, err := tx.ExecContext(t.Context(), statement, e.Engagement.ID); err == nil {
			t.Errorf("%s: the database let it through", name)
		}
		if err := tx.Rollback(); err != nil {
			t.Fatalf("rollback: %v", err)
		}
	}
}
