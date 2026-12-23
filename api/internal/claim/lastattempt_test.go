package claim_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const drainSecret = "drain-secret"

// interruptedClient runs submit in place of the send.
type interruptedClient struct {
	clearinghouse.Client
	submit func() (clearinghouse.SubmissionReceipt, error)
}

func (c interruptedClient) SubmitClaim(context.Context, clearinghouse.ClaimSubmission) (clearinghouse.SubmissionReceipt, error) {
	return c.submit()
}

// drainThroughDoor drains as Cloud Scheduler does, so each row commits in the
// outbox's own transactions, and returns the drain's status.
func (e *env) drainThroughDoor(client clearinghouse.Client) int {
	e.T.Helper()
	srv := httptest.NewServer(outbox.DrainHandler(e.DB.App, internalauth.FromSecret(drainSecret), []outbox.Registration{{
		Path: "/claims", Door: outbox.NotificationDoor,
		Worker: claim.Worker{Client: client, Now: func() time.Time { return e.now }},
	}}))
	defer srv.Close()
	resp := reqtest.Post(e.T, srv.URL, reqtest.Header("X-Internal-Secret", drainSecret))
	_ = resp.Body.Close()
	return resp.StatusCode
}

func (e *env) loseConnection() {
	e.T.Helper()
	if n := testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = current_database() AND state = 'idle in transaction'`); n != 1 {
		e.T.Errorf("ended %d connections, want the drain's one", n)
	}
}

// onLastAttempt is a Claim sent and tried without success every time but one.
func (e *env) onLastAttempt() claim.View {
	e.T.Helper()
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.Exec(`UPDATE claim_submissions SET attempt_count = $1`, outbox.MaxAttempts-1)
	return v
}

func TestWorker_EveryWayALastAttemptFailsIsRecordedOnTheClaim(t *testing.T) {
	cases := map[string]func(e *env) (clearinghouse.SubmissionReceipt, error){
		"the clearinghouse is down": func(*env) (clearinghouse.SubmissionReceipt, error) {
			return clearinghouse.SubmissionReceipt{}, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: msgDown}
		},
		"a SQL failure": func(*env) (clearinghouse.SubmissionReceipt, error) {
			return clearinghouse.SubmissionReceipt{Accepted: true, ClaimID: "a NUL Postgres refuses: \x00"}, nil
		},
		"a panic": func(*env) (clearinghouse.SubmissionReceipt, error) { panic("no such answer") },
		"a lost connection": func(e *env) (clearinghouse.SubmissionReceipt, error) {
			e.loseConnection()
			return clearinghouse.SubmissionReceipt{Accepted: true}, nil
		},
	}
	for name, submit := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v := e.onLastAttempt()

			status := e.drainThroughDoor(interruptedClient{Client: e.fake, submit: func() (clearinghouse.SubmissionReceipt, error) { return submit(e) }})

			if status != http.StatusOK {
				t.Errorf("drain = %d, want 200", status)
			}
			if s := e.read(v.ClaimID).Submission; s.Status != claim.SubmissionFailed || !s.CanSendAgain {
				t.Errorf("submission = %+v, want failed", s)
			}
			if n := e.activityCount("claim_send_failed"); n != 1 {
				t.Errorf("claim_send_failed entries = %d, want 1", n)
			}
		})
	}
}

func TestWorker_AnEntryThatCannotBeWrittenStillLeavesTheClaimFailed(t *testing.T) {
	e := newEnv(t)
	v := e.onLastAttempt()
	e.Exec(`ALTER TABLE activity ADD CONSTRAINT refuse_the_entry CHECK (action <> 'claim_send_failed') NOT VALID`)

	status := e.drainThroughDoor(interruptedClient{Client: e.fake, submit: func() (clearinghouse.SubmissionReceipt, error) {
		e.loseConnection()
		return clearinghouse.SubmissionReceipt{}, errors.New("connection reset")
	}})

	if s := e.read(v.ClaimID).Submission; status != http.StatusOK || s.Status != claim.SubmissionFailed {
		t.Errorf("drain = %d, submission = %+v, want 200 and failed", status, s)
	}
}
