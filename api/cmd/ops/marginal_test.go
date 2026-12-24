package main

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/testdb"
)

const statusSent = "sent"

// withoutForeignKeys answers functions that run a statement, and one that runs a statement returning an id,
// on a connection that does not check foreign keys, closed when the test ends.
func (s *opsStack) withoutForeignKeys() (run func(query string, args ...any), insertID func(query string, args ...any) string) {
	s.t.Helper()
	conn, err := s.db.Admin.Conn(s.t.Context())
	if err != nil {
		s.t.Fatalf("admin conn: %v", err)
	}
	s.t.Cleanup(func() { _ = conn.Close() })
	run = func(query string, args ...any) {
		if _, err := conn.ExecContext(s.t.Context(), query, args...); err != nil {
			s.t.Fatalf("exec %q: %v", query, err)
		}
	}
	insertID = func(query string, args ...any) string {
		var id string
		if err := conn.QueryRowContext(s.t.Context(), query, args...).Scan(&id); err != nil {
			s.t.Fatalf("exec %q: %v", query, err)
		}
		return id
	}
	run(`SET session_replication_role = replica`)
	return run, insertID
}

// seedUsage gives the first Practice in October four eligibility checks that
// Stedi bills (two answers, a timeout and a payer's refusal; and three it does
// not bill, two that never called it and one it answered with an error, and
// one in September), two claims sent (and one not yet), and three emails sent from two outboxes (and
// one pending, one in September). The Practice for testing gets one of each.
func (s *costsStack) seedUsage(practiceID, testingID string) {
	s.t.Helper()
	run, _ := s.withoutForeignKeys()
	check := func(practice, outcome, reason string, at time.Time) {
		run(`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome, reason)
		     VALUES ($1, gen_random_uuid(), gen_random_uuid(), $2, '2026-10-20', 'MCDNY', $3, NULLIF($4, ''))`, practice, at, outcome, reason)
	}
	claim := func(practice, status string, at time.Time) {
		var sentAt *time.Time
		if status == statusSent {
			sentAt = &at
		}
		run(`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, created_at, sent_at)
		     VALUES ($1, gen_random_uuid(), gen_random_uuid(), $2::claim_submissions_status, $3, $4)`, practice, status, at, sentAt)
	}
	outbox := func(table, practice, status string, at time.Time) {
		var sentAt *time.Time
		if status == statusSent {
			sentAt = &at
		}
		run(`INSERT INTO `+table+` (practice_id, status, sent_at, next_attempt_at) VALUES ($1, $2::`+table+`_status, $3, $4)`, practice, status, sentAt, at)
	}
	oct := nyTime(time.October, 10)
	check(practiceID, "covered", "", oct)
	check(practiceID, "not_covered", "", oct)
	check(practiceID, "failed", "timeout", oct)
	check(practiceID, "failed", "payer_refused", oct)
	check(practiceID, "failed", "unavailable", oct)
	check(practiceID, "failed", "not_answering", oct)
	check(practiceID, "failed", "details_missing", oct)
	check(practiceID, "failed", "not_configured", oct)
	check(practiceID, "covered", "", nyTime(time.September, 30))
	claim(practiceID, "sent", oct)
	claim(practiceID, "sent", oct.Add(time.Hour))
	claim(practiceID, "pending", oct)
	outbox("low_credit_outbox", practiceID, "sent", oct)
	outbox("low_credit_outbox", practiceID, "sent", oct.Add(time.Hour))
	outbox("payout_outbox", practiceID, "sent", oct)
	outbox("payout_outbox", practiceID, "pending", oct)
	outbox("low_credit_outbox", practiceID, "sent", nyTime(time.September, 30))
	check(testingID, "covered", "", oct)
	claim(testingID, "sent", oct)
	outbox("low_credit_outbox", testingID, "sent", oct)
}

func (s *opsStack) practiceByName(name string) string {
	s.t.Helper()
	var id string
	if err := s.db.Admin.QueryRowContext(s.t.Context(), `SELECT id FROM practices WHERE name = $1`, name).Scan(&id); err != nil {
		s.t.Fatalf("practice %q: %v", name, err)
	}
	return id
}

func practiceNamed(t *testing.T, read opsapi.UnitCostRead, name string) opsapi.PracticeCost {
	t.Helper()
	for _, p := range read.Practices {
		if p.Name == name {
			return p
		}
	}
	t.Fatalf("no Practice %q in %+v", name, read.Practices)
	return opsapi.PracticeCost{}
}

func TestUnitCost_CountsWhatEachPracticeUsedAndEstimatesWhatItCost(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	s.seedOctober()
	s.seedUsage(s.practiceByName("Rooted Birth Collective"), s.practiceByName("Proof Practice"))

	read := s.readUnitCost("?month=" + october)

	rooted := practiceNamed(t, read, "Rooted Birth Collective")
	if rooted.ForTesting || rooted.CreditsSpent != 3 || rooted.EligibilityChecks != 4 || rooted.ClaimSubmissions != 2 || rooted.ERAs != 0 || rooted.EmailsSent != 3 {
		t.Errorf("Rooted = %+v, want 3 Credits, 4 checks, 2 claims, no ERAs, 3 emails", rooted)
	}
	if rooted.StripeFeeCents != 128 || rooted.StediCents != 180 || rooted.EmailCents != 1 || rooted.MarginalCents != 309 {
		t.Errorf("Rooted costs = %+v, want 128 Stripe, 180 Stedi, 1 email, 309 marginal", rooted)
	}
	want64(t, "Rooted marginal per Engagement", rooted.MarginalPerEngagementCents, 103)

	proof := practiceNamed(t, read, "Proof Practice")
	if !proof.ForTesting || proof.CreditsSpent != 4 || proof.StripeFeeCents != 262 || proof.StediCents != 60 || proof.MarginalCents != 322 {
		t.Errorf("Proof = %+v, want a Practice for testing with 4 Credits, 262 Stripe, 60 Stedi", proof)
	}
	if read.Practices[len(read.Practices)-1].Name != "Proof Practice" {
		t.Errorf("order = %+v, want Practices for testing last", read.Practices)
	}

	stripe := lineOf(t, read, stripePurchaseVendor)
	stedi := lineOf(t, read, stediVendor)
	mail := lineOf(t, read, emailVendor)
	for _, l := range []opsapi.CostLine{stripe, stedi, mail} {
		if l.Source != "estimated" || l.Kind != opsapi.CostKindPlatform {
			t.Errorf("line %+v, want an estimated Platform line", l)
		}
	}
	want64(t, "Stripe fee on purchases", stripe.AmountCents, 128)
	want64(t, "Stedi", stedi.AmountCents, 180)
	want64(t, "Email", mail.AmountCents, 1)
	if stedi.Note != "4 checks, 2 claims, 0 ERAs" || mail.Note != "3 emails" {
		t.Errorf("notes = %q and %q, want the counts of Practices not for testing", stedi.Note, mail.Note)
	}
	if read.Totals.MarginalCents != 309 || read.Totals.PlatformCents != 3309 {
		t.Errorf("totals = %+v, want 309 marginal and 3309 Platform, the Practice for testing left out", read.Totals)
	}
	want64(t, "marginal per Engagement", read.PerEngagement.MarginalCents, 103)
	want64(t, "fully loaded", read.PerEngagement.PlatformCents, 1103)
}

func (s *costsStack) seedERAs(practiceID string, count int, at time.Time) {
	s.t.Helper()
	run, _ := s.withoutForeignKeys()
	for range count {
		run(`INSERT INTO claim_payments (practice_id, claim_id, version_id, file_id, trace_number, paid_cents, received_at)
		     VALUES ($1, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()::text, 5000, $2)`, practiceID, at)
	}
}

func TestUnitCost_CountsTheERAsReceivedInTheMonthBesideChecksAndClaims(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	s.seedOctober()
	rooted, proof := s.practiceByName("Rooted Birth Collective"), s.practiceByName("Proof Practice")
	s.seedERAs(rooted, 2, nyTime(time.October, 20))
	s.seedERAs(rooted, 1, nyTime(time.September, 30))
	s.seedERAs(proof, 1, nyTime(time.October, 20))

	read := s.readUnitCost("?month=" + october)

	if p := practiceNamed(t, read, "Rooted Birth Collective"); p.ERAs != 2 || p.StediCents != 40 {
		t.Errorf("Rooted = %+v, want 2 ERAs at 20 cents", p)
	}
	if p := practiceNamed(t, read, "Proof Practice"); p.ERAs != 1 || p.StediCents != 20 {
		t.Errorf("Proof = %+v, want 1 ERA at 20 cents", p)
	}
	stedi := lineOf(t, read, stediVendor)
	want64(t, "Stedi", stedi.AmountCents, 40)
	if stedi.Note != "0 checks, 0 claims, 2 ERAs" {
		t.Errorf("note = %q, want the ERAs of Practices not for testing counted", stedi.Note)
	}
}

func TestStediRate_ChangesTierAtEachBoundary(t *testing.T) {
	cases := []struct {
		name  string
		tiers []stediTier
		total int
		want  int64
	}{
		{"checks at 0", stediEligibilityTiers, 0, 30},
		{"checks at 250", stediEligibilityTiers, 250, 30},
		{"checks at 251", stediEligibilityTiers, 251, 15},
		{"checks at 3500", stediEligibilityTiers, 3500, 15},
		{"checks at 3501", stediEligibilityTiers, 3501, 10},
		{"checks at 10000", stediEligibilityTiers, 10000, 10},
		{"checks at 10001", stediEligibilityTiers, 10001, 8},
		{"claims at 500", stediClaimTiers, 500, 30},
		{"claims at 501", stediClaimTiers, 501, 20},
		{"claims at 2500", stediClaimTiers, 2500, 20},
		{"claims at 2501", stediClaimTiers, 2501, 12},
		{"claims at 10000", stediClaimTiers, 10000, 12},
		{"claims at 10001", stediClaimTiers, 10001, 10},
		{"ERAs at 500", stediERATiers, 500, 20},
		{"ERAs at 501", stediERATiers, 501, 15},
		{"ERAs at 2500", stediERATiers, 2500, 15},
		{"ERAs at 2501", stediERATiers, 2501, 10},
		{"ERAs at 10000", stediERATiers, 10000, 10},
		{"ERAs at 10001", stediERATiers, 10001, 8},
	}
	for _, c := range cases {
		if got := stediRate(c.tiers, c.total); got != c.want {
			t.Errorf("%s: rate = %d, want %d", c.name, got, c.want)
		}
	}
}

func TestStediRatesFor_ChoosesEachRateFromTheAccountsWholeMonthTestPracticesIncluded(t *testing.T) {
	practices := []opsapi.PracticeCost{
		{EligibilityChecks: 200, ClaimSubmissions: 400, ERAs: 300},
		{ForTesting: true, EligibilityChecks: 51, ClaimSubmissions: 101, ERAs: 201},
	}

	got := stediRatesFor(practices)

	if got != (stediRates{check: 15, claim: 20, era: 15}) {
		t.Errorf("rates = %+v, want each product one tier down: the test Practice's calls count toward the tier", got)
	}
	for i := range practices {
		estimate(&practices[i], got)
	}
	if practices[0].StediCents != 200*15+400*20+300*15 {
		t.Errorf("Stedi = %d, want the rates applied to the Practice's own counts", practices[0].StediCents)
	}
}

func TestUnitCost_AnEnteredStediChargeReplacesTheEstimateAndTheEstimateStaysBesideIt(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	s.seedOctober()
	s.seedUsage(s.practiceByName("Rooted Birth Collective"), s.practiceByName("Proof Practice"))
	before := s.readUnitCost("?month=" + october)
	if w := s.enterLine(lineBody(october, "stedi", "platform", 500), "key-stedi"); w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}

	read := s.readUnitCost("?month=" + october)

	var stedi []opsapi.CostLine
	for _, l := range read.Lines {
		if strings.EqualFold(l.Vendor, stediVendor) {
			stedi = append(stedi, l)
		}
	}
	if len(stedi) != 1 || stedi[0].Vendor != stediVendor || stedi[0].Source != opsapi.CostSourceEntered || stedi[0].EnteredBy == nil {
		t.Fatalf("Stedi lines = %+v, want one entered line", stedi)
	}
	want64(t, "entered Stedi", stedi[0].AmountCents, 500)
	want64(t, "estimate beside it", stedi[0].EstimateCents, 180)
	if read.Totals.PlatformCents != before.Totals.PlatformCents-180+500 {
		t.Errorf("Platform total = %d, want the entered 500 in place of the estimated 180 (was %d)", read.Totals.PlatformCents, before.Totals.PlatformCents)
	}
	if read.Totals.MarginalCents != before.Totals.MarginalCents {
		t.Errorf("marginal = %d, want the estimate kept (was %d)", read.Totals.MarginalCents, before.Totals.MarginalCents)
	}
	if rooted := practiceNamed(t, read, "Rooted Birth Collective"); rooted.StediCents != 180 {
		t.Errorf("Rooted Stedi = %d, want the Practice's figure left an estimate", rooted.StediCents)
	}
}

func TestUnitCost_ReadsStripesOwnFeesForTheMonthAsAMeasuredPlatformLine(t *testing.T) {
	fees := &fakeFees{cents: 250}
	s := newCostsStackWith(t, &fakeSpend{cents: 3000}, fees)
	s.seedOctober()

	read := s.readUnitCost("?month=" + october)

	line := lineOf(t, read, stripeVendor)
	if line.Source != "measured" || line.Kind != opsapi.CostKindPlatform {
		t.Errorf("Stripe line = %+v, want a measured Platform line", line)
	}
	want64(t, "Stripe", line.AmountCents, 250)
	if read.Totals.PlatformCents != 3000+250+128 || !read.Totals.PlatformComplete {
		t.Errorf("totals = %+v, want Stripe's own fees in the Platform total", read.Totals)
	}
	if !fees.start.Equal(time.Date(2026, 10, 1, 0, 0, 0, 0, newYork)) || !fees.end.Equal(time.Date(2026, 11, 1, 0, 0, 0, 0, newYork)) {
		t.Errorf("Stripe asked for %s to %s, want October in New York time", fees.start, fees.end)
	}
}

func TestUnitCost_StripesFeesReadNotConnectedWithoutAKeyOrWhenStripeFails(t *testing.T) {
	for name, fees := range map[string]*fakeFees{"no key": nil, "Stripe failing": {err: errors.New("stripe fees: status 403")}} {
		t.Run(name, func(t *testing.T) {
			s := newCostsStackWith(t, &fakeSpend{cents: 3000}, fees)
			s.seedOctober()

			read := s.readUnitCost("?month=" + october)

			if lineOf(t, read, stripeVendor).AmountCents != nil || read.Totals.PlatformComplete {
				t.Errorf("Stripe read as connected: %+v", read.Lines)
			}
			if read.Engagements.CreditsSpent != 3 || lineOf(t, read, "GCP").AmountCents == nil || lineOf(t, read, stediVendor).AmountCents == nil {
				t.Errorf("the rest of the read did not stand: %+v", read)
			}
		})
	}
}

func TestUnitCost_ListsNoPracticeWhenNothingWasUsed(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})

	read := s.readUnitCost("")

	if len(read.Practices) != 0 || read.Totals.MarginalCents != 0 || read.PerEngagement.MarginalCents != nil {
		t.Errorf("read = %+v, want no Practices and no marginal figure", read)
	}
	if !slices.ContainsFunc(read.Lines, func(l opsapi.CostLine) bool {
		return l.Vendor == emailVendor && l.AmountCents != nil && *l.AmountCents == 0
	}) {
		t.Errorf("lines = %+v, want an Email line at 0", read.Lines)
	}
}

func TestPracticeCost_RoundsEmailToTheCentAndHasNoPerEngagementWithoutCredits(t *testing.T) {
	cases := []struct {
		emails int
		want   int64
	}{{0, 0}, {2, 0}, {3, 1}, {1000, 180}}
	for _, c := range cases {
		p := opsapi.PracticeCost{EmailsSent: c.emails}
		estimate(&p, stediRates{})
		if p.EmailCents != c.want || p.MarginalPerEngagementCents != nil {
			t.Errorf("%d emails: %+v, want %d cents and no per-Engagement figure", c.emails, p, c.want)
		}
	}
}

func (s *opsStack) setLotFee(lotID string, cents int) {
	s.t.Helper()
	s.exec(`UPDATE credit_ledger SET stripe_fee_cents = $2 WHERE id = $1`, lotID, cents)
}

func TestUnitCost_UsesTheStoredStripeFeeAndMarksTheLineMeasuredWhenEverySpendHasOne(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	practiceID := testdb.SeedPractice(t, s.db, "Fee Practice")
	s.signedUp(practiceID, nyTime(time.July, 20))
	grant := s.lot(practiceID, "founding_grant", 2, 0, nyTime(time.July, 20))
	bought := s.lot(practiceID, "purchase", 5, 2000, nyTime(time.August, 3))
	s.setLotFee(bought, 350)
	s.consumeFrom(practiceID, "Hannah Sorensen", bought, nyTime(time.October, 4))
	s.consumeFrom(practiceID, "Camille Boyd", bought, nyTime(time.October, 5))
	s.consumeFrom(practiceID, "Nadia Haddad", grant, nyTime(time.October, 6))

	read := s.readUnitCost("?month=" + october)

	practice := practiceNamed(t, read, "Fee Practice")
	if practice.StripeFeeCents != 140 || practice.StripeFeeEstimatedCredits != 0 {
		t.Errorf("practice = %+v, want 140 cents, two of a stored 350 shared across five Credits, and no estimated Credit", practice)
	}
	line := lineOf(t, read, stripePurchaseVendor)
	if line.Source != opsapi.CostSourceMeasured {
		t.Errorf("Stripe purchase line = %+v, want a measured line: every spend has a stored fee, and a granted Credit needs none", line)
	}
	want64(t, "Stripe fee on purchases", line.AmountCents, 140)
}

func TestUnitCost_EstimatesTheFeeOfAPurchaseWhoseFeeWasNotStored(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	practiceID := testdb.SeedPractice(t, s.db, "Mixed Practice")
	s.signedUp(practiceID, nyTime(time.July, 20))
	stored := s.lot(practiceID, "purchase", 5, 2000, nyTime(time.August, 3))
	s.setLotFee(stored, 350)
	unread := s.lot(practiceID, "purchase", 5, 2000, nyTime(time.August, 4))
	s.consumeFrom(practiceID, "Hannah Sorensen", stored, nyTime(time.October, 4))
	s.consumeFrom(practiceID, "Camille Boyd", unread, nyTime(time.October, 5))

	read := s.readUnitCost("?month=" + october)

	practice := practiceNamed(t, read, "Mixed Practice")
	if practice.StripeFeeCents != 134 || practice.StripeFeeEstimatedCredits != 1 {
		t.Errorf("practice = %+v, want 134 cents (70 stored, 64 estimated) with one estimated Credit", practice)
	}
	line := lineOf(t, read, stripePurchaseVendor)
	if line.Source != opsapi.CostSourceEstimated {
		t.Errorf("Stripe purchase line = %+v, want an estimated line while a spend has no stored fee", line)
	}
}

// seedJoinedMail gives each Practice sent email through every outbox that reaches
// it by a join, and the first some that must not count: a pending row, a row in
// September, and a portal invite.
func (s *costsStack) seedJoinedMail(practiceID, otherID string) {
	s.t.Helper()
	run, insertID := s.withoutForeignKeys()
	oct := nyTime(time.October, 10)
	outbox := func(table, parentColumn, parentID, status string, at time.Time) {
		var sentAt *time.Time
		if status == statusSent {
			sentAt = &at
		}
		run(`INSERT INTO `+table+` (`+parentColumn+`, status, sent_at, next_attempt_at) VALUES ($1, $2::`+table+`_status, $3, $4)`,
			parentID, status, sentAt, at)
	}

	for _, p := range []string{practiceID, otherID} {
		_, engagementID := testdb.SeedEngagement(s.t, s.db, p)
		offerID := insertID(`INSERT INTO engagement_offers (engagement_id, staff_id, employment_type, client_first_initial, client_area, due_date, offered_by, expires_at)
			VALUES ($1, gen_random_uuid(), 'employee', 'H', 'North', '2026-12-01', gen_random_uuid(), '2027-01-01') RETURNING id`, engagementID)
		requestID := insertID(`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by)
			VALUES ($1, gen_random_uuid(), 'birth', gen_random_uuid()) RETURNING id`, p)
		consultationID := insertID(`INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at)
			VALUES ($1, 'Ana Lopez', 'ana@example.com', repeat('a', 64), $2) RETURNING id`, p, oct)
		invitationID := insertID(`INSERT INTO practice_invitations (practice_id, address, roles, employment_type, token_digest, invited_by, expires_at)
			VALUES ($1, 'bea@example.com', '{doula}', 'employee', 'digest', gen_random_uuid(), '2027-01-01') RETURNING id`, p)
		recipients := 1
		if p == practiceID {
			recipients = 2
		}
		for range recipients {
			outbox("engagement_offer_outbox", "offer_id", offerID, "sent", oct)
			run(`INSERT INTO engagement_request_outbox (request_id, staff_id, status, sent_at, next_attempt_at) VALUES ($1, gen_random_uuid(), 'sent', $2, $2)`, requestID, oct)
		}
		run(`INSERT INTO consultation_request_outbox (request_id, staff_id, status, sent_at, next_attempt_at, created_at)
		     VALUES ($1, gen_random_uuid(), 'sent', $2, $2, $2)`, consultationID, oct)
		outbox("staff_invite_outbox", "invitation_id", invitationID, "sent", oct)
		if p == practiceID {
			outbox("engagement_offer_outbox", "offer_id", offerID, "pending", oct)
			outbox("engagement_offer_outbox", "offer_id", offerID, "sent", nyTime(time.September, 30))
			run(`INSERT INTO portal_invite_outbox (client_portal_user_id, status, sent_at) VALUES (gen_random_uuid(), 'sent', $1)`, oct)
		}
	}
}

func TestUnitCost_CountsEmailThatReachesAPracticeByAJoin(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	practiceID := testdb.SeedPractice(t, s.db, "Joined Practice")
	otherID := testdb.SeedPractice(t, s.db, "Other Practice")
	s.seedJoinedMail(practiceID, otherID)

	read := s.readUnitCost("?month=" + october)

	if joined := practiceNamed(t, read, "Joined Practice"); joined.EmailsSent != 6 {
		t.Errorf("Joined = %+v, want 6 emails: two offers, two requests, a consultation request and an invitation", joined)
	}
	if other := practiceNamed(t, read, "Other Practice"); other.EmailsSent != 4 {
		t.Errorf("Other = %+v, want its own 4 emails", other)
	}
}

func TestUnitCost_CountsEmailWithNoPracticeIntoALineOfItsOwn(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	run, _ := s.withoutForeignKeys()
	oct := nyTime(time.October, 10)
	run(`INSERT INTO portal_magic_link_outbox (identity_uid, status, sent_at) VALUES ('uid-a', 'sent', $1), ('uid-b', 'sent', $1), ('uid-c', 'pending', NULL), ('uid-d', 'sent', $2)`,
		oct, nyTime(time.September, 30))
	run(`INSERT INTO session_notice_outbox (identity_uid, kind, status, sent_at) VALUES ('uid-e', 'new_signin', 'sent', $1)`, oct)

	read := s.readUnitCost("?month=" + october)

	line := lineOf(t, read, platformEmailVendor)
	if line.Source != opsapi.CostSourceEstimated || line.Kind != opsapi.CostKindPlatform || line.Note != "3 emails" {
		t.Errorf("line = %+v, want an estimated Platform line of 3 emails", line)
	}
	want64(t, "email with no Practice", line.AmountCents, 1)
	if read.Totals.MarginalCents != 0 || len(read.Practices) != 0 {
		t.Errorf("read = %+v, want the email attributed to no Practice and left out of the marginal figure", read)
	}
}
