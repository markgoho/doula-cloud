package website_test

import (
	"database/sql"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// These tests exercise 00045's two practice_id policies directly via
// db.App and set_config -- a plain column comparison, the shape
// practice_memberships (00002) uses -- rather than through the handlers,
// which prove the same thing only as far as staffauth.Middleware is
// trusted to set the session variable.

func seedSlug(t *testing.T, db *testdb.DB, practiceID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET slug = id::text WHERE id = $1`, practiceID,
	); err != nil {
		t.Fatalf("seed practices.slug: %v", err)
	}
}

func seedWebsite(t *testing.T, db *testdb.DB, practiceID, mode, ownURL string) {
	t.Helper()
	seedSlug(t, db, practiceID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_websites (practice_id, mode, own_url, service_description, cancellation_policy, page_state)
		 VALUES ($1, $2, NULLIF($3, ''), 'Birth support.', 'Two weeks notice.',
		         CASE WHEN $2 = 'hosted' THEN 'pending'::practice_page_state END)`,
		practiceID, mode, ownURL,
	); err != nil {
		t.Fatalf("seed practice_websites: %v", err)
	}
}

// siteBuilderConn is a connection of its own set to site_builder, so SET
// ROLE cannot leak into another test's use of the pool.
func siteBuilderConn(t *testing.T, db *testdb.DB) *sql.Conn {
	t.Helper()
	conn, err := db.Admin.Conn(t.Context())
	if err != nil {
		t.Fatalf("open connection: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	if _, err := conn.ExecContext(t.Context(), `SET ROLE site_builder`); err != nil {
		t.Fatalf("set role site_builder: %v", err)
	}
	return conn
}

func seedWebsiteEvent(t *testing.T, db *testdb.DB, practiceID, actorStaffID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_website_events (practice_id, mode, actor_staff_id) VALUES ($1, 'own', $2)`,
		practiceID, actorStaffID,
	); err != nil {
		t.Fatalf("seed practice_website_events: %v", err)
	}
}

// TestRLS_FailsClosedWithNoSessionVarSet proves both tables deny every
// row when app.current_practice_id is unset -- fail closed, not open.
func TestRLS_FailsClosedWithNoSessionVarSet(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	seedWebsite(t, db, practice.ID, "own", ownSiteURL)
	seedWebsiteEvent(t, db, practice.ID, fixture.Staff(t, db, practice).ID)

	testdb.RequireFailsClosed(t, db, "practice_websites")
	testdb.RequireFailsClosed(t, db, "practice_website_events")
}

// TestRLS_VisibilityIsScopedToCurrentPractice proves Practice A's
// session sees Practice A's website and never Practice B's -- the answer
// is public once published, but who published it and when is the
// Practice's own record.
func TestRLS_VisibilityIsScopedToCurrentPractice(t *testing.T) {
	db := testdb.New(t)
	practiceA := fixture.Practice(t, db)
	practiceB := fixture.Practice(t, db)
	seedWebsite(t, db, practiceA.ID, "own", "https://a.example.com")
	seedWebsite(t, db, practiceB.ID, "own", "https://b.example.com")
	seedWebsiteEvent(t, db, practiceA.ID, fixture.Staff(t, db, practiceA).ID)
	seedWebsiteEvent(t, db, practiceB.ID, fixture.Staff(t, db, practiceB).ID)

	tx := db.BeginAs(t, testdb.Practice(practiceA.ID))

	url := testdb.Scalar[string](t, tx, `SELECT own_url FROM practice_websites`)
	if url != "https://a.example.com" {
		t.Fatalf("own_url = %q, want Practice A's", url)
	}

	events := testdb.Scalar[int](t, tx, `SELECT count(*) FROM practice_website_events`)
	if events != 1 {
		t.Fatalf("events visible = %d, want only Practice A's 1", events)
	}
}

// TestRLS_RefusesAWriteForAnotherPractice proves WITH CHECK is spelled
// out rather than left to default: a session acting as Practice A cannot
// insert a row naming Practice B.
func TestRLS_RefusesAWriteForAnotherPractice(t *testing.T) {
	db := testdb.New(t)
	practiceA := fixture.Practice(t, db)
	practiceB := fixture.Practice(t, db)
	tx := db.BeginAs(t, testdb.Practice(practiceA.ID), testdb.Staff(fixture.Staff(t, db, practiceA, fixture.Admin()).ID))

	if _, err := tx.ExecContext(t.Context(),
		`INSERT INTO practice_websites (practice_id, mode, own_url) VALUES ($1, 'own', 'https://b.example.com')`,
		practiceB.ID,
	); err == nil {
		t.Fatal("insert for another Practice succeeded, want it refused")
	}
}

// TestRLS_EventsCannotBeRewritten proves the audit trail is append-only
// at the grant level: app_runtime holds SELECT and INSERT and nothing
// else, so an UPDATE fails however the policies read.
func TestRLS_EventsCannotBeRewritten(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	seedWebsiteEvent(t, db, practice.ID, fixture.Staff(t, db, practice).ID)

	tx := db.BeginAs(t, testdb.Practice(practice.ID))

	if _, err := tx.ExecContext(t.Context(),
		`UPDATE practice_website_events SET mode = 'hosted'`); err == nil {
		t.Fatal("update on practice_website_events succeeded, want it refused")
	}
}

// TestSchema_RefusesAModeWithoutItsFacts proves 00045's CHECK
// constraints hold the line the handler also holds: a hosted page
// without the two facts, and an own declaration without a URL, are both
// impossible rather than merely unlikely.
func TestSchema_RefusesAModeWithoutItsFacts(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Rochester Doulas")

	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_websites (practice_id, mode) VALUES ($1, 'own')`, practiceID,
	); err == nil {
		t.Fatal("inserted mode 'own' with no URL, want it refused")
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_websites (practice_id, mode, service_description) VALUES ($1, 'hosted', 'Birth support.')`,
		practiceID,
	); err == nil {
		t.Fatal("inserted mode 'hosted' with no cancellation policy, want it refused")
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_websites (practice_id, mode, service_description, cancellation_policy)
		 VALUES ($1, 'hosted', repeat('a', 501), 'Two weeks.')`, practiceID,
	); err == nil {
		t.Fatal("inserted a service description past the budget, want it refused")
	}
}

// TestSlug_ASessionReadsItsOwnSlug proves a Practice session reads the
// slug through the grant it already holds on practices. The table has no
// row-level security, so a session can also read another Practice's
// slug; that is a public address by construction (#3173).
func TestSlug_ASessionReadsItsOwnSlug(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET slug = 'practice-a' WHERE id = $1`, practice.ID); err != nil {
		t.Fatalf("seed slug: %v", err)
	}

	tx := db.BeginAs(t, testdb.Practice(practice.ID))

	if got := testdb.Scalar[string](t, tx, `SELECT slug FROM practices WHERE id = $1`, practice.ID); got != "practice-a" {
		t.Fatalf("own slug = %q, want practice-a", got)
	}
}

// TestSlug_IsSetOnceAndNeverChangedOrCleared proves the database refuses
// any change to a slug once it is set, for app_runtime: a URL Stripe
// holds cannot move, whatever the handler does.
func TestSlug_IsSetOnceAndNeverChangedOrCleared(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)

	set := db.BeginAs(t, testdb.Practice(practice.ID))
	if _, err := set.ExecContext(t.Context(),
		`UPDATE practices SET slug = 'first' WHERE id = $1`, practice.ID); err != nil {
		t.Fatalf("first set of the slug refused: %v", err)
	}
	if err := set.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}

	for name, stmt := range map[string]string{
		"changed": `UPDATE practices SET slug = 'second' WHERE id = $1`,
		"cleared": `UPDATE practices SET slug = NULL WHERE id = $1`,
	} {
		tx := db.BeginAs(t, testdb.Practice(practice.ID))
		_, err := tx.ExecContext(t.Context(), stmt, practice.ID)
		if err == nil {
			t.Fatalf("slug %s, want it refused", name)
		}
		if err := tx.Rollback(); err != nil {
			t.Fatalf("rollback: %v", err)
		}
	}

	tx := db.BeginAs(t, testdb.Practice(practice.ID), testdb.Staff(fixture.Staff(t, db, practice, fixture.Owner()).ID))
	if _, err := tx.ExecContext(t.Context(),
		`UPDATE practices SET slug = 'first', name = 'Renamed' WHERE id = $1`, practice.ID); err != nil {
		t.Fatalf("renaming a Practice with a slug was refused: %v", err)
	}
}

// TestSlug_AHostedRowNeedsTheSlug proves the rule 00046's CHECK held
// survives the slug moving to another table.
func TestSlug_AHostedRowNeedsTheSlug(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Rochester Doulas")
	const insertHosted = `INSERT INTO practice_websites (practice_id, mode, service_description, cancellation_policy, page_state)
		 VALUES ($1, 'hosted', 'Birth support.', 'Two weeks.', 'pending')`

	if _, err := db.Admin.ExecContext(t.Context(), insertHosted, practiceID); err == nil {
		t.Fatal("inserted a hosted row for a Practice with no slug, want it refused")
	}

	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_websites (practice_id, mode, own_url) VALUES ($1, 'own', 'https://a.example.com')`, practiceID,
	); err != nil {
		t.Fatalf("own row without a slug refused: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practice_websites SET mode = 'hosted', service_description = 'Birth support.', cancellation_policy = 'Two weeks.', page_state = 'pending'
		  WHERE practice_id = $1`, practiceID,
	); err == nil {
		t.Fatal("switched to hosted for a Practice with no slug, want it refused")
	}

	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET slug = 'rochester-doulas' WHERE id = $1`, practiceID); err != nil {
		t.Fatalf("seed slug: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practice_websites SET mode = 'hosted', service_description = 'Birth support.', cancellation_policy = 'Two weeks.', page_state = 'pending'
		  WHERE practice_id = $1`, practiceID,
	); err != nil {
		t.Fatalf("switched to hosted with a slug, refused: %v", err)
	}
}

// TestRLS_SiteBuilderReadsEveryPublishedPageAndWritesNothing proves
// 00046's role does the one job it exists for.
//
// Every other policy in this schema scopes a read to one Practice, which
// is right for the BFF and useless for a build that has to render every
// published page in one pass. The permissive policies added for
// site_builder sit beside the per-Practice ones rather than replacing
// them, and the grant is SELECT and nothing else -- so the credential
// that lives in a public website's build job can read what is about to
// be published and change nothing at all.
func TestRLS_SiteBuilderReadsEveryPublishedPageAndWritesNothing(t *testing.T) {
	db := testdb.New(t)
	first := testdb.SeedPractice(t, db, "Rochester Doulas")
	second := testdb.SeedPractice(t, db, "Genesee Birth Collective")
	seedWebsite(t, db, first, "hosted", "")
	seedWebsite(t, db, second, "hosted", "")

	conn := siteBuilderConn(t, db)

	count := testdb.Scalar[int](t, conn, `SELECT count(*) FROM practice_websites WHERE mode = 'hosted'`)
	if count != 2 {
		t.Fatalf("site_builder sees %d published pages, want 2 -- a build that "+
			"sees fewer than exist deletes the pages it cannot see", count)
	}

	if _, err := conn.ExecContext(t.Context(),
		`UPDATE practice_websites SET mode = 'own' WHERE practice_id = $1`, first,
	); err == nil {
		t.Fatal("site_builder wrote to practice_websites; the grant is SELECT only")
	}
}

// TestRLS_SiteBuilderReadsEveryRequestLinkAndWritesNothing holds 00190:
// the build that writes the request pages (#3178) sees every Practice's
// link whichever Practice's session is open, and can change none of them.
func TestRLS_SiteBuilderReadsEveryRequestLinkAndWritesNothing(t *testing.T) {
	db := testdb.New(t)
	first := testdb.SeedPractice(t, db, "Rochester Doulas")
	second := testdb.SeedPractice(t, db, "Genesee Birth Collective")
	closing := fixture.Practice(t, db)
	third := closing.ID
	requester := fixture.Staff(t, db, closing)
	for _, practiceID := range []string{first, second, third} {
		seedSlug(t, db, practiceID)
		if _, err := db.Admin.ExecContext(t.Context(),
			`INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, true, 'pending')`,
			practiceID,
		); err != nil {
			t.Fatalf("seed practice_request_links: %v", err)
		}
	}
	seedWebsite(t, db, first, "hosted", "")
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET deletion_requested_at = now(), deletion_requested_by = $2,
		        deletion_finalize_at = now() + interval '30 days' WHERE id = $1`, third, requester.ID,
	); err != nil {
		t.Fatalf("seed a Practice in its deletion window: %v", err)
	}

	conn := siteBuilderConn(t, db)
	count := testdb.Scalar[int](t, conn, `SELECT count(*) FROM practice_request_links WHERE enabled`)
	if count != 3 {
		t.Fatalf("site_builder sees %d request links, want 3 -- a build that "+
			"sees fewer than exist deletes the pages it cannot see", count)
	}

	// The query scripts/sync-practice-pages.ts runs (REQUEST_LINKS): the
	// Practice in her deletion window drops out, and a Practice with no
	// hosted page still has a link.
	rows, err := conn.QueryContext(t.Context(), `
		SELECT p.slug, COALESCE(w.mode = 'hosted', false)
		  FROM practice_request_links l
		  JOIN practices p ON p.id = l.practice_id
		  LEFT JOIN practice_websites w ON w.practice_id = l.practice_id
		 WHERE l.enabled AND p.standing = 'active' AND p.slug IS NOT NULL
		 ORDER BY p.slug`)
	if err != nil {
		t.Fatalf("run the build's query: %v", err)
	}
	defer func() { _ = rows.Close() }()
	hosted := map[string]bool{}
	for rows.Next() {
		var slug string
		var isHosted bool
		if err := rows.Scan(&slug, &isHosted); err != nil {
			t.Fatalf("scan: %v", err)
		}
		hosted[slug] = isHosted
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("read rows: %v", err)
	}
	if len(hosted) != 2 || !hosted[first] || hosted[second] {
		t.Fatalf("the build's query returned %v, want the first (hosted) and second (no hosted page), not the third (deleting)", hosted)
	}
	if err := rows.Close(); err != nil {
		t.Fatalf("close rows: %v", err)
	}

	if _, err := conn.ExecContext(t.Context(),
		`UPDATE practice_request_links SET enabled = false, page_state = NULL WHERE practice_id = $1`, first,
	); err == nil {
		t.Fatal("site_builder wrote to practice_request_links; the grant is SELECT only")
	}
}
