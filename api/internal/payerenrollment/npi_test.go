package payerenrollment_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/npiregistry"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/reqtest"
)

func (e *env) registryAnswers(entry npiregistry.Entry, err error) *npiregistry.Fake {
	fake := &npiregistry.Fake{Entry: entry, Err: err}
	e.npis = fake
	return fake
}

func listed(kind npiregistry.Kind, name string) npiregistry.Entry {
	return npiregistry.Entry{Status: npiregistry.Active, Kind: kind, Name: name}
}

func (e *env) held() payerenrollment.NPICheck {
	e.T.Helper()
	check := e.read().NPICheck
	if check == nil {
		e.T.Fatal("the section names no NPI check")
	}
	return *check
}

func (e *env) acceptance(id string) string {
	return e.url("npi-checks/" + id + "/acceptance")
}

func (e *env) goOn(id string) payerenrollment.Overview {
	e.T.Helper()
	return reqtest.Expect[payerenrollment.Overview](e.T, http.MethodPost, e.acceptance(id), http.StatusOK, e.SignedIn)
}

func (e *env) giveOwnNPI(npi string) {
	e.T.Helper()
	if _, err := e.DB.Admin.ExecContext(e.T.Context(), `UPDATE staff SET npi = $2 WHERE id = $1`, e.Staff.ID, npi); err != nil {
		e.T.Fatal(err)
	}
}

func (e *env) aDayPasses() {
	e.T.Helper()
	if _, err := e.DB.Admin.ExecContext(e.T.Context(), `UPDATE npi_registry_checks SET checked_at = checked_at - interval '24 hours'`); err != nil {
		e.T.Fatal(err)
	}
}

func TestNPI_ListedUnderThePracticesNameStartsAndIsAskedOnceADay(t *testing.T) {
	e := newEnv(t)
	e.ready()
	fake := e.registryAnswers(listed(npiregistry.Organization, "MAYA CHEN DOULA CARE, L.L.C."), nil)

	e.start()
	e.startWith("mmc-ny-fidelis")

	if len(fake.Asked) != 1 || fake.Asked[0] != "1234567893" {
		t.Fatalf("asked %v, want the NPI once", fake.Asked)
	}
	if e.read().NPICheck != nil {
		t.Fatal("a check that passed is shown as holding the enrollment")
	}
	if got := e.count(`SELECT count(*) FROM npi_registry_checks WHERE practice_id = $1 AND checked_by = $2 AND status = 'active' AND registry_name = 'MAYA CHEN DOULA CARE, L.L.C.'`,
		e.Practice.ID, e.Staff.ID); got != 1 {
		t.Fatalf("checks kept = %d, want 1 naming who asked and the answer", got)
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'npi_checked' AND actor_staff_id = $1 AND diff->>'status' = 'active' AND diff::text NOT LIKE '%1234567893%'`, e.Staff.ID); got != 1 {
		t.Fatalf("activity rows = %d, want 1", got)
	}
	e.aDayPasses()
	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments"), http.StatusOK, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: payer}))
	if len(fake.Asked) != 1 {
		t.Fatal("the registry was asked with nothing left to enroll")
	}
}

func TestNPI_NotListedOrDeactivatedCannotStartAndSaysWhich(t *testing.T) {
	for status, says := range map[npiregistry.Status]string{
		npiregistry.NotListed:   "does not list this NPI",
		npiregistry.Deactivated: "as deactivated",
	} {
		t.Run(string(status), func(t *testing.T) {
			e := newEnv(t)
			e.ready()
			e.registryAnswers(npiregistry.Entry{Status: status}, nil)

			e.refused(says)

			check := e.held()
			if string(check.Status) != string(status) || check.CanGoOn || check.NPI != "1234567893" {
				t.Fatalf("check = %+v, want %s with no way on", check, status)
			}
			body := reqtest.ExpectBody(t, http.MethodPost, e.acceptance(check.ID), http.StatusConflict, e.SignedIn)
			if !strings.Contains(string(body), says) {
				t.Fatalf("refusal = %s, want it to say %q", body, says)
			}
			e.refused(says)
		})
	}
}

func TestNPI_AnotherNameIsShownFirstAndGoingOnIsRecorded(t *testing.T) {
	e := newEnv(t)
	e.ready()
	fake := e.registryAnswers(listed(npiregistry.Organization, "ST. MARY HOSPITAL"), nil)

	e.refused("differs from your Practice's")

	check := e.held()
	if !check.NameDiffers || check.KindDiffers || !check.CanGoOn || check.RegistryName != "ST. MARY HOSPITAL" ||
		check.BillingName != "Maya Chen Doula Care LLC" || check.CheckedAt != now.Format(time.RFC3339) {
		t.Fatalf("check = %+v, want both names and a way on", check)
	}
	if e.goOn(check.ID).NPICheck != nil {
		t.Fatal("an accepted check still holds the enrollment")
	}
	e.goOn(check.ID)
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'npi_check_accepted' AND actor_staff_id = $1 AND diff->>'nameDiffers' = 'true'`, e.Staff.ID); got != 1 {
		t.Fatalf("acceptances recorded = %d, want 1", got)
	}
	if got := e.count(`SELECT count(*) FROM npi_registry_checks WHERE accepted_by = $1 AND accepted_at = $2`, e.Staff.ID, now); got != 1 {
		t.Fatalf("accepted checks = %d, want 1", got)
	}
	if len(e.payerRows(e.start())) != 4 || len(fake.Asked) != 1 {
		t.Fatalf("asked %d times, want the enrollments started on the first answer", len(fake.Asked))
	}

	e.aDayPasses()
	e.startWith("mmc-ny-fidelis")
	if len(fake.Asked) != 2 {
		t.Fatalf("asked %d times, want a second look a day later", len(fake.Asked))
	}

	e.aDayPasses()
	fake.Entry.Name = "ANOTHER HOSPITAL"
	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments"), http.StatusConflict, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: "mmc-ny-healthfirst"}))
}

func TestNPI_AnOutageIsNotTheEndOfIt(t *testing.T) {
	e := newEnv(t)
	e.ready()
	fake := e.registryAnswers(npiregistry.Entry{}, errors.New("down"))

	e.refused("could not reach the NPI Registry")
	check := e.held()
	if check.Status != payerenrollment.NPIUnavailable || !check.CanGoOn {
		t.Fatalf("check = %+v, want no answer and a way on", check)
	}
	e.goOn(check.ID)
	if len(e.payerRows(e.start())) != 4 {
		t.Fatal("the enrollments did not start")
	}

	e.aDayPasses()
	fake.Err = nil
	fake.Entry = listed(npiregistry.Organization, "MAYA CHEN DOULA CARE")
	e.startWith("mmc-ny-fidelis")
	if len(fake.Asked) != 2 {
		t.Fatalf("asked %d times, want the registry asked again", len(fake.Asked))
	}
}

func TestNPI_TheKindIsComparedWithWhoTheNPIBelongsTo(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.giveOwnNPI("1234567893")
	e.registryAnswers(listed(npiregistry.Organization, "MAYA CHEN DOULA CARE"), nil)

	e.refused("differs")

	check := e.held()
	if !check.KindDiffers || check.NameDiffers || check.RegistryKind != npiregistry.Organization || check.DoulaName != "Maya Chen" || !check.CanGoOn {
		t.Fatalf("check = %+v, want a doula's own NPI listed for an organization", check)
	}

	e.giveOwnNPI("1003000126")
	if e.read().NPICheck != nil {
		t.Fatal("the check still holds after the doula's own NPI was corrected")
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.acceptance(check.ID), http.StatusConflict, e.SignedIn)

	e.MoveClockTo(now.Add(time.Minute))
	e.registryAnswers(listed(npiregistry.Individual, "MAYA CHEN"), nil)
	e.refused("differs")
	if check := e.held(); !check.KindDiffers || check.NameDiffers || check.DoulaName != "" {
		t.Fatalf("check = %+v, want a group's NPI listed for a person", check)
	}
}

func TestNPI_ADoulaWhoBillsUnderABusinessNameIsKnownByTheirOwn(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.giveOwnNPI("1234567893")
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE practices SET billing_name = 'Rooted Birth LLC' WHERE id = $1`, e.Practice.ID); err != nil {
		t.Fatal(err)
	}
	e.registryAnswers(listed(npiregistry.Individual, "MAYA CHEN"), nil)

	if len(e.payerRows(e.start())) != 4 {
		t.Fatal("the enrollments did not start")
	}
}

func TestNPI_ACheckOfAnotherPracticeIsNotFound(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPost, e.acceptance("00000000-0000-0000-0000-000000000001"), http.StatusNotFound, e.SignedIn)
}

func TestNPI_TestEnrollmentsAskNoRegistry(t *testing.T) {
	e := newEnvAsking(t, clearinghouse.NewFake(), func(*env) npiregistry.Registry { return nil })
	e.ready()

	e.start()

	if got := e.count(`SELECT count(*) FROM npi_registry_checks`); got != 0 {
		t.Fatalf("checks = %d, want none", got)
	}
	if got := len(e.fake.Calls(clearinghouse.MethodSubmitEnrollment)); got != 4 {
		t.Fatalf("sent = %d, want 4", got)
	}
}
