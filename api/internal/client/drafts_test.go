package client_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	firstDraft  = "11111111-1111-4111-8111-111111111111"
	secondDraft = "22222222-2222-4222-8222-222222222222"
	draftsPath  = "/client-drafts"
)

func (e *env) draftURL(id string) string { return e.PracticeURL(draftsPath + "/" + id) }

func (e *env) saveDraft(id string, draft client.DraftRequest) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.draftURL(id), http.StatusNoContent, e.SignedIn, reqtest.JSON(draft))
}

func (e *env) drafts(who reqtest.Option) []client.Draft {
	e.T.Helper()
	return reqtest.Expect[client.DraftsResponse](e.T, http.MethodGet, e.PracticeURL(draftsPath), http.StatusOK, who).Items
}

func (e *env) draftRows() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM client_drafts`)
}

func TestDrafts_KeepWhatTheFormHoldsAndWhenItWasStarted(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	e.saveDraft(firstDraft, client.DraftRequest{GivenName: "Mil"})
	started := e.drafts(e.SignedIn)[0].StartedAt
	e.saveDraft(secondDraft, client.DraftRequest{Phone: "585"})
	e.saveDraft(firstDraft, client.DraftRequest{GivenName: preferredMillie, FamilyName: "Boyd", PreferredName: "Mim", Email: "millie@", Phone: "555"})

	items := e.drafts(e.SignedIn)

	if len(items) != 2 || items[0].ID != firstDraft || items[1].ID != secondDraft {
		t.Fatalf("drafts = %+v, want both, the one changed last first", items)
	}
	want := client.DraftRequest{GivenName: preferredMillie, FamilyName: "Boyd", PreferredName: "Mim", Email: "millie@", Phone: "555"}
	if got := items[0]; got.DraftRequest != want || !got.StartedAt.Equal(started) || got.ChangedAt.Before(started) {
		t.Fatalf("draft = %+v, want %+v started at %s", got, want, started.Format(time.RFC3339))
	}
}

func TestDrafts_AreTheirWritersAlone(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	owner := e.As(e.Colleague(fixture.Owner()))
	e.saveDraft(firstDraft, client.DraftRequest{GivenName: preferredMillie})

	if items := e.drafts(owner); len(items) != 0 {
		t.Fatalf("the Owner reads %+v, want another person's draft hidden", items)
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.draftURL(firstDraft), http.StatusNoContent, owner)
	reqtest.ExpectStatus(t, http.MethodPut, e.draftURL(firstDraft), http.StatusNoContent, owner, reqtest.JSON(client.DraftRequest{GivenName: "Other"}))

	if items := e.drafts(e.SignedIn); len(items) != 1 || items[0].GivenName != preferredMillie {
		t.Fatalf("the writer reads %+v, want the draft untouched", items)
	}
	testdb.RequireFailsClosed(t, e.DB, "client_drafts")
}

func TestDrafts_AreHiddenByThePolicyItself(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	other := e.Colleague(fixture.Owner())
	e.saveDraft(firstDraft, client.DraftRequest{GivenName: preferredMillie})

	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
	defer func() { _ = tx.Rollback() }()
	for staffID, want := range map[string]int{e.Staff.ID: 1, other.ID: 0} {
		if _, err := tx.ExecContext(t.Context(), `SELECT set_config('app.current_staff_id', $1, true)`, staffID); err != nil {
			t.Fatal(err)
		}
		var got int
		if err := tx.QueryRowContext(t.Context(), `SELECT count(*) FROM client_drafts`).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Fatalf("staff %s sees %d drafts, want %d", staffID, got, want)
		}
	}
}

func TestDrafts_GoWhenDiscardedSavedOrTheMembershipEnds(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.saveDraft(firstDraft, client.DraftRequest{GivenName: preferredMillie})
	reqtest.ExpectStatus(t, http.MethodDelete, e.draftURL(firstDraft), http.StatusNoContent, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodDelete, e.draftURL(firstDraft), http.StatusNoContent, e.SignedIn)
	if got := e.draftRows(); got != 0 {
		t.Fatalf("%d drafts after a discard, want none", got)
	}

	e.saveDraft(firstDraft, client.DraftRequest{GivenName: preferredMillie})
	e.saveDraft(secondDraft, client.DraftRequest{GivenName: "Anne"})
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients"), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(client.CreateRequest{GivenName: preferredMillie, DraftID: notAUUID}))
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients"), http.StatusCreated, e.SignedIn,
		reqtest.JSON(client.CreateRequest{GivenName: preferredMillie, DraftID: firstDraft}))
	if items := e.drafts(e.SignedIn); len(items) != 1 || items[0].ID != secondDraft {
		t.Fatalf("drafts after the save = %+v, want only the other one", items)
	}

	e.Colleague(fixture.Owner())
	e.EndMembership(e.Staff)
	if got := e.draftRows(); got != 0 {
		t.Fatalf("%d drafts after the Membership ended, want none", got)
	}
}

func TestDrafts_OfAConsultationRequestCopyNoneOfItsDetails(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	requestID := e.seedRequest()
	e.saveDraft(firstDraft, client.DraftRequest{GivenName: "Dana", Email: "other@example.com", Phone: "1", ConsultationRequestID: requestID})

	if got := e.drafts(e.SignedIn)[0]; got.Email != requestSenderEmail || got.Phone != requestSenderPhone || got.RequestName != requestSenderName || got.ConsultationRequestID != requestID {
		t.Fatalf("draft = %+v, want the request's own details", got)
	}
	if stored := testdb.Scalar[string](t, e.DB.Admin, `SELECT email || phone FROM client_drafts`); stored != "" {
		t.Fatalf("the draft stored %q, want nothing of the request's", stored)
	}

	e.Exec(`UPDATE consultation_requests SET state = 'dismissed', name = NULL, email = NULL, phone = NULL, message = NULL, dedupe_digest = NULL,
	               decided_at = now(), decided_by_staff_id = $2, dismissal_reason = 'could_not_reach', details_removed_at = now() WHERE id = $1`, requestID, e.Staff.ID)
	if got := e.draftRows(); got != 0 {
		t.Fatalf("%d drafts once the request is dismissed, want none", got)
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.draftURL(firstDraft), http.StatusConflict, e.SignedIn,
		reqtest.JSON(client.DraftRequest{GivenName: "Dana", ConsultationRequestID: requestID}))
}

func TestDrafts_RefuseAContractorAndAnUnreadableBody(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()))
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL(draftsPath), http.StatusForbidden, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.draftURL(firstDraft), http.StatusForbidden, e.SignedIn, reqtest.JSON(client.DraftRequest{}))

	doula := e.As(e.Colleague(fixture.Doula()))
	reqtest.ExpectStatus(t, http.MethodPut, e.draftURL(firstDraft), http.StatusBadRequest, doula, reqtest.RawJSON([]byte("{")))
	reqtest.ExpectStatus(t, http.MethodPut, e.draftURL(notAUUID), http.StatusBadRequest, doula, reqtest.JSON(client.DraftRequest{}))
	reqtest.ExpectStatus(t, http.MethodPut, e.draftURL(firstDraft), http.StatusForbidden, doula,
		reqtest.JSON(client.DraftRequest{ConsultationRequestID: e.seedRequest()}))
}
