package staffauth_test

import (
	"database/sql"
	"strings"
	"testing"

	"doula-cloud/api/internal/authntest"
)

type storedSource struct{ source, medium, campaign, content sql.NullString }

func readSource(t *testing.T, e *signupEnv, practiceID string) storedSource {
	t.Helper()
	var s storedSource
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT utm_source, utm_medium, utm_campaign, utm_content FROM practices WHERE id = $1`, practiceID,
	).Scan(&s.source, &s.medium, &s.campaign, &s.content); err != nil {
		t.Fatalf("read signup source: %v", err)
	}
	return s
}

func tag(value string) sql.NullString { return sql.NullString{String: value, Valid: true} }

func TestSignupHandler_StoresTheSourceItWasSent(t *testing.T) {
	e := newSignupEnv(t, authntest.Verifier{UID: "tagged-owner", Email: jamieEmail})
	body := founder("Tagged Doulas")
	body.UTMSource, body.UTMMedium, body.UTMCampaign, body.UTMContent = "fb-group", "social", "january", "Post 2 — ☺"

	out := e.signUp(body)

	want := storedSource{tag("fb-group"), tag("social"), tag("january"), tag("Post 2 — ☺")}
	if got := readSource(t, e, out.PracticeID); got != want {
		t.Errorf("source = %+v, want %+v", got, want)
	}
}

func TestSignupHandler_NoTagNeverFailsASignupAndStoresNull(t *testing.T) {
	for name, sent := range map[string]string{"absent": "", "blank": "   ", "control characters only": "\x00\n\t"} {
		t.Run(name, func(t *testing.T) {
			e := newSignupEnv(t, authntest.Verifier{UID: "untagged-owner", Email: jamieEmail})
			body := founder("Untagged Doulas")
			body.UTMSource, body.UTMContent = sent, sent

			out := e.signUp(body)

			if got := readSource(t, e, out.PracticeID); got != (storedSource{}) {
				t.Errorf("source = %+v, want all null", got)
			}
		})
	}
}

func TestSignupHandler_AnOddOrOverLongTagIsStoredBounded(t *testing.T) {
	e := newSignupEnv(t, authntest.Verifier{UID: "odd-owner", Email: jamieEmail})
	body := founder("Odd Doulas")
	body.UTMSource = strings.Repeat("é", 500)
	body.UTMMedium = "a\x00b\r\nc"
	body.UTMCampaign = strings.Repeat("x", 199) + " tail"
	body.UTMContent = "'; DROP TABLE practices; --"

	out := e.signUp(body)

	want := storedSource{
		tag(strings.Repeat("é", 200)),
		tag("abc"),
		tag(strings.Repeat("x", 199)),
		tag("'; DROP TABLE practices; --"),
	}
	if got := readSource(t, e, out.PracticeID); got != want {
		t.Errorf("source = %+v, want %+v", got, want)
	}
}

func TestPracticeSource_CannotBeChangedAfterSignup(t *testing.T) {
	e := newSignupEnv(t, authntest.Verifier{UID: "fixed-owner", Email: jamieEmail})
	body := founder("Fixed Doulas")
	body.UTMSource = "booth"
	out := e.signUp(body)

	for _, column := range []string{"utm_source", "utm_medium", "utm_campaign", "utm_content"} {
		_, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE practices SET `+column+` = 'later' WHERE id = $1`, out.PracticeID) // #nosec G202 -- a column name from this list
		if err == nil || !strings.Contains(err.Error(), "written once") {
			t.Errorf("update %s: err = %v, want refused", column, err)
		}
	}
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE practices SET name = 'Renamed' WHERE id = $1`, out.PracticeID); err != nil {
		t.Errorf("rename: %v, want other columns still writable", err)
	}
	if got := readSource(t, e, out.PracticeID); got != (storedSource{source: tag("booth")}) {
		t.Errorf("source = %+v, want booth alone", got)
	}
}
