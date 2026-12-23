package testdb

import (
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/cardpayments"
	"doula-cloud/api/internal/portalaccount"
)

// SeedPractice inserts a bare Practice row using the superuser Admin
// connection, in the zone every fixture Practice keeps its calendar days
// in.
//
// The zone is stated here rather than left to the column, because #1166
// dropped 00110_practice_timezone.sql's DEFAULT once a person could
// state one: an INSERT that names no zone now fails against the NOT
// NULL. 'America/New_York' is the value that default held, so every test
// written before this keeps typing its Visits against the same day.
func SeedPractice(t *testing.T, db *DB, name string) (practiceID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO practices (name, timezone) VALUES ($1, 'America/New_York') RETURNING id`, name,
	).Scan(&practiceID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed practice %q: %v", name, err)
	}
	return practiceID
}

// SeededPracticeZoneName is the zone SeedPractice states above, named
// once so a caller building its own "today, in the Practice's zone"
// fixture reads the same value SeedPractice writes rather than a second
// copy of the string. Two independent packages needed this -- visit
// (#953/#1166) and payments (#1167) -- which is this repo's own bar for
// pulling a fixture out of one package's own test helpers.
const SeededPracticeZoneName = "America/New_York"

// SetPracticeTimezone writes a Practice's zone directly on the Admin
// connection, bypassing practicetimezone.PutHandler's own write: a test
// that needs a Practice already holding a particular zone (including one
// that will not load, e.g. "Nowhere/Atlantis", to prove the refusal
// ADR-0036 requires) wants the fixture, not that handler's own behavior.
func SetPracticeTimezone(t *testing.T, db *DB, practiceID, zone string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET timezone = $1 WHERE id = $2`, zone, practiceID,
	); err != nil {
		// coverage:ignore reason: fixture update failure, not exercised by the happy-path test
		t.Fatalf("testdb: set practice timezone: %v", err)
	}
}

// SeedClientsCanPay flips practiceID's stripe_connect_card_payments_status
// straight to 'active' -- the shared fixture for cardpayments.ClientsCanPay's
// three readers (the Engagement read, the Practice-wide Invoice totals,
// PostInvoiceHandler's own gate), which each need this exact state and
// nothing else about a Connect account (no account id, no Stripe fixture
// call). Bypasses the Connect webhook that ordinarily writes this column,
// the same way SeedPractice bypasses onboarding.
func SeedClientsCanPay(t *testing.T, db *DB, practiceID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET stripe_connect_card_payments_status = $2 WHERE id = $1`, practiceID, string(cardpayments.Active),
	); err != nil {
		// coverage:ignore reason: fixture update failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed clients-can-pay %q: %v", practiceID, err)
	}
}

// SeedBillingMode sets practiceID's billing_mode directly, bypassing
// resolveBillingMode's own "ask once" write path (#271) -- the fixture
// every pre-#271 PostInvoiceHandler test needs, now that a Practice with
// no billing_mode set at all refuses to raise an Invoice. mode is
// "stripe" or "by_hand".
func SeedBillingMode(t *testing.T, db *DB, practiceID, mode string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET billing_mode = $2::practice_billing_mode WHERE id = $1`, practiceID, mode,
	); err != nil {
		// coverage:ignore reason: fixture update failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed billing mode %q: %v", practiceID, err)
	}
}

// SeedStaff inserts a bare Staff row, with no practice_memberships row,
// using the superuser Admin connection. Named "Test Staff "+identityUID
// and emailed identityUID+"@example.com", the same derivation
// SeedStaffAtPractice uses, so a caller that later attaches a membership
// itself (a test proving RLS visibility before and after membership is
// granted, say) sees the same Staff identity either way.
func SeedStaff(t *testing.T, db *DB, identityUID string) (staffID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO staff (identity_uid, first_name, last_name, email, work_state) VALUES ($1, $2, $3, $4, 'NY') RETURNING id`,
		identityUID, "Test", "Staff "+identityUID, identityUID+"@example.com",
	).Scan(&staffID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed staff: %v", err)
	}
	return staffID
}

// RedactDeletedLogin does to a seeded Staff row exactly what
// staffauth.DeleteLoginHandler's own redaction does to a real one
// (#892): the sentinel identity_uid, the deleted_at stamp, and the
// replacement name and address, in one UPDATE through the superuser
// Admin connection.
//
// It lives here rather than in each outbox package's own test file for
// the reason every fixture in this file does: five test files across
// three packages need the same "she deleted her login after this row was
// queued" starting state, and one copy is easier to keep in step with
// the handler than five. Written as a fixture rather than a call into
// staffauth so a mail package's tests do not have to stand up an HTTP
// request, a session, and an authn.AccountManager to reach the one row
// state they are actually about.
func RedactDeletedLogin(t *testing.T, db *DB, staffID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE staff
		    SET identity_uid = 'deleted:' || id, deleted_at = now(),
		        first_name = 'Deleted', last_name = 'Staff Member', email = 'deleted@deleted.invalid'
		  WHERE id = $1`,
		staffID,
	); err != nil {
		// coverage:ignore reason: fixture update failure, not exercised by the happy-path test
		t.Fatalf("testdb: redact deleted login %q: %v", staffID, err)
	}
}

// SeedStaffAtNewPractice creates a fresh Practice and a Staff member on
// it in one call, for the "give me an authenticated caller at her own
// Practice" fixture shape a dozen package tests repeated as their own
// seedOwner/seedMember.
func SeedStaffAtNewPractice(t *testing.T, db *DB, identityUID string, roles []string, employmentType string) (practiceID, staffID string) {
	t.Helper()
	practiceID = SeedPractice(t, db, "Test Practice")
	staffID = SeedStaffAtPractice(t, db, practiceID, identityUID, roles, employmentType)
	return practiceID, staffID
}

// SeedContractorAtPractice seeds a Staff row at practiceID with the
// contractor Doula shape (`doula` role, contractor employment) a
// half-dozen package tests each declared their own copy of.
func SeedContractorAtPractice(t *testing.T, db *DB, practiceID, identityUID string) (staffID string) {
	t.Helper()
	return SeedStaffAtPractice(t, db, practiceID, identityUID, []string{"doula"}, "contractor")
}

// SeedStaffAtPractice inserts a Staff row bound to identityUID and a
// practice_memberships row granting roles at practiceID as
// employmentType, using the superuser Admin connection (which bypasses
// RLS) so fixture setup isn't gated by the policies under test. The Staff
// row is named "Test Staff "+identityUID and emailed
// identityUID+"@example.com" -- both derived from the one value every
// caller already picks uniquely -- so two Staff seeded in the same test
// never collide.
func SeedStaffAtPractice(t *testing.T, db *DB, practiceID, identityUID string, roles []string, employmentType string) (staffID string) {
	t.Helper()
	return SeedNamedStaffAtPractice(t, db, practiceID, identityUID, "Test Staff "+identityUID, roles, employmentType)
}

// SeedNamedStaffAtPractice is SeedStaffAtPractice with an explicit
// display name, for a test that asserts a specific name comes back (e.g.
// a Message's sender).
func SeedNamedStaffAtPractice(t *testing.T, db *DB, practiceID, identityUID, name string, roles []string, employmentType string) (staffID string) {
	t.Helper()

	// The name is split at its first space, the way 00124 split the
	// column it replaced; a one-word name has an empty last name.
	first, last, _ := strings.Cut(name, " ")
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO staff (identity_uid, first_name, last_name, email, work_state) VALUES ($1, $2, $3, $4, 'NY') RETURNING id`,
		identityUID, first, last, identityUID+"@example.com",
	).Scan(&staffID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed staff: %v", err)
	}

	literal := "{" + strings.Join(roles, ",") + "}"
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type) VALUES ($1, $2, $3::practice_role[], $4)`,
		practiceID, staffID, literal, employmentType,
	); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed membership: %v", err)
	}
	return staffID
}

// SeedPortalAccount inserts a portal_accounts row using the superuser
// Admin connection. client_portal_users.identity_uid (#616) carries a
// foreign key to portal_accounts.identifier, so any fixture that seeds a
// client_portal_users row with identity_uid set needs a matching row
// here first, or the insert fails.
func SeedPortalAccount(t *testing.T, db *DB, identifier, signInAddress string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO portal_accounts (identifier, sign_in_address) VALUES ($1, $2)`,
		identifier, signInAddress,
	); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed portal account %q: %v", identifier, err)
	}
}

// SeedUnsettledInvoice gives practiceID one open Invoice on a fresh
// Client/Engagement/Contract chain -- the fact a Practice's Deletion,
// an Owner's or an operator's, is refused on.
func SeedUnsettledInvoice(t *testing.T, db *DB, practiceID string) {
	t.Helper()
	clientID := Scalar[string](t, db.Admin,
		`INSERT INTO clients (practice_id, given_name) VALUES ($1, 'Unsettled') RETURNING id`, practiceID)
	engagementID := Scalar[string](t, db.Admin,
		`INSERT INTO engagements (client_id, practice_id, kind) VALUES ($1, $2, 'birth') RETURNING id`, clientID, practiceID)
	contractID := Scalar[string](t, db.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at) VALUES ($1, 'signed', '', 15000, now(), now()) RETURNING id`,
		engagementID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 10000, gen_random_uuid()::text, now() + interval '30 days', 'stripe')`,
		practiceID, contractID,
	); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed unsettled invoice: %v", err)
	}
}

// SeedSignedHours gives engagementID a signed Contract holding postpartum
// hours, at its hours times its rates, or at $2,400 where it has no rate. Pass
// nil for what the Contract does not hold.
func SeedSignedHours(t *testing.T, db *DB, engagementID string, minutes int64, overnightMinutes, hourlyCents, overnightHourlyCents any) (contractID string) {
	t.Helper()
	return Scalar[string](t, db.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at,
		                        postpartum_minutes, overnight_minutes, hourly_cents, overnight_hourly_cents)
		 VALUES ($1, 'signed', 'Prose',
		         COALESCE($2::bigint * $4::bigint / 60, 240000) + COALESCE($3::bigint * $5::bigint / 60, 0),
		         now(), now(), $2, $3, $4, $5) RETURNING id`,
		engagementID, minutes, overnightMinutes, hourlyCents, overnightHourlyCents)
}

// SeedEngagement inserts a bare Client and an Engagement linking them to
// practiceID, using the superuser Admin connection -- the minimum an
// Engagement-scoped access check (staffauth.Reader.CanAccessEngagement,
// activitygate's own Rules) needs to decide against. Collapses the
// near-identical seedAccessEngagement/seedEngagement copies #706 found
// duplicated in staffauth_test and activitygate_test.
func SeedEngagement(t *testing.T, db *DB, practiceID string) (clientID, engagementID string) {
	t.Helper()
	return SeedNamedEngagement(t, db, practiceID, "Test Client", "test-client@example.com")
}

// SeedNamedClient inserts a Client row with the given name and email,
// using the superuser Admin connection. An empty email is stored as NULL
// (NULLIF), not as an empty string -- ADR-0017's "no email on file"
// refusal (payments' invoicing path) and client's own erasure/merge
// tests both key off the column actually being NULL.
func SeedNamedClient(t *testing.T, db *DB, practiceID, givenName, email string) (clientID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO clients (practice_id, given_name, email) VALUES ($1, $2, NULLIF($3, '')) RETURNING id`,
		practiceID, givenName, email,
	).Scan(&clientID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed client %q: %v", givenName, err)
	}
	return clientID
}

// NameClient gives a seeded Client a preferred name and a family name
// beside the given name SeedNamedClient stored, so a test can prove which
// of her names a surface reads (#2111, #2114): with only a given name on
// file, the first name and the full name read the same. An empty name is
// stored as NULL, the way intake stores one not given.
func NameClient(t *testing.T, db *DB, clientID, preferredName, familyName string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE clients SET preferred_name = NULLIF($2, ''), family_name = NULLIF($3, '') WHERE id = $1`,
		clientID, preferredName, familyName,
	); err != nil {
		// coverage:ignore reason: fixture update failure, not exercised by the happy-path test
		t.Fatalf("testdb: name client %s: %v", clientID, err)
	}
}

// SeedNamedEngagement inserts a Client with the given name and email and
// an Engagement linking them to practiceID, at the schema's default
// status ("intake"). Collapses the near-identical seedClientEngagement
// copies #848 found duplicated across a dozen package tests.
func SeedNamedEngagement(t *testing.T, db *DB, practiceID, name, email string) (clientID, engagementID string) {
	t.Helper()
	clientID = SeedNamedClient(t, db, practiceID, name, email)
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO engagements (client_id, practice_id, kind) VALUES ($1, $2, 'birth') RETURNING id`,
		clientID, practiceID,
	).Scan(&engagementID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed engagement: %v", err)
	}
	return clientID, engagementID
}

// SeedEngagementWithKind is SeedNamedEngagement with an explicit
// Engagement kind, for a test that needs a postpartum-only Engagement
// rather than the hardcoded 'birth' every other seed helper here inserts
// (#311's suppression rule is the first thing to need one).
func SeedEngagementWithKind(t *testing.T, db *DB, practiceID, name, email, kind string) (clientID, engagementID string) {
	t.Helper()
	clientID = SeedNamedClient(t, db, practiceID, name, email)
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO engagements (client_id, practice_id, kind) VALUES ($1, $2, $3) RETURNING id`,
		clientID, practiceID, kind,
	).Scan(&engagementID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed engagement: %v", err)
	}
	return clientID, engagementID
}

// EndingReasonForStatus is 'care_complete' for status == "completed" and
// nil for anything else -- #940's engagements_completed_is_explained
// CHECK demands a non-null ending_reason on every completed row, and
// every fixture across every package that seeds an Engagement directly
// (rather than through SeedEngagementInStatus below) needs the identical
// conditional to stay legal. One function so the "if completed, supply
// any legal reason" decision lives in one place rather than copied at
// each INSERT.
func EndingReasonForStatus(status string) any {
	if status == "completed" {
		return "care_complete"
	}
	return nil
}

// BirthOutcomeForStatus is EndingReasonForStatus's twin for the second
// half of the same CHECK (#940): a 'completed' row carries a birth
// outcome too. 'unknown' is the fixture's answer because it is the one
// value engagements_outcome_is_dated (00093) lets stand with no
// pregnancy_ended_on, so a fixture that only needs a completed
// Engagement does not have to invent a date to get one -- which is
// exactly the cost ADR-0015 accepts for a real Practice as well.
func BirthOutcomeForStatus(status string) any {
	if status == "completed" {
		return "unknown"
	}
	return nil
}

// SeedBirthOutcome puts that same 'unknown' onto an Engagement already
// seeded, which is what a test in any package needs before it can drive
// a completion through the API at all. A direct write rather than a call
// to PUT .../birth-outcome: what that endpoint does with the fact is
// engagement/outcome_test.go's own subject, and a completion test that
// had to drive it first would be asserting two endpoints at once. Shared
// from here for the reason SeedAttachment records (#706): package
// engagement and package offer both need it, and two identical copies is
// where the decision starts drifting.
func SeedBirthOutcome(t *testing.T, db *DB, engagementID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE engagements SET birth_outcome = 'unknown' WHERE id = $1`, engagementID); err != nil {
		// coverage:ignore reason: fixture update failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed birth outcome: %v", err)
	}
}

// SeedEngagementInStatus is SeedNamedEngagement with an explicit
// Engagement status, for a test that needs the Engagement in a specific
// state rather than the default "intake". A status of "completed" also
// sets ending_reason and birth_outcome (EndingReasonForStatus,
// BirthOutcomeForStatus) -- see their own doc comments.
func SeedEngagementInStatus(t *testing.T, db *DB, practiceID, name, email, status string) (clientID, engagementID string) {
	t.Helper()
	clientID = SeedNamedClient(t, db, practiceID, name, email)
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO engagements (client_id, practice_id, status, kind, ending_reason, birth_outcome)
		 VALUES ($1, $2, $3, 'birth', $4, $5) RETURNING id`,
		clientID, practiceID, status, EndingReasonForStatus(status), BirthOutcomeForStatus(status),
	).Scan(&engagementID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed engagement: %v", err)
	}
	return clientID, engagementID
}

// SeedAttachment inserts an engagement_attachments row directly, using the
// superuser Admin connection -- origin is "accrued" or "granted"
// (ADR-0008), and ended ends it at now(), by staffID herself, taken off
// (00173 requires an ending to say who and why) rather than leaving the
// attachment open. attached_by is always staffID: no caller here needs to
// distinguish an accrual from a grant by a different actor. Collapses the
// identical seedAttachment copies #706 found duplicated in staffauth_test
// and activitygate_test.
func SeedAttachment(t *testing.T, db *DB, engagementID, staffID, origin string, ended bool) {
	t.Helper()
	ending := "NULL, NULL, NULL"
	if ended {
		ending = "now(), $2, 'taken_off'"
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		 VALUES ($1, $2, $3::attachment_origin, $2, `+ending+`)`,
		engagementID, staffID, origin,
	); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed attachment (origin=%s, ended=%v): %v", origin, ended, err)
	}
}

// SeedGrantedAttachment is SeedAttachment with origin "granted" and
// ended false -- the open, granted attachment shape a half-dozen package
// tests each declared their own copy of.
func SeedGrantedAttachment(t *testing.T, db *DB, engagementID, staffID string) {
	t.Helper()
	SeedAttachment(t, db, engagementID, staffID, "granted", false)
}

// SeedActivity writes one activity.Record row directly against a
// transaction of its own, for a test that needs an audit-trail entry to
// already exist rather than exercising the write that would produce it.
// Collapses the near-identical seedActivity copies #848 found duplicated
// in portal, activityfeed and engagement's own tests.
func SeedActivity(t *testing.T, db *DB, practiceID, subjectKind, subjectID, action string, actor activity.Actor) {
	t.Helper()
	SeedActivityWithDiff(t, db, practiceID, subjectKind, subjectID, action, actor, nil)
}

// SeedActivityWithDiff is SeedActivity for a row whose diff is the point
// of the test -- a visit_reassigned entry naming both ends of the move,
// for instance. A nil diff takes activity.Record's own default, which is
// what SeedActivity passes.
func SeedActivityWithDiff(t *testing.T, db *DB, practiceID, subjectKind, subjectID, action string, actor activity.Actor, diff jsontext.Value) {
	t.Helper()
	recordActivityOn(t, db.Admin, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: subjectKind,
		SubjectID:   subjectID,
		Action:      action,
		Diff:        diff,
		Actor:       actor,
	})
}

// recordActivityOn writes entry through activity.Record in a transaction
// of its own on conn, so a seeded row takes the same path a real one does.
func recordActivityOn(t *testing.T, conn *sql.DB, entry activity.Entry) {
	t.Helper()
	tx, err := conn.BeginTx(t.Context(), nil)
	if err != nil {
		// coverage:ignore reason: fixture transaction failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed activity begin: %v", err)
	}
	defer func() { _ = tx.Rollback() }()
	entry.Diff = namingItsTarget(t, entry)
	if err := activity.Record(t.Context(), tx, entry); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed activity: %v", err)
	}
	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: fixture transaction failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed activity commit: %v", err)
	}
}

// seededTargetID stands for the record a seeded entry opens, where its diff
// names none. No row has it, so the entry opens nothing.
const seededTargetID = "00000000-0000-0000-0000-0000000000ff"

// namingItsTarget is entry's diff with the id its action's Target needs, as
// every real write of it carries.
func namingItsTarget(t *testing.T, entry activity.Entry) jsontext.Value {
	t.Helper()
	kind, _ := activity.KindOf(entry.SubjectKind, entry.Action)
	key := activity.IDKey(kind.Opens)
	if key == "" {
		return entry.Diff
	}
	fields := map[string]any{}
	if entry.Diff != nil {
		if err := json.Unmarshal(entry.Diff, &fields); err != nil {
			// coverage:ignore reason: every seeded diff is an object
			t.Fatalf("testdb: seed activity diff: %v", err)
		}
	}
	if _, named := fields[key]; named {
		return entry.Diff
	}
	fields[key] = seededTargetID
	diff, err := json.Marshal(fields)
	if err != nil {
		// coverage:ignore reason: a map of decoded JSON values always marshals
		t.Fatalf("testdb: seed activity diff: %v", err)
	}
	return diff
}

// AttachPortalUser links an already-seeded Portal Account (identifier) to
// clientID via a new client_portal_users row, using the superuser Admin
// connection. For the second (and later) client_portal_users row a
// multi-Practice Portal Account holds (#309, ADR-0015) -- the first row
// is SeedPortalAccount's own caller's job, since that call also mints the
// Portal Account itself and a second SeedPortalAccount call for the same
// identifier would collide on portal_accounts' own primary key.
func AttachPortalUser(t *testing.T, db *DB, identifier, clientID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO client_portal_users (identity_uid, client_id, state) VALUES ($1, $2, 'accepted')`,
		identifier, clientID,
	); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: attach portal user %q to client %q: %v", identifier, clientID, err)
	}
}

// PracticeOfClient reads which Practice owns clientID, using the
// superuser Admin connection. The fixture builders hand back the Client
// and not the Practice behind it, so a test that needs both -- either
// because it seeds a second Client at the same Practice, or because it
// asserts on a Practice-scoped row written for this one -- reads it back
// here rather than declaring its own copy of the query.
func PracticeOfClient(t *testing.T, db *DB, clientID string) string {
	t.Helper()
	var practiceID string
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT practice_id FROM clients WHERE id = $1`, clientID,
	).Scan(&practiceID); err != nil {
		// coverage:ignore reason: fixture read failure, not exercised by the happy-path test
		t.Fatalf("testdb: read practice for client %q: %v", clientID, err)
	}
	return practiceID
}

// PortalUID turns a readable fixture name into an identifier a real
// Portal Account could actually carry: portalaccount.Prefix in front of
// it, which is the namespace ADR-0026 says every Client identifier is
// minted in. Since #1024 that prefix is what authn.Begin reads to refuse
// a session at the other population's routes, so a fixture minting a
// portal session for a bare name is testing a caller the product cannot
// produce -- and would meet a 401 rather than the behavior under test.
//
// Idempotent, so wrapping an identifier that already carries the prefix
// (portalaccount.NewIdentifier's own output, say) is safe.
//
// Deliberately not applied inside SeedPortalUser: the shared-identity RLS
// fixtures (clientauth, message) seed one identity_uid into both `staff`
// and `client_portal_users` on purpose, to hold migration 00006's
// backstop guards honest, and normalizing one half of that pair would
// quietly make those tests assert nothing.
func PortalUID(name string) string {
	if strings.HasPrefix(name, portalaccount.Prefix) {
		return name
	}
	return portalaccount.Prefix + name
}

// RemoveMembership is the bare half of "she left the Practice": every
// practice_memberships row she holds goes, and every policy that reaches
// a Staff row through a live Membership stops reaching hers -- but no
// 'removed' activity event is written. Production never leaves this
// state: RemoveMembershipHandler and logindeletion's endEveryMembership
// both record the event first. So this is for a test that seeds its own
// event beside it (activityfeed's Membership tests), or one whose point
// is the Membership row alone. A test that wants a departure the way
// production leaves one uses EndMembership (#1455).
func RemoveMembership(t *testing.T, db *DB, staffID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`DELETE FROM practice_memberships WHERE staff_id = $1`, staffID,
	); err != nil {
		// coverage:ignore reason: fixture delete failure, not exercised by the happy-path test
		t.Fatalf("testdb: remove membership for staff %q: %v", staffID, err)
	}
}

// EndMembership is "she left the Practice" the way production leaves it:
// the 'removed' Membership event staffauth.RecordMembershipEvent writes,
// naming the roles and employment type she held and who removed her,
// then the DELETE of her one Membership at practiceID -- both in one
// transaction, in the handler's order. That event is what 00116's
// staff_visible_to_own_practice_membership_history keys on, so a
// departed colleague stays named in the Practice's own records.
//
// The diff is built here rather than through RecordMembershipEvent
// because staffauth cannot be imported from this package without a
// cycle (authmail's and mfarecoverymail's in-package tests import it).
// TestEndMembership holds the shape to the one
// TestRemoveMembershipHandler_Success asserts.
func EndMembership(t *testing.T, db *DB, practiceID, staffID, actorStaffID string) {
	t.Helper()
	tx, err := db.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		// coverage:ignore reason: fixture transaction failure, not exercised by the happy-path test
		t.Fatalf("testdb: end membership begin: %v", err)
	}
	defer func() { _ = tx.Rollback() }()

	var roles, employmentType string
	if err := tx.QueryRowContext(t.Context(),
		`SELECT array_to_string(roles, ','), employment_type::text
		   FROM practice_memberships
		  WHERE practice_id = $1 AND staff_id = $2`,
		practiceID, staffID,
	).Scan(&roles, &employmentType); err != nil {
		// coverage:ignore reason: fixture read failure, not exercised by the happy-path test
		t.Fatalf("testdb: read membership for staff %q: %v", staffID, err)
	}
	type fromTo struct {
		From string `json:"from"`
		To   string `json:"to"`
	}
	diff, err := json.Marshal(struct {
		Roles          fromTo `json:"roles"`
		EmploymentType fromTo `json:"employmentType"`
	}{fromTo{From: roles}, fromTo{From: employmentType}})
	if err != nil {
		// coverage:ignore reason: a struct of plain strings always marshals cleanly
		t.Fatalf("testdb: marshal membership diff: %v", err)
	}
	if err := activity.Record(t.Context(), tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectMembership,
		SubjectID:   staffID,
		Action:      string(activity.ActionMembershipRemoved),
		Diff:        diff,
		Actor:       activity.StaffActor(actorStaffID),
	}); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: record membership removal: %v", err)
	}
	if _, err := tx.ExecContext(t.Context(),
		`DELETE FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`,
		practiceID, staffID,
	); err != nil {
		// coverage:ignore reason: fixture delete failure, not exercised by the happy-path test
		t.Fatalf("testdb: end membership for staff %q: %v", staffID, err)
	}
	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: fixture transaction failure, not exercised by the happy-path test
		t.Fatalf("testdb: end membership commit: %v", err)
	}
}

// SeedVisitRequest inserts a waiting Visit Request on engagementID for the
// given days (YYYY-MM-DD), for a test about what a Visit or a Message does
// to a request, not about asking. It returns the request's id.
func SeedVisitRequest(t *testing.T, db *DB, engagementID string, days ...string) (requestID string) {
	t.Helper()
	if len(days) == 0 {
		days = []string{"2026-12-20"}
	}
	encoded, err := json.Marshal(days)
	if err != nil {
		// coverage:ignore reason: a slice of strings always marshals
		t.Fatalf("testdb: encode days: %v", err)
	}
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO visit_requests (practice_id, engagement_id, days, requested_at)
		 SELECT practice_id, id, ARRAY(SELECT jsonb_array_elements_text($2::jsonb))::date[], now() FROM engagements WHERE id = $1
		 RETURNING id`,
		engagementID, string(encoded),
	).Scan(&requestID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed visit request for engagement %q: %v", engagementID, err)
	}
	return requestID
}

// SeedVisitListItem adds one open item the Client wrote to engagementID's list
// for the next Visit (#3934).
func SeedVisitListItem(t *testing.T, db *DB, engagementID, text string) (itemID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO visit_list_items (practice_id, engagement_id, body, added_at)
		 SELECT practice_id, id, $2, now() FROM engagements WHERE id = $1 RETURNING id`,
		engagementID, text,
	).Scan(&itemID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed visit list item for engagement %q: %v", engagementID, err)
	}
	return itemID
}

// SeedPortalUser mints a fresh Portal Account for identityUID and
// attaches it to clientID -- the "a Client has an accepted portal user"
// shape a half-dozen package tests each declared their own copy of.
func SeedPortalUser(t *testing.T, db *DB, identityUID, clientID string) {
	t.Helper()
	SeedPortalAccount(t, db, identityUID, identityUID+"@example.com")
	AttachPortalUser(t, db, identityUID, clientID)
}

// SeedPendingPortalInvite inserts an 'invited' client_portal_users row
// for clientID with a token good for seven days, plus its
// portal_invite_outbox row (default status 'pending') -- mirroring what
// portalinvite.invite() leaves behind right after a Staff member sends an
// invite (#255): "invited, not yet accepted", with the send still
// queued. Returns the client_portal_users row's id.
func SeedPendingPortalInvite(t *testing.T, db *DB, clientID string) (clientPortalUserID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO client_portal_users (client_id, state, invite_token, invite_token_expires_at) VALUES ($1, 'invited', gen_random_uuid(), now() + interval '7 days') RETURNING id`,
		clientID,
	).Scan(&clientPortalUserID); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed pending portal invite for client %q: %v", clientID, err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO portal_invite_outbox (client_portal_user_id) VALUES ($1)`,
		clientPortalUserID,
	); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed portal invite outbox for client %q: %v", clientID, err)
	}
	return clientPortalUserID
}

// SeedPracticeRate inserts a practice_rates row for practiceID/kind
// (e.g. "birth"), using the superuser Admin connection. #967 made a
// rate for the Engagement's kind a precondition of creating a Contract
// at all (PostContractHandler 409s without one), so every test in
// another package that creates a Contract through the handler -- not
// via a direct INSERT INTO contracts, which sets amount_cents itself --
// needs one seeded first.
func SeedPracticeRate(t *testing.T, db *DB, practiceID, kind string, amountCents int64) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_rates (practice_id, kind, amount_cents) VALUES ($1, $2::engagement_kind, $3)`,
		practiceID, kind, amountCents,
	); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed practice rate for kind %q: %v", kind, err)
	}
}

// SeedPushSubscription inserts a push_subscriptions row for
// ownerType/ownerID, using the superuser Admin connection. p256dh_key and
// auth_key are fixed placeholder values -- no caller asserts on them,
// only on the row's existence and its endpoint.
func SeedPushSubscription(t *testing.T, db *DB, ownerType, ownerID, endpoint string) (id string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO push_subscriptions (owner_type, owner_id, endpoint, p256dh_key, auth_key)
		 VALUES ($1, $2, $3, 'p256dh-key', 'auth-key') RETURNING id`,
		ownerType, ownerID, endpoint,
	).Scan(&id); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed push subscription: %v", err)
	}
	return id
}

// openSignupGateSQL is what the template runs once after migrating (see
// migrateTemplate): it opens 00125's signup gate, so a test that signs up
// a Practice about something else is not refused by #1790's allowlist.
// It is opened with no act on record, the shape of a gate opened before
// ops had the act, so no clone starts with an operator in it.
const openSignupGateSQL = `UPDATE signup_gate SET opened_at = now()`

// CloseSignupGate puts 00125's signup gate back to the state a fresh
// database is migrated into: closed, with no act on record. Only a
// test about #1790's gate wants this -- every clone starts open.
func CloseSignupGate(t *testing.T, db *DB) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE signup_gate SET operator_act_id = NULL, opened_at = NULL`,
	); err != nil {
		// coverage:ignore reason: fixture update failure, not exercised by the happy-path test
		t.Fatalf("testdb: close signup gate: %v", err)
	}
}

// SeedClaim writes a Claim on engagementID with its first, draft version,
// the least a Claim's own read finds.
func SeedClaim(t *testing.T, db *DB, practiceID, engagementID string) string {
	t.Helper()
	claimID := Scalar[string](t, db.Admin, `INSERT INTO claims (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, practiceID, engagementID)
	Scalar[string](t, db.Admin,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number)
		 VALUES ($1, $2, 1, '1', upper(substr(md5($3), 1, 17))) RETURNING id`, practiceID, claimID, claimID)
	return claimID
}

// SignStatements makes dates the Certification Statements on file for a
// doula, or for the group the Practice bills as when staffID is empty, in
// place of any already there.
func SignStatements(t *testing.T, db *DB, practiceID, staffID string, dates ...string) {
	t.Helper()
	for _, step := range []struct {
		query string
		args  []any
	}{
		{`DELETE FROM certification_statements cs
		   WHERE cs.practice_id = $1 AND cs.membership_id IS NOT DISTINCT FROM
		         (SELECT id FROM practice_memberships WHERE practice_id = $1 AND staff_id = NULLIF($2, '')::uuid)`, []any{practiceID, staffID}},
		{`INSERT INTO certification_statements (practice_id, membership_id, group_npi, signed_on)
		  SELECT p.id, pm.id, CASE WHEN $2 = '' THEN p.billing_npi END, d.signed_on
		    FROM practices p
		    LEFT JOIN practice_memberships pm ON pm.practice_id = p.id AND pm.staff_id = NULLIF($2, '')::uuid
		    CROSS JOIN unnest(string_to_array($3, ',')::date[]) AS d(signed_on)
		   WHERE p.id = $1`, []any{practiceID, staffID, strings.Join(dates, ",")}},
	} {
		if _, err := db.Admin.ExecContext(t.Context(), step.query, step.args...); err != nil {
			// coverage:ignore reason: fixture write failure, not exercised by the happy-path test
			t.Fatalf("testdb: sign statements: %v", err)
		}
	}
}

// SeedSupportPerson gives identifier, an already-seeded Portal Account, an
// accepted access to engagementID (ADR-0083), using the superuser Admin
// connection. Returns the support_people row's id.
func SeedSupportPerson(t *testing.T, db *DB, engagementID, identifier, name string, seesMessages bool) (id string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO support_people (practice_id, engagement_id, state, name, email, sees_messages, identity_uid, invited_at, accepted_at)
		 SELECT e.practice_id, e.id, 'accepted', $3, a.sign_in_address, $4, a.identifier, now(), now()
		   FROM engagements e, portal_accounts a WHERE e.id = $1 AND a.identifier = $2
		 RETURNING id`,
		engagementID, identifier, name, seesMessages,
	).Scan(&id); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed support person for engagement %q: %v", engagementID, err)
	}
	return id
}

// SeedSupportInvite leaves an invitation nobody has accepted on
// engagementID, good for seven days, with no mail queued.
func SeedSupportInvite(t *testing.T, db *DB, engagementID, name, email string) (id, token string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO support_people (practice_id, engagement_id, name, email, sees_messages, invite_token, invite_token_expires_at, invited_at)
		 SELECT practice_id, id, $2, $3, false, gen_random_uuid(), now() + interval '7 days', now() FROM engagements WHERE id = $1
		 RETURNING id, invite_token::text`,
		engagementID, name, email,
	).Scan(&id, &token); err != nil {
		// coverage:ignore reason: fixture insert failure, not exercised by the happy-path test
		t.Fatalf("testdb: seed support person invite for engagement %q: %v", engagementID, err)
	}
	return id, token
}
