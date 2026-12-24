package contracts_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

const wrongFee = "Wrong fee"

func TestDeletedLogin_AVoidRequestStaysAndCanBeDeclined(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	gone := e.Colleague(fixture.Doula())
	seedSignedContract(t, e.DB, e.Engagement.ID)
	requestID := e.seedVoidRequestBy(gone, wrongFee)
	e.DeleteLogin(gone)

	request := onlyRequestOfASignedContract(t, e.contract())
	if request.ID != requestID || request.RequestedBy != gone.ID || request.RequestedByName != activity.DepartedStaffName || request.Reason != wrongFee {
		t.Fatalf("void request = %+v, want it from %q", request, activity.DepartedStaffName)
	}

	waiting := e.voidRequestsAwaiting("")
	if len(waiting.Items) != 1 || waiting.Total != 1 || waiting.Items[0].RequestID != requestID || waiting.Items[0].RequestedByID != gone.ID || waiting.Items[0].RequestedByName != activity.DepartedStaffName {
		t.Fatalf("waiting = %+v, want the request from %q", waiting, activity.DepartedStaffName)
	}

	if declined := onlyRequestOfASignedContract(t, e.decline(requestID, "The fee is right")); declined.Status != contracts.VoidRequestDeclined {
		t.Fatalf("declined = %+v", declined)
	}
}

func TestDeletedLogin_AnEarlierContractStillSaysWhoAskedWhoVoidedAndWhy(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	asker, voider := e.Colleague(fixture.Doula()), e.Colleague(fixture.Admin())
	e.readyToDraft(mergeFieldProse)
	seedSignedContract(t, e.DB, e.Engagement.ID)
	e.seedVoidRequestBy(asker, wrongFee)
	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusOK, e.As(voider))
	reqtest.ExpectStatus(t, http.MethodPost, e.contractURL(""), http.StatusCreated, e.SignedIn)
	e.DeleteLogin(asker)
	e.DeleteLogin(voider)

	earlier := e.contract().Earlier

	if len(earlier) != 1 || earlier[0].Reason != wrongFee || earlier[0].RequestedBy != activity.DepartedStaffName || earlier[0].VoidedBy != activity.DepartedStaffName {
		t.Fatalf("earlier = %+v, want the reason and %q for both people", earlier, activity.DepartedStaffName)
	}
}

func TestDeletedLogin_TheContractsListKeepsItsRowsNamesAndDoulaFilter(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	gone := e.Colleague(fixture.Admin(), fixture.Doula())
	names := map[string]func(contracts.ContractListItem) string{
		"created_by": func(i contracts.ContractListItem) string { return i.MadeByName },
		"sent_by":    func(i contracts.ContractListItem) string { return i.SentByName },
		"voided_by":  func(i contracts.ContractListItem) string { return i.VoidedByName },
	}
	care, contractID := e.seedListed(statusVoided, listBase, fixture.Status(careCompleted))
	e.careEnded(care.ID, gone.ID, endedByCare)
	e.Exec(`UPDATE contracts SET created_by = $2, sent_by = $2, voided_by = $2 WHERE id = $1`, contractID, gone.ID)
	e.DeleteLogin(gone)

	for _, query := range []string{"?view=all", "?view=all&doula=" + gone.ID} {
		out := e.list(query)
		if !slices.Equal(ids(out), []string{contractID}) || out.Total != 1 {
			t.Fatalf("%s = %v (total %d), want %s", query, ids(out), out.Total, contractID)
		}
		if !slices.Equal(out.Items[0].DoulaNames, []string{activity.DepartedStaffName}) {
			t.Fatalf("%s: doulas = %v", query, out.Items[0].DoulaNames)
		}
		for column, name := range names {
			if got := name(out.Items[0]); got != activity.DepartedStaffName {
				t.Errorf("%s: %s reads %q, want %q", query, column, got, activity.DepartedStaffName)
			}
		}
	}
}

func TestDeletedLogin_AReminderStillSaysWhoSentIt(t *testing.T) {
	e := remindable(t, signedInAs(fixture.Owner()))
	gone := e.Colleague(fixture.Admin())
	e.seedNotice(e.Engagement.ID, kindReminder, statusSent, remindedNov20)
	e.Exec(`UPDATE contract_notice_outbox SET triggered_by_staff_id = $1`, gone.ID)
	e.DeleteLogin(gone)
	e.SignedIn = e.As(e.Staff)

	if got := e.contract().Reminded; got == nil || got.By != activity.DepartedStaffName {
		t.Fatalf("reminded = %+v, want it by %q", got, activity.DepartedStaffName)
	}
}

func TestDeletedLogin_AddedHoursStillSayWhoAddedAndWhoWithdrewThem(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	gone := e.Colleague(fixture.Admin())
	e.as = e.As(gone)
	added := contractIn(t, e.adds(e.as, 600, 120)(), http.StatusCreated).AddedHours[0]
	requireWon(t, e.withdraws(added.ID)(), http.StatusOK)
	e.DeleteLogin(gone)

	got := e.contract().AddedHours

	if len(got) != 1 || got[0].Added.By != activity.DepartedStaffName || got[0].Withdrawn == nil || got[0].Withdrawn.By != activity.DepartedStaffName {
		t.Fatalf("added hours = %+v, want them added and withdrawn by %q", got, activity.DepartedStaffName)
	}
}
