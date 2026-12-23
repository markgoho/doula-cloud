package rlsguardrail_test

import (
	"database/sql"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// openToSupportPerson is every table a Client's session can read that a
// Support Person's session is not fenced from (ADR-0083), and why.
var openToSupportPerson = map[string]string{
	"clients":              "the name and due date behind the care; no portal route opened to them sends more",
	"client_portal_users":  "no route opened to them reads it",
	"engagements":          "the care they were given access to",
	"plan_instances":       "the Birth Plan",
	"visits":               "Visits",
	"practice_memberships": "which Staff are Doulas at the Practice; no route opened to them lists it",
	"staff":                "the names of the Doulas",
	"support_people":       "its own Client policy refuses them",
	"messages":             "fenced by the Client's yes instead",
	"idempotency_keys":     "a replay, keyed to them",
}

// TestRLS_SupportPersonEveryClientTableIsFencedOrNamed reads the catalog: a
// table whose policies admit a Client either carries a RESTRICTIVE policy
// that reads app.current_support_person_id, or is named above.
func TestRLS_SupportPersonEveryClientTableIsFencedOrNamed(t *testing.T) {
	db := testdb.New(t)
	rows, err := db.Admin.QueryContext(t.Context(), `
		SELECT tablename,
		       bool_or(permissive = 'RESTRICTIVE' AND qual LIKE '%app.current_support_person_id%')
		  FROM pg_policies
		 WHERE schemaname = 'public'
		 GROUP BY tablename
		HAVING bool_or(permissive = 'PERMISSIVE' AND COALESCE(qual, '') || COALESCE(with_check, '') ~ 'app.current_client_id|client_portal_sees_')
		 ORDER BY tablename`)
	if err != nil {
		t.Fatalf("read policies: %v", err)
	}
	defer func() { _ = rows.Close() }()
	seen := map[string]bool{}
	for rows.Next() {
		var table string
		var fenced sql.NullBool
		if err := rows.Scan(&table, &fenced); err != nil {
			t.Fatalf("scan policy: %v", err)
		}
		seen[table] = true
		if !fenced.Bool && openToSupportPerson[table] == "" {
			t.Errorf("%s can be read by a Client's session and does not say what a Support Person's may read: add a RESTRICTIVE policy or name it in openToSupportPerson", table)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("read policies: %v", err)
	}
	for table := range openToSupportPerson {
		if !seen[table] {
			t.Errorf("%s is named in openToSupportPerson and no policy on it admits a Client", table)
		}
	}
}

func supportSession(clientID, supportID, identity string) []testdb.SessionVar {
	return []testdb.SessionVar{
		testdb.Client(clientID), testdb.SupportPerson(supportID), testdb.Identity(identity),
	}
}

// TestRLS_SupportPersonReadsNoMoneyWhateverAHandlerDoes scopes a session the
// way clientauth does and reads the fenced tables straight.
func TestRLS_SupportPersonReadsNoMoneyWhateverAHandlerDoes(t *testing.T) {
	db := testdb.New(t)
	practiceID, clientID, engagementID := seedEngagementAt(t, db, "Guardrail Support Money")
	testdb.SeedPortalAccount(t, db, "pa_support-money", "support-money@example.com")
	supportID := testdb.SeedSupportPerson(t, db, engagementID, "pa_support-money", "Alex", false)
	testdb.SeedVisitRequest(t, db, engagementID)
	testdb.SeedVisitListItem(t, db, engagementID, "The car seat")
	contractID := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at) VALUES ($1, 'sent', 'x', 100, now()) RETURNING id`, engagementID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 100, 'usd', 'INV-1', now(), 'stripe')`, practiceID, contractID); err != nil {
		t.Fatalf("seed invoice: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'client', $2, 'hello')`, engagementID, clientID); err != nil {
		t.Fatalf("seed message: %v", err)
	}

	for _, table := range []string{"contracts", "invoices", "visit_requests", "visit_list_items", "messages"} {
		count := `SELECT count(*) FROM ` + table
		tx := db.BeginAs(t, testdb.Client(clientID))
		if got := testdb.Scalar[int](t, tx, count); got != 1 {
			t.Errorf("the Client reads %d of %s, want 1", got, table)
		}
		_ = tx.Rollback()
		tx = db.BeginAs(t, supportSession(clientID, supportID, "pa_support-money")...)
		if got := testdb.Scalar[int](t, tx, count); got != 0 {
			t.Errorf("a Support Person reads %d of %s, want 0", got, table)
		}
		_ = tx.Rollback()
	}
}

// rowsWrittenAs runs one write under vars, rolls it back, and says how many
// rows it reached or how the policy refused it.
func rowsWrittenAs(t *testing.T, db *testdb.DB, vars []testdb.SessionVar, query string, args ...any) (int64, error) {
	t.Helper()
	tx := db.BeginAs(t, vars...)
	defer func() { _ = tx.Rollback() }()
	res, err := tx.ExecContext(t.Context(), query, args...)
	if err != nil {
		return 0, err //nolint:wrapcheck // the test reads the policy's own refusal
	}
	return res.RowsAffected() //nolint:wrapcheck // as above
}

// TestRLS_SupportPersonAccessIsTheClientsAloneToGive proves the database
// refuses a grant from Staff, from a Support Person and from another Client.
func TestRLS_SupportPersonAccessIsTheClientsAloneToGive(t *testing.T) {
	db := testdb.New(t)
	practiceID, clientID, engagementID := seedEngagementAt(t, db, "Guardrail Support Grant A")
	_, clientB, _ := seedEngagementAt(t, db, "Guardrail Support Grant B")
	testdb.SeedPortalAccount(t, db, "pa_support-grant", "support-grant@example.com")
	supportID := testdb.SeedSupportPerson(t, db, engagementID, "pa_support-grant", "Alex", false)
	const insert = `INSERT INTO support_people (practice_id, engagement_id, name, email, sees_messages, invite_token, invite_token_expires_at, invited_at)
		VALUES ($1, $2, 'Robin', 'robin@example.com', true, gen_random_uuid(), now(), now())`

	writes := func(vars []testdb.SessionVar, query string, args ...any) (int64, error) {
		return rowsWrittenAs(t, db, vars, query, args...)
	}
	support := supportSession(clientID, supportID, "pa_support-grant")
	others := map[string][]testdb.SessionVar{
		"Staff":            {testdb.Practice(practiceID)},
		"a Support Person": support,
		"another Client":   {testdb.Client(clientB)},
	}
	for who, vars := range others {
		if _, err := writes(vars, insert, practiceID, engagementID); err == nil {
			t.Errorf("%s gave a person access, want the policy's refusal", who)
		}
		if n, err := writes(vars, `UPDATE support_people SET sees_messages = true WHERE id = $1`, supportID); err == nil && n > 0 {
			t.Errorf("%s changed what a person sees, want the policy's refusal", who)
		}
	}
	if n, err := writes([]testdb.SessionVar{testdb.Client(clientID)}, `UPDATE support_people SET sees_messages = true WHERE id = $1`, supportID); err != nil || n != 1 {
		t.Errorf("the Client changed %d rows (%v), want 1", n, err)
	}
	if _, err := writes(support, `INSERT INTO messages (engagement_id, sender_type, sender_id, body, support_person_id) VALUES ($1, 'client', $2, 'x', $3)`,
		engagementID, clientID, supportID); err == nil {
		t.Error("a Support Person without Messages wrote one, want the policy's refusal")
	}
	if _, err := writes([]testdb.SessionVar{testdb.Client(clientID)}, `INSERT INTO messages (engagement_id, sender_type, sender_id, body, support_person_id) VALUES ($1, 'client', $2, 'x', $3)`,
		engagementID, clientID, supportID); err == nil {
		t.Error("the Client wrote a Message in a Support Person's name, want the policy's refusal")
	}
}
