package engagementrequest_test

import (
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const msgOutOfCredits = "This Practice has no Credits left. An Owner or Admin can buy more."

type raceAnswer struct {
	status int
	body   []byte
}

// lockPractice is a rival act that takes the Practice's row the strong way,
// as buying Credits and an operator's refund do, and holds nothing else.
func (e *env) lockPractice() raceAnswer {
	if _, err := e.DB.Admin.ExecContext(e.T.Context(), `SELECT 1 FROM practices WHERE id = $1 FOR UPDATE`, e.Practice.ID); err != nil {
		return raceAnswer{http.StatusInternalServerError, []byte(err.Error())}
	}
	return raceAnswer{status: http.StatusOK}
}

func (e *env) post(url string, opts ...reqtest.Option) func() raceAnswer {
	return func() raceAnswer {
		resp := reqtest.Do(e.T, http.MethodPost, url, opts...)
		defer func() { _ = resp.Body.Close() }()
		return raceAnswer{resp.StatusCode, reqtest.ReadBody(e.T, resp)}
	}
}

// race holds the Practice's row, starts each act once the one before it is
// waiting on a lock, and lets them all go together. Rows that point at the
// Practice can still be written while it is held, so an act that writes one
// before it takes the row gets that far.
func (e *env) race(acts ...func() raceAnswer) []raceAnswer {
	e.T.Helper()
	e.DB.OptOutOfOneConnectionPool("the approvals overlap on purpose, each on its own connection")
	// jscpd:ignore-start -- the holding transaction each concurrency test opens over the row its own acts meet on
	held, err := e.DB.Admin.BeginTx(e.T.Context(), nil)
	if err != nil {
		e.T.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = held.Rollback() }()
	if _, err := held.ExecContext(e.T.Context(), `SELECT 1 FROM practices WHERE id = $1 FOR NO KEY UPDATE`, e.Practice.ID); err != nil {
		e.T.Fatalf("hold the Practice: %v", err)
	}
	// jscpd:ignore-end
	answers := make([]chan raceAnswer, len(acts))
	for i, act := range acts {
		answers[i] = make(chan raceAnswer, 1)
		go func() {
			defer close(answers[i])
			answers[i] <- act()
		}()
		e.awaitLockWaiters(i + 1)
	}
	if err := held.Rollback(); err != nil {
		e.T.Fatalf("let the Practice go: %v", err)
	}
	got := make([]raceAnswer, len(acts))
	for i := range answers {
		got[i] = <-answers[i]
	}
	return got
}

func (e *env) awaitLockWaiters(want int) {
	e.T.Helper()
	waiting := 0
	for deadline := time.Now().Add(time.Minute); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if waiting = testdb.Scalar[int](e.T, e.DB.Admin,
			`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`); waiting == want {
			return
		}
	}
	e.T.Fatalf("acts waiting on a lock = %d, want %d", waiting, want)
}

// requireSpent wants spent Engagements made and paid for, and every other
// Credit of had still there.
func (e *env) requireSpent(had, spent int) {
	e.T.Helper()
	if n := countRows(e.T, e.DB, "engagements", e.Practice.ID); n != spent {
		e.T.Errorf("Engagements = %d, want %d", n, spent)
	}
	if n := testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(DISTINCT consumed_engagement_id) FROM credit_ledger WHERE practice_id = $1 AND origin = 'consumption'`, e.Practice.ID); n != spent {
		e.T.Errorf("Engagements with a Credit spent on them = %d, want %d", n, spent)
	}
	balance, err := billing.Balance(e.T.Context(), e.DB.BeginAdmin(e.T), e.Practice.ID)
	if err != nil || balance != had-spent {
		e.T.Errorf("balance = %d, %v, want %d", balance, err, had-spent)
	}
	if left := testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT sum(remaining) FROM credit_lots($1, now())`, e.Practice.ID); left != had-spent {
		e.T.Errorf("Credits left in the lots = %d, want %d", left, had-spent)
	}
}

func requireOutOfCredits(t *testing.T, got raceAnswer) {
	t.Helper()
	var refusal apierr.APIError
	if err := json.Unmarshal(got.body, &refusal); err != nil {
		t.Fatalf("decode %q: %v", got.body, err)
	}
	if got.status != http.StatusPaymentRequired || refusal.Message != msgOutOfCredits {
		t.Fatalf("refusal = %d %+v, want 402 %q", got.status, refusal, msgOutOfCredits)
	}
}

// TestApprovals_TwoAtOnce is #4216: two people start work with two different
// Clients at one moment, by approving a Request or by starting it
// themselves. Each Engagement costs one Credit, and with one Credit left
// one of them is told there are none.
func TestApprovals_TwoAtOnce(t *testing.T) {
	for _, how := range []struct {
		name string
		ok   int
		act  func(e *env, c fixture.ClientRecord, as reqtest.Option) func() raceAnswer
	}{
		{"approving", http.StatusOK, func(e *env, c fixture.ClientRecord, as reqtest.Option) func() raceAnswer {
			return e.post(e.requestURL(e.pendingFor(c, testKindBirth, e.Staff), "/approve"), as)
		}},
		{"starting directly", http.StatusCreated, func(e *env, c fixture.ClientRecord, as reqtest.Option) func() raceAnswer {
			return e.post(e.askURL(c.ID), as, reqtest.JSON(birthAsk))
		}},
	} {
		for _, credits := range []int{1, 3} {
			for _, rival := range []bool{false, true} {
				t.Run(fmt.Sprintf("%s, %d Credits, rival %t", how.name, credits, rival), func(t *testing.T) {
					e := newEnv(t, signedInAs(fixture.Owner()), fixture.InPractice(fixture.Credits(credits)))
					admin := reqtest.Session(fixture.Session(t, e.DB, e.Colleague(fixture.Admin())))
					acts := []func() raceAnswer{
						how.act(e, e.Client, e.SignedIn),
						how.act(e, fixture.Client(t, e.DB, e.Practice), admin),
					}
					if rival {
						acts = slices.Insert(acts, 1, e.lockPractice)
					}

					got := e.race(acts...)

					if rival {
						if got[1].status != http.StatusOK {
							t.Errorf("the rival act failed: %s", got[1].body)
						}
						got = slices.Delete(got, 1, 2)
					}
					slices.SortFunc(got, func(a, b raceAnswer) int { return a.status - b.status })
					if got[0].status != how.ok {
						t.Fatalf("answers = %d %s and %d %s, want a %d", got[0].status, got[0].body, got[1].status, got[1].body, how.ok)
					}
					if credits > 1 {
						if got[1].status != how.ok {
							t.Fatalf("second answer = %d %s, want %d", got[1].status, got[1].body, how.ok)
						}
						e.requireSpent(credits, 2)
						return
					}
					requireOutOfCredits(t, got[1])
					e.requireSpent(credits, 1)
					if n := lowCreditOutboxCount(t, e.DB, e.Practice.ID); n != 1 {
						t.Errorf("out-of-Credits notices = %d, want 1", n)
					}
				})
			}
		}
	}
}

// TestApprovals_LastCreditRefusalLeavesTheRequestPending proves the approval
// that found no Credit can be made again once there is one.
func TestApprovals_LastCreditRefusalLeavesTheRequestPending(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), fixture.InPractice(fixture.Credits(1)))
	requests := []string{
		e.pending(e.Staff),
		e.pendingFor(fixture.Client(t, e.DB, e.Practice), testKindBirth, e.Staff),
	}

	got := e.race(
		e.post(e.requestURL(requests[0], "/approve"), e.SignedIn),
		e.post(e.requestURL(requests[1], "/approve"), e.SignedIn),
	)

	refused := slices.IndexFunc(got, func(a raceAnswer) bool { return a.status == http.StatusPaymentRequired })
	if refused < 0 {
		t.Fatalf("answers = %+v, want one 402", got)
	}
	if row := readRequest(t, e.DB, requests[refused]); row.state != testStatePending || row.engagementID != nil {
		t.Fatalf("refused request = %+v, want it still pending", row)
	}
	var approvedFor sql.NullString
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT r.engagement_id::text FROM engagement_requests r JOIN credit_ledger l ON l.consumed_engagement_id = r.engagement_id
		  WHERE r.id = $1 AND r.state = 'approved'`, requests[1-refused]).Scan(&approvedFor); err != nil {
		t.Fatalf("the approved request has no Credit spent on it: %v", err)
	}
}
