package export_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const insertPreference = `INSERT INTO notification_preferences (identity_uid, engagement_id, muted) VALUES ($1, $2, true)`

func (e *env) writeNote(clientID, body string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.PracticeURL("/clients/"+clientID+"/notes"), http.StatusCreated,
		e.SignedIn, reqtest.JSON(client.NoteRequest{Body: body}))
}

func TestHandler_ExportsNotesReadableAndOfThisPracticeOnly(t *testing.T) {
	e := newEnv(t, fixture.WithClient())
	e.writeNote(e.Engagement.Client.ID, "- prefers the side door")
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	elsewhere := fixture.Engagement(t, e.DB, other)
	e.Exec(`INSERT INTO client_notes (practice_id, client_id, sealed_under_client_id, author_staff_id, body, created_at)
		 VALUES ($1, $2, $2, $3, '{}', now())`, other.ID, elsewhere.Client.ID, fixture.Staff(t, e.DB, other).ID)

	row := onlyRow(t, "client_note.csv", e.csvFile("client_note.csv"))

	if row.get("client_id") != e.Engagement.Client.ID || row.get("author_staff_id") != e.Staff.ID ||
		row.get("body") != "'- prefers the side door" || row.get("created_at") == "" || row.get("changed_at") != "" {
		t.Fatalf("row = %v", row.cells)
	}
}

func TestHandler_AnErasedClientHasNoNoteInTheExport(t *testing.T) {
	e := newEnv(t, fixture.WithClient())
	e.writeNote(e.Engagement.Client.ID, "Prefers the side door")
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure"), http.StatusOK, e.SignedIn)

	if rows := e.csvFile("client_note.csv"); len(rows) != 1 {
		t.Fatalf("client_note.csv = %v, want the header alone", rows)
	}
}

func TestHandler_ANoteThatWillNotOpenFailsTheExportAndRecordsNothing(t *testing.T) {
	e := newEnv(t, fixture.WithClient())
	e.writeNote(e.Engagement.Client.ID, "Prefers the side door")
	e.Exec(`DELETE FROM client_data_keys WHERE client_id = $1`, e.Engagement.Client.ID)

	reqtest.ExpectStatus(t, http.MethodGet, e.exportURL(), http.StatusInternalServerError, e.SignedIn)

	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'practice_data_exported'`); n != 0 {
		t.Fatalf("activity rows = %d, want none", n)
	}
}

func TestHandler_ExportsHowCareEndedAndThePracticesTerms(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.Exec(`UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = '2027-02-03', ending_reason = 'care_complete',
		        ending_note = 'Went well', status = 'completed', on_call_start_rule = 'gestational_week', on_call_start_week = 38 WHERE id = $1`,
		e.Engagement.ID)
	e.Exec(`INSERT INTO practice_payment_terms (practice_id, net_days) VALUES ($1, 15)`, e.Practice.ID)

	work := onlyRow(t, "engagement.csv", e.csvFile("engagement.csv"))
	if work.get("ending_reason") != "care_complete" || work.get("ending_note") != "Went well" ||
		work.get("birth_outcome") != "live_birth" || work.get("pregnancy_ended_on") != "2027-02-03" ||
		work.get("on_call_start_rule") != "gestational_week" || work.get("on_call_start_week") != "38" {
		t.Fatalf("engagement.csv row = %v", work.cells)
	}
	practice := onlyRow(t, "practice.csv", e.csvFile("practice.csv"))
	if practice.get("payment_terms_net_days") != "15" || practice.get("on_call_start_rule") != "gestational_week" ||
		practice.get("on_call_start_week") != "37" || practice.get("on_call_grace_days") != "14" {
		t.Fatalf("practice.csv row = %v", practice.cells)
	}
}

func TestHandler_ExportsMutedNotificationsUnderTheClientNotTheLogin(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.Exec(insertPreference, "login-never-exported", e.Engagement.ID)

	row := onlyRow(t, "notification_preference.csv", e.csvFile("notification_preference.csv"))

	if row.get("engagement_id") != e.Engagement.ID || row.get("client_id") != e.Engagement.Client.ID || row.get("muted") != "true" {
		t.Fatalf("row = %v", row.cells)
	}
}

// The handler already refuses everyone but an Owner, so only a query run as
// the app's own role can show what the policy admits.
func TestNotificationPreferences_OnlyThePracticesOwnerReadsThemAsStaff(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.Exec(insertPreference, "a-login", e.Engagement.ID)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	theirOwner := fixture.Staff(t, e.DB, other, fixture.Owner())

	cases := []struct {
		name, practiceID, staffID string
		want                      int
	}{
		{"the Practice's Owner", e.Practice.ID, e.Staff.ID, 1},
		{"its Admin", e.Practice.ID, e.Colleague(fixture.Admin()).ID, 0},
		{"its Doula", e.Practice.ID, e.Colleague(fixture.Doula()).ID, 0},
		{"another Practice's Owner", other.ID, theirOwner.ID, 0},
		{"another Practice's Owner naming this one", e.Practice.ID, theirOwner.ID, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			tx, err := e.DB.App.BeginTx(t.Context(), nil)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = tx.Rollback() }()
			if _, err := tx.ExecContext(t.Context(),
				`SELECT set_config('app.current_practice_id', $1, true), set_config('app.current_staff_id', $2, true)`,
				c.practiceID, c.staffID); err != nil {
				t.Fatal(err)
			}

			if got := testdb.Scalar[int](t, tx, `SELECT count(*) FROM notification_preferences`); got != c.want {
				t.Fatalf("rows read = %d, want %d", got, c.want)
			}
			changed, err := tx.ExecContext(t.Context(), `UPDATE notification_preferences SET muted = false`)
			if err != nil {
				t.Fatal(err)
			}
			if n, _ := changed.RowsAffected(); n != 0 {
				t.Fatalf("rows changed = %d, want none", n)
			}
		})
	}
}
