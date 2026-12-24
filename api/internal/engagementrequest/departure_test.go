package engagementrequest_test

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/engagementrequest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

func (e *env) deletingLogin(who fixture.StaffRecord) func() raceAnswer {
	srv, session := fixture.ServeStaff(e.T, e.DB, who.UID, func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		staffauth.Mount(g, ir, app, authntest.Verifier{}, authntest.NewFakeAccountManager(), tasknudge.NoOpEnqueuer{},
			func(context.Context, *sql.Tx, string) (bool, error) { return false, nil }, objectstore.NewMemoryStore(), offer.WithdrawForDeparture, nil)
	})
	return func() raceAnswer {
		resp := reqtest.Do(e.T, http.MethodDelete, srv.URL+"/api/staff/account", reqtest.Session(session), reqtest.Header("X-Confirmed", "true"))
		defer func() { _ = resp.Body.Close() }()
		return raceAnswer{resp.StatusCode, reqtest.ReadBody(e.T, resp)}
	}
}

// TestApproval_OverlapsALoginDeletion is #4413: somebody who starts work, or
// is the Doula on it, deletes their login at the same moment. Whichever comes
// second is settled on what the first left, and neither fails.
func TestApproval_OverlapsALoginDeletion(t *testing.T) {
	approving := func(e *env, doula string) func() raceAnswer {
		requestID := e.pending(e.Staff)
		if doula != "" {
			if _, err := e.DB.Admin.ExecContext(e.T.Context(), `UPDATE engagement_requests SET doula_staff_id = $2 WHERE id = $1`, requestID, doula); err != nil {
				e.T.Fatalf("name the Doula: %v", err)
			}
		}
		return e.post(e.requestURL(requestID, "/approve"), e.SignedIn)
	}
	starting := func(e *env, doula string) func() raceAnswer {
		var named *string
		if doula != "" {
			named = &doula
		}
		return e.post(e.askURL(e.Client.ID), e.SignedIn, reqtest.JSON(engagementrequest.RequestBody{Kind: testKindBirth, DueDate: testDueDate, DoulaStaffID: named}))
	}
	for name, c := range map[string]struct {
		start       func(e *env, doula string) func() raceAnswer
		namesADoula bool
		started     int
		refused     int
		message     string
		pending     int
	}{
		"approving one's own Request":      {approving, false, http.StatusOK, http.StatusForbidden, "You need to be an owner or admin of this Practice to do that.", 1},
		"starting work directly":           {starting, false, http.StatusCreated, http.StatusForbidden, "You need to be an owner or admin of this Practice to do that.", 0},
		"approving with the Doula named":   {approving, true, http.StatusOK, http.StatusConflict, "", 1},
		"starting work with a Doula named": {starting, true, http.StatusCreated, http.StatusConflict, "", 0},
	} {
		setUp := func(t *testing.T) (e *env, start, leave func() raceAnswer) {
			e = newEnv(t, signedInAs(fixture.Owner()), funded)
			e.Colleague(fixture.Owner())
			leaver, doula := e.Staff, ""
			if c.namesADoula {
				leaver = e.Colleague(fixture.Doula())
				doula = leaver.ID
			}
			return e, c.start(e, doula), e.deletingLogin(leaver)
		}
		t.Run(name+", first", func(t *testing.T) {
			e, start, leave := setUp(t)
			got := e.race(start, leave)
			if got[0].status != c.started || got[1].status != http.StatusNoContent {
				t.Fatalf("answers = %d %s and %d %s, want %d and 204", got[0].status, got[0].body, got[1].status, got[1].body, c.started)
			}
			e.requireSpent(3, 1)
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM engagement_attachments WHERE state = 'granted'`); n != 0 {
				t.Fatalf("Doulas still on it = %d after the login went, want 0", n)
			}
		})
		t.Run(name+", second", func(t *testing.T) {
			e, start, leave := setUp(t)
			got := e.race(leave, start)
			if got[0].status != http.StatusNoContent || got[1].status != c.refused {
				t.Fatalf("answers = %d %s and %d %s, want 204 and %d", got[0].status, got[0].body, got[1].status, got[1].body, c.refused)
			}
			var refusal apierr.APIError
			if err := json.Unmarshal(got[1].body, &refusal); err != nil || (c.message != "" && refusal.Message != c.message) {
				t.Fatalf("refusal = %+v, %v, want %q", refusal, err, c.message)
			}
			e.requireSpent(3, 0)
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM engagement_requests WHERE state = 'pending'`); n != c.pending {
				t.Fatalf("pending Requests = %d, want %d", n, c.pending)
			}
		})
	}
}
