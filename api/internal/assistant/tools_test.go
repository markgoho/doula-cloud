package assistant_test

import (
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/assistant"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// Written by hand: a tool is on this list, and in ADR-0086, before it exists.
var (
	lookups     = []string{toolLink, toolTerms, toolQuestions, toolSetup, toolTotals}
	suggestions = []string{toolSuggest, toolAsk}
)

func TestTools_AreTheLookupsAndTwoSuggestions(t *testing.T) {
	e := newEnv(t)
	names := func(token string) (reads, writes []string) {
		for _, tool := range e.tools(token) {
			if tool.Annotations.ReadOnly {
				reads = append(reads, tool.Name)
				continue
			}
			if tool.Annotations.Destructive == nil || *tool.Annotations.Destructive {
				t.Errorf("%s is not marked as harmless", tool.Name)
			}
			writes = append(writes, tool.Name)
		}
		slices.Sort(reads)
		slices.Sort(writes)
		return reads, writes
	}

	reads, writes := names(e.connected(e.SignedIn).Access)
	if !slices.Equal(reads, lookups) || !slices.Equal(writes, suggestions) {
		t.Errorf("an Owner's = %v and %v, want %v and %v", reads, writes, lookups, suggestions)
	}
	reads, writes = names(e.connected(e.As(e.Colleague(fixture.Admin()))).Access)
	if !slices.Equal(reads, lookups) || !slices.Equal(writes, []string{toolAsk}) {
		t.Errorf("an Admin's = %v and %v, want no way to suggest Contract terms", reads, writes)
	}
}

// invoice bills an Engagement on a signed Contract.
func (e env) invoice(engagementID string, cents int, due time.Time) (contractID, invoiceID, reference string) {
	e.T.Helper()
	contractID = testdb.Scalar[string](e.T, e.DB.Admin,
		`WITH made AS (
		    INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		    SELECT $1, 'signed', 'Signed words', 900000, now(), now() WHERE NOT EXISTS (SELECT 1 FROM contracts WHERE engagement_id = $1) RETURNING id
		 ) SELECT id FROM made UNION ALL SELECT id FROM contracts WHERE engagement_id = $1`, engagementID)
	reference = fmt.Sprintf("REF-%d-%d", cents, due.Unix())
	invoiceID = testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', $3, $4, $5, 'stripe') RETURNING id`, e.Practice.ID, contractID, cents, reference, due)
	return contractID, invoiceID, reference
}

// Everything the app holds about a Client is seeded with a value that turns
// up nowhere else, then every tool is called. A new tool fails here until it
// has arguments below.
func TestTools_NoLookupAnswersWithAnythingAboutAClient(t *testing.T) {
	e := newEnv(t)
	engagement := e.AnotherEngagement(fixture.DueDate("2027-03-19"), fixture.WithDoula(e.Staff),
		fixture.NewClient(fixture.ClientName("Quilla"), fixture.ClientEmail("quilla@family.test"), fixture.WithPortalLogin()))
	client := engagement.Client
	e.Exec(`UPDATE clients SET preferred_name = 'Zephyrine', family_name = 'Marchbanks', phone = '+15185550142' WHERE id = $1`, client.ID)
	contractID, invoiceID, reference := e.invoice(engagement.ID, 123457, morning.Add(-72*time.Hour))
	messageID := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'client', $2, 'My waters broke') RETURNING id`, engagement.ID, client.ID)
	visitID := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, notes) VALUES ($1, $2, $3, 'Garden Lane') RETURNING id`,
		engagement.ID, e.Staff.ID, morning.Add(26*time.Hour+7*time.Minute))
	about := []string{
		"Quilla", "Zephyrine", "Marchbanks", "quilla@", "5185550142", "Signed words", "waters", "Garden Lane", "123457", "1234.57", "900000",
		"2027-", "T17:07", reference, client.ID, client.PortalUID, engagement.ID, contractID, invoiceID, messageID, visitID,
	}

	token := e.connected(e.SignedIn).Access
	arguments := map[string]map[string]any{
		toolSetup: {}, toolTotals: {}, toolTerms: {}, toolQuestions: {fieldPlan: carePlan}, toolLink: {fieldPage: "clients"},
		toolSuggest: {fieldTerms: "We look after you."},
		toolAsk:     {fieldPlan: birthPlan, fieldQuestions: []map[string]any{{fieldType: "short_text", fieldLabel: "Who is with you?"}}},
	}
	for _, tool := range e.tools(token) {
		args, ok := arguments[tool.Name]
		if !ok {
			t.Errorf("%s has no arguments here, so nothing checks what it says about a Client", tool.Name)
			continue
		}
		answer := e.tool(token, tool.Name, args)
		if answer.IsError {
			t.Errorf("%s refused: %+v", tool.Name, answer.Content)
		}
		said := fmt.Sprintf("%s %+v", answer.Data, answer.Content)
		for _, value := range about {
			if strings.Contains(strings.ToLower(said), strings.ToLower(value)) {
				t.Errorf("%s says %q, which is about a Client: %s", tool.Name, value, said)
			}
		}
	}
}

type invoiceTotal struct {
	Count    int    `json:"count"`
	Cents    *int64 `json:"amountCents"`
	Withheld bool   `json:"amountWithheld"`
}

type totals struct {
	Unpaid    invoiceTotal `json:"unpaidInvoices"`
	Overdue   invoiceTotal `json:"overdueInvoices"`
	Contracts int          `json:"contractsWaitingForSignature"`
	Replies   int          `json:"conversationsWaitingForReply"`
	Visits    int          `json:"visitsThisWeek"`
	Credits   int          `json:"creditsHeld"`
}

func requireAmount(t *testing.T, what string, got invoiceTotal, count int, cents int64) {
	t.Helper()
	if got.Count != count || got.Withheld || got.Cents == nil || *got.Cents != cents {
		t.Errorf("%s = %+v, want %d Invoices for %d", what, got, count, cents)
	}
}

func requireWithheld(t *testing.T, what string, got invoiceTotal, count int) {
	t.Helper()
	if got.Count != count || !got.Withheld || got.Cents != nil {
		t.Errorf("%s = %+v, want %d Invoices and no amount", what, got, count)
	}
}

func TestTotals_LeaveOutAnAmountThatIsOneClients(t *testing.T) {
	e := newEnv(t)
	token := e.connected(e.SignedIn).Access
	read := func() totals { return answered[totals](e, token, toolTotals, nil) }
	late, later := morning.Add(-72*time.Hour), morning.Add(240*time.Hour)

	got := read()
	requireAmount(t, "nobody owes, unpaid", got.Unpaid, 0, 0)
	requireAmount(t, "nobody owes, overdue", got.Overdue, 0, 0)

	first, second, third := e.AnotherEngagement(), e.AnotherEngagement(), e.AnotherEngagement()
	e.invoice(first.ID, 100, late)
	e.invoice(first.ID, 200, later)
	got = read()
	requireWithheld(t, "one Client owes, unpaid", got.Unpaid, 2)
	requireWithheld(t, "one Client owes, overdue", got.Overdue, 1)

	e.invoice(second.ID, 1000, late)
	got = read()
	requireAmount(t, "two owe, unpaid", got.Unpaid, 3, 1300)
	requireWithheld(t, "two are late and the rest is one Client's, overdue", got.Overdue, 2)

	e.invoice(third.ID, 5000, later)
	got = read()
	requireAmount(t, "three owe, unpaid", got.Unpaid, 4, 6300)
	requireAmount(t, "two are late and two are not, overdue", got.Overdue, 2, 1100)
}

func TestTotals_CountWhatWaitsAndWhatTheWeekHolds(t *testing.T) {
	e := newEnv(t, fixture.InPractice(fixture.Credits(7)))
	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "America/New_York")
	waiting, answeredOne := e.AnotherEngagement(), e.AnotherEngagement()
	e.Exec(`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at) VALUES ($1, 'sent', '', 100, now())`, waiting.ID)
	e.Exec(`INSERT INTO contracts (engagement_id, prose, amount_cents) VALUES ($1, '', 100)`, answeredOne.ID)
	for _, message := range []struct {
		engagement, from string
		at               time.Time
	}{
		{waiting.ID, "client", morning}, {answeredOne.ID, "client", morning}, {answeredOne.ID, "staff", morning.Add(time.Minute)},
	} {
		e.Exec(`INSERT INTO messages (engagement_id, sender_type, sender_id, body, created_at) VALUES ($1, $2::actor_type, gen_random_uuid(), 'Hello', $3)`,
			message.engagement, message.from, message.at)
	}
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	sunday := practicetimezone.DayOf(time.Date(2027, 1, 10, 12, 0, 0, 0, zone), zone)
	for _, at := range []time.Time{
		sunday.Start(zone).Add(-time.Minute), sunday.Start(zone), sunday.AddDays(7).Start(zone).Add(-time.Minute), sunday.AddDays(7).Start(zone),
	} {
		e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3)`, waiting.ID, e.Staff.ID, at)
	}

	got := answered[totals](e, e.connected(e.SignedIn).Access, toolTotals, nil)
	if got.Contracts != 1 || got.Replies != 1 || got.Visits != 2 || got.Credits != 7 {
		t.Errorf("totals = %+v, want 1 Contract, 1 conversation, 2 Visits and 7 Credits", got)
	}
}

type setupAnswer struct {
	Name  string `json:"practiceName"`
	Steps []struct {
		Step string `json:"step"`
		Done bool   `json:"done"`
		Page string `json:"page"`
	} `json:"steps"`
}

func TestSetup_SaysWhatIsLeftAndWhereToDoIt(t *testing.T) {
	e := newEnv(t, fixture.InPractice(fixture.PracticeName("Rooted")))
	token := e.connected(e.SignedIn).Access
	done := func() (names []string) {
		for _, step := range answered[setupAnswer](e, token, toolSetup, nil).Steps {
			if !strings.HasPrefix(step.Page, origin+"/practices/"+e.Practice.ID+"/settings/") {
				t.Errorf("%s is done at %s", step.Step, step.Page)
			}
			if step.Done {
				names = append(names, step.Step)
			}
		}
		return names
	}
	e.Exec(`UPDATE practices SET timezone = '' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York', urgent_call_phone = '+15185550100', urgent_call_line = 'Any time' WHERE id = $1`, e.Practice.ID)
	e.Exec(`INSERT INTO practice_rates (practice_id, kind, amount_cents) VALUES ($1, 'birth', 200000)`, e.Practice.ID)
	e.Exec(`INSERT INTO contract_templates (practice_id, prose) VALUES ($1, 'Our own words')`, e.Practice.ID)
	e.Exec(`INSERT INTO plan_templates (practice_id, plan_type, fields) VALUES ($1, 'care_plan', '[{"id":"a","type":"short_text","label":"A","order":0}]'), ($1, 'birth_plan', '[]')`, e.Practice.ID)

	want := []string{"Time zone", "Rates", "Contract terms in the Practice's own words", "Care Plan questions", "Number for urgent calls"}
	if got := done(); !slices.Equal(got, want) {
		t.Errorf("done = %v, want %v", got, want)
	}
	if name := answered[setupAnswer](e, token, toolSetup, nil).Name; name != "Rooted" {
		t.Errorf("Practice = %q", name)
	}
}

func TestLink_GivesThePageAndRefusesAnotherName(t *testing.T) {
	e := newEnv(t)
	token := e.connected(e.SignedIn).Access
	got := answered[struct {
		URL string `json:"url"`
	}](e, token, toolLink, map[string]any{fieldPage: "invoices"})
	if want := origin + "/practices/" + e.Practice.ID + "/invoices"; got.URL != want {
		t.Errorf("link = %s, want %s", got.URL, want)
	}
	e.requireToolRefusal(token, toolLink, map[string]any{fieldPage: "payroll"}, "There is no page with this name.")
}

func TestPages_AreEachAPageTheAppHasAndNoneIsAboutOneClient(t *testing.T) {
	root := "../../../app/src/routes/practices/[practiceId]"
	routes := []string{}
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err == nil && d.Name() == "+page.svelte" {
			dir, _ := filepath.Rel(root, filepath.Dir(path))
			routes = append(routes, strings.TrimSuffix("/"+filepath.ToSlash(dir), "/."))
		}
		return err //nolint:wrapcheck // the test fails with it as it is
	})
	if err != nil {
		t.Fatal(err)
	}
	named := regexp.MustCompile(`one of: ([a-z_, ]+)`).FindStringSubmatch(readFile(t, "lookups.go"))[1]
	listed := strings.Split(named, ", ")
	for name, path := range assistant.Pages {
		if !slices.Contains(routes, path) {
			t.Errorf("%s = %q, which is not a page in the app", name, path)
		}
		if strings.Contains(path, "[") {
			t.Errorf("%s = %q, which is about one of something", name, path)
		}
		if !slices.Contains(listed, name) {
			t.Errorf("%s is not named to the assistant", name)
		}
	}
	if len(listed) != len(assistant.Pages) {
		t.Errorf("the assistant is told of %d pages and there are %d", len(listed), len(assistant.Pages))
	}
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	text, err := os.ReadFile(path) //nolint:gosec // the test's own package
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

func TestServer_AnswersOnlyAPost(t *testing.T) {
	e := newEnv(t)
	reqtest.ExpectStatus(t, http.MethodGet, e.URL("/api/assistant"), http.StatusMethodNotAllowed)
}
