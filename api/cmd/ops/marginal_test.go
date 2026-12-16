package main

import (
	"errors"
	"slices"
	"testing"
	"time"
)

// seedUsage gives the first Practice in October three eligibility checks that
// reached the clearinghouse (and two that did not, and one in September), two
// claims sent (and one not yet), and three emails sent from two outboxes (and
// one pending, one in September). The Practice for testing gets one of each.
func (s *costsStack) seedUsage(practiceID, testingID string) {
	s.t.Helper()
	conn, err := s.db.Admin.Conn(s.t.Context())
	if err != nil {
		s.t.Fatalf("admin conn: %v", err)
	}
	defer func() { _ = conn.Close() }()
	run := func(query string, args ...any) {
		if _, err := conn.ExecContext(s.t.Context(), query, args...); err != nil {
			s.t.Fatalf("exec %q: %v", query, err)
		}
	}
	run(`SET session_replication_role = replica`)
	check := func(practice, outcome, reason string, at time.Time) {
		run(`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome, reason)
		     VALUES ($1, gen_random_uuid(), gen_random_uuid(), $2, '2026-10-20', 'MCDNY', $3, NULLIF($4, ''))`, practice, at, outcome, reason)
	}
	claim := func(practice, status string, at time.Time) {
		var sentAt *time.Time
		if status == "sent" {
			sentAt = &at
		}
		run(`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, created_at, sent_at)
		     VALUES ($1, gen_random_uuid(), gen_random_uuid(), $2::claim_submissions_status, $3, $4)`, practice, status, at, sentAt)
	}
	outbox := func(table, practice, status string, at time.Time) {
		var sentAt *time.Time
		if status == "sent" {
			sentAt = &at
		}
		run(`INSERT INTO `+table+` (practice_id, status, sent_at, next_attempt_at) VALUES ($1, $2::`+table+`_status, $3, $4)`, practice, status, sentAt, at)
	}
	oct := nyTime(time.October, 10)
	check(practiceID, "covered", "", oct)
	check(practiceID, "not_covered", "", oct)
	check(practiceID, "failed", "unavailable", oct)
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

func practiceNamed(t *testing.T, read unitCostRead, name string) practiceCost {
	t.Helper()
	for _, p := range read.Practices {
		if p.Name == name {
			return p
		}
	}
	t.Fatalf("no Practice %q in %+v", name, read.Practices)
	return practiceCost{}
}

func TestUnitCost_CountsWhatEachPracticeUsedAndEstimatesWhatItCost(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	s.seedOctober()
	s.seedUsage(s.practiceByName("Rooted Birth Collective"), s.practiceByName("Proof Practice"))

	read := s.readUnitCost("?month=" + october)

	rooted := practiceNamed(t, read, "Rooted Birth Collective")
	if rooted.ForTesting || rooted.CreditsSpent != 3 || rooted.EligibilityChecks != 3 || rooted.ClaimSubmissions != 2 || rooted.EmailsSent != 3 {
		t.Errorf("Rooted = %+v, want 3 Credits, 3 checks, 2 claims, 3 emails", rooted)
	}
	if rooted.StripeFeeCents != 128 || rooted.StediCents != 150 || rooted.EmailCents != 1 || rooted.MarginalCents != 279 {
		t.Errorf("Rooted costs = %+v, want 128 Stripe, 150 Stedi, 1 email, 279 marginal", rooted)
	}
	want64(t, "Rooted marginal per Engagement", rooted.MarginalPerEngagementCents, 93)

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
	for _, l := range []costLine{stripe, stedi, mail} {
		if l.Source != "estimated" || l.Kind != costKindPlatform {
			t.Errorf("line %+v, want an estimated Platform line", l)
		}
	}
	want64(t, "Stripe fee on purchases", stripe.AmountCents, 128)
	want64(t, "Stedi", stedi.AmountCents, 150)
	want64(t, "Email", mail.AmountCents, 1)
	if stedi.Note != "3 checks, 2 claims" || mail.Note != "3 emails" {
		t.Errorf("notes = %q and %q, want the counts of Practices not for testing", stedi.Note, mail.Note)
	}
	if read.Totals.MarginalCents != 279 || read.Totals.PlatformCents != 3279 {
		t.Errorf("totals = %+v, want 279 marginal and 3279 Platform, the Practice for testing left out", read.Totals)
	}
	want64(t, "marginal per Engagement", read.PerEngagement.MarginalCents, 93)
	want64(t, "fully loaded", read.PerEngagement.PlatformCents, 1093)
}

func TestUnitCost_ReadsStripesOwnFeesForTheMonthAsAMeasuredPlatformLine(t *testing.T) {
	fees := &fakeFees{cents: 250}
	s := newCostsStackWith(t, &fakeSpend{cents: 3000}, fees)
	s.seedOctober()

	read := s.readUnitCost("?month=" + october)

	line := lineOf(t, read, stripeVendor)
	if line.Source != "measured" || line.Kind != costKindPlatform {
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
	if !slices.ContainsFunc(read.Lines, func(l costLine) bool { return l.Vendor == emailVendor && l.AmountCents != nil && *l.AmountCents == 0 }) {
		t.Errorf("lines = %+v, want an Email line at 0", read.Lines)
	}
}

func TestPracticeCost_RoundsEmailToTheCentAndHasNoPerEngagementWithoutCredits(t *testing.T) {
	cases := []struct {
		emails int
		want   int64
	}{{0, 0}, {2, 0}, {3, 1}, {1000, 180}}
	for _, c := range cases {
		p := practiceCost{EmailsSent: c.emails}
		p.estimate()
		if p.EmailCents != c.want || p.MarginalPerEngagementCents != nil {
			t.Errorf("%d emails: %+v, want %d cents and no per-Engagement figure", c.emails, p, c.want)
		}
	}
}
