package payments_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// voidedInvoice is a by-hand Invoice on the Scene's Engagement that a
// colleague who is an Admin voided, beside one still open.
func voidedInvoice(t *testing.T) (e *env, by fixture.StaffRecord, voided, open string) {
	t.Helper()
	e = newEnv(t, viaScene(fixture.WithClient(fixture.WithPortalLogin())))
	contractID := seedSignedContract(t, e.DB, e.Engagement.ID)
	voided = seedByHandInvoice(t, e.DB, e.Practice.ID, contractID)
	open = seedByHandInvoice(t, e.DB, e.Practice.ID, contractID)
	by = e.Colleague(fixture.Admin())
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(invoiceActionPath(voided, "void")), http.StatusOK, e.As(by))
	return e, by, voided, open
}

// stamps is who voided each Invoice, on each of the two Staff reads.
func (e *env) stamps() map[string]map[string]*activitypage.Stamp {
	e.T.Helper()
	section, book := map[string]*activitypage.Stamp{}, map[string]*activitypage.Stamp{}
	for _, it := range e.listInvoices(e.Engagement.ID).Items {
		section[it.ID] = it.Voided
	}
	for _, it := range e.practiceInvoices().Items {
		book[it.ID] = it.Voided
	}
	return map[string]map[string]*activitypage.Stamp{"the Engagement's Invoices": section, "the Practice's book": book}
}

// #4462: a void Invoice says who voided it and when on both Staff reads.
func TestVoidedInvoice_SaysWhoAndWhen(t *testing.T) {
	e, by, voided, open := voidedInvoice(t)

	for view, got := range e.stamps() {
		if len(got) != 2 {
			t.Fatalf("%s: %d Invoices, want 2", view, len(got))
		}
		if s := got[voided]; s == nil || s.By != by.Name || time.Since(s.At).Abs() > time.Hour {
			t.Errorf("%s: voided = %+v, want now, by %q", view, s, by.Name)
		}
		if got[open] != nil {
			t.Errorf("%s: an open Invoice reads voided = %+v", view, got[open])
		}
	}
}

func TestVoidedInvoice_NamesAFormerColleagueWhoseLoginIsGone(t *testing.T) {
	e, by, voided, _ := voidedInvoice(t)
	e.DeleteLogin(by)

	for view, got := range e.stamps() {
		if s := got[voided]; s == nil || s.By != activity.DepartedStaffName {
			t.Errorf("%s: voided = %+v, want it by %q", view, s, activity.DepartedStaffName)
		}
	}
}

// The Activity a contractor reads leaves an Invoice's void out, and a Client
// never learns which Staff member voided it.
func TestVoidedInvoice_NamesNobodyToAContractorOrTheClient(t *testing.T) {
	e, by, voided, _ := voidedInvoice(t)
	contractor := e.Colleague(fixture.Doula(), fixture.Contractor())
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, contractor.ID)

	for reader, body := range map[string][]byte{
		"a contractor":           reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL(invoicesPath(e.Engagement.ID)), http.StatusOK, e.As(contractor)),
		"the Client's list":      reqtest.ExpectBody(t, http.MethodGet, e.URL(clientInvoicesPath(e.Engagement.ID, "")), http.StatusOK, e.AsClient),
		"the Client's one of it": reqtest.ExpectBody(t, http.MethodGet, e.URL(clientInvoicesPath(e.Engagement.ID, "/"+voided)), http.StatusOK, e.AsClient),
	} {
		if !strings.Contains(string(body), `"status":"void"`) {
			t.Errorf("%s: no void Invoice in %s", reader, body)
		}
		for _, leak := range []string{by.Name, by.ID, `"voided"`} {
			if strings.Contains(string(body), leak) {
				t.Errorf("%s carries %q: %s", reader, leak, body)
			}
		}
	}
}
