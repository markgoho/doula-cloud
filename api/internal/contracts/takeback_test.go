package contracts_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *env) takeBack() string { return e.contractURL("/take-back") }

func TestPostTakeBackContractHandler_RefusesEverythingButASentContract(t *testing.T) {
	for _, status := range []string{statusDraft, statusSigned, statusVoided} {
		t.Run(status, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Owner()))
			e.seedContract(status)

			reqtest.ExpectStatus(t, http.MethodPost, e.takeBack(), http.StatusConflict, e.SignedIn)

			if got := e.pendingNotices(); got != "" {
				t.Fatalf("queued = %q, want nothing", got)
			}
		})
	}
}

func TestPostTakeBackContractHandler_RefusesAPlainDoula(t *testing.T) {
	e := newEnv(t)
	e.seedContract(statusSent)

	reqtest.ExpectStatus(t, http.MethodPost, e.takeBack(), http.StatusForbidden, e.SignedIn)
}

// #4718: a sent Contract taken back is a Draft that can be changed and sent
// again, the Client can't read or sign it meanwhile, and the Activity says
// who took it back.
func TestPostTakeBackContractHandler_TurnsItBackIntoADraft(t *testing.T) {
	e := newEnv(t, withPortalLogin(), signedInAs(fixture.Owner()))
	e.seedFilledDraft()
	reqtest.ExpectStatus(t, http.MethodPost, e.send(), http.StatusOK, e.SignedIn)
	shown := e.portalContract()
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/open"), http.StatusNoContent, e.AsClient)

	out := reqtest.Expect[contracts.ContractResponse](t, http.MethodPost, e.takeBack(), http.StatusOK, e.SignedIn)

	if out.Status != statusDraft || out.OpenedAt != nil {
		t.Fatalf("answer = %+v, want a Draft nobody has opened", out)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(""), http.StatusNotFound, e.AsClient)
	if got, want := e.pendingNotices(), "sent "+e.Staff.ID+",taken_back "+e.Staff.ID; got != want {
		t.Fatalf("queued = %q, want %q", got, want)
	}
	if by := testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE subject_id = $1 AND action = $2`,
		e.Engagement.ID, string(activity.ActionContractTakenBack)); by != e.Staff.ID {
		t.Fatalf("taken back by %q, want %q", by, e.Staff.ID)
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.send(), http.StatusOK, e.SignedIn)

	again := e.portalContract()
	if again.Version <= shown.Version {
		t.Fatalf("version = %d after %d, want it moved", again.Version, shown.Version)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/sign"), http.StatusConflict, e.AsClient, reqtest.JSON(contracts.SignContractRequest{
		FullLegalName: "Jordan Client", Attestation: true, ContractID: shown.ID, Version: shown.Version,
	}))
}

// A reminder of the copy that was taken back is not a reminder of the one
// sent after it.
func TestPostTakeBackContractHandler_LeavesNoReminderOnTheNextSend(t *testing.T) {
	e := remindable(t, signedInAs(fixture.Owner()))
	e.seedNotice(e.Engagement.ID, kindReminder, statusSent, remindedNov20.AddDate(0, 0, -1))
	if e.contract().Reminded == nil {
		t.Fatal("reminded = nil before, want the reminder")
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.takeBack(), http.StatusOK, e.SignedIn)
	e.Exec(`UPDATE contracts SET status = 'sent', sent_at = $1 WHERE engagement_id = $2`, remindedNov20, e.Engagement.ID)

	if got := e.contract().Reminded; got != nil {
		t.Fatalf("reminded = %+v, want none since this send", got)
	}
}
