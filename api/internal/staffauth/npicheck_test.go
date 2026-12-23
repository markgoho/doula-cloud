package staffauth_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/npiregistry"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	npiCheckRoute = "/api/staff/npi-check"
	otherNPI      = "1245319599"
)

var npiSavedAt = time.Date(2027, 2, 1, 15, 0, 0, 0, time.UTC)

func listedPerson(name string) npiregistry.Entry {
	return npiregistry.Entry{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: name}
}

func newNPIEnv(t *testing.T, entry npiregistry.Entry, err error) (*env, *npiregistry.Fake) {
	t.Helper()
	fake := &npiregistry.Fake{Entry: entry, Err: err}
	return newEnv(t, signedInAs(fixture.Doula(), fixture.StaffName("Maya Chen")), viaScene(fixture.At(npiSavedAt)), asking(fake)), fake
}

func npiBody(npi, goOn string) string {
	return `{"npi":"` + npi + `","certification":"","goOnWithNpiCheckId":"` + goOn + `"}`
}

func (e *env) refusedNPI(want int, body string) string {
	e.T.Helper()
	out := apierrtest.Expect(e.T, http.MethodPut, e.URL(npiRoute), want, e.SignedIn, reqtest.RawJSON([]byte(body)))
	if out.Details["npi"] != "" {
		return out.Details["npi"]
	}
	return out.Message
}

func (e *env) waitingNPICheck() staffauth.OwnNPICheck {
	e.T.Helper()
	return reqtest.Expect[staffauth.OwnNPICheck](e.T, http.MethodGet, e.URL(npiCheckRoute), http.StatusOK, e.SignedIn)
}

func (e *env) npiChecks(where string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM staff_npi_checks WHERE staff_id = $1 AND `+where, e.Staff.ID)
}

func TestOwnNPI_ListedUnderTheirNameIsKeptAndRecorded(t *testing.T) {
	e, fake := newNPIEnv(t, listedPerson("MAYA CHEN"), nil)

	got := e.saveCredentials(npiBody(validNPI, ""))

	if got.NPI != validNPI || got.NPIStatus != npiregistry.Active {
		t.Fatalf("response = %+v, want the NPI kept as listed", got)
	}
	if len(fake.Asked) != 1 || fake.Asked[0] != validNPI {
		t.Fatalf("asked %v, want the NPI once and nothing else", fake.Asked)
	}
	if n := e.npiChecks(`npi = '1234567893' AND staff_name = 'Maya Chen' AND status = 'active' AND registry_name = 'MAYA CHEN' AND checked_at = '2027-02-01T15:00:00Z' AND accepted_at IS NULL`); n != 1 {
		t.Fatalf("checks kept = %d, want 1", n)
	}
	if status := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff->>'npiStatus' FROM activity WHERE action = $1`, string(activity.ActionCredentialsChanged)); status != "active" {
		t.Fatalf("activity says %q, want active", status)
	}
	apierrtest.Expect(t, http.MethodGet, e.URL(npiCheckRoute), http.StatusNotFound, e.SignedIn)
}

func TestOwnNPI_NotListedOrDeactivatedIsNotKeptAndSaysWhich(t *testing.T) {
	for status, says := range map[npiregistry.Status]string{
		npiregistry.NotListed:   staffauth.MsgNPINotListed,
		npiregistry.Deactivated: staffauth.MsgNPIDeactivated,
	} {
		t.Run(string(status), func(t *testing.T) {
			e, _ := newNPIEnv(t, npiregistry.Entry{Status: status}, nil)

			if got := e.refusedNPI(http.StatusBadRequest, npiBody(validNPI, "")); got != says {
				t.Fatalf("refusal = %q, want %q", got, says)
			}

			if npi, _ := e.storedCredentials(); npi.Valid || e.credentialsEntries() != 0 {
				t.Fatalf("a refused NPI was kept: %v", npi)
			}
			if n := e.npiChecks(`status = '` + string(status) + `'`); n != 1 {
				t.Fatalf("checks kept = %d, want the refused one", n)
			}
			apierrtest.Expect(t, http.MethodGet, e.URL(npiCheckRoute), http.StatusNotFound, e.SignedIn)
			id := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM staff_npi_checks`)
			if got := e.refusedNPI(http.StatusBadRequest, npiBody(validNPI, id)); got != says {
				t.Fatalf("going on with a refused NPI says %q, want %q", got, says)
			}
		})
	}
}

func TestOwnNPI_AnEntryThatDiffersIsShownFirstAndGoingOnIsRecorded(t *testing.T) {
	for name, c := range map[string]struct {
		entry                    npiregistry.Entry
		nameDiffers, kindDiffers bool
	}{
		"another person":  {listedPerson("DANA PRUITT"), true, false},
		"an organization": {npiregistry.Entry{Status: npiregistry.Active, Kind: npiregistry.Organization, Name: "MAYA CHEN"}, false, true},
		"another's group": {npiregistry.Entry{Status: npiregistry.Active, Kind: npiregistry.Organization, Name: "ROOTED BIRTH LLC"}, true, true},
	} {
		t.Run(name, func(t *testing.T) {
			e, fake := newNPIEnv(t, c.entry, nil)

			if got := e.refusedNPI(http.StatusConflict, npiBody(validNPI, "")); got != staffauth.MsgNPIDiffers {
				t.Fatalf("refusal = %q", got)
			}
			if npi, _ := e.storedCredentials(); npi.Valid {
				t.Fatalf("kept %v before the person went on", npi)
			}
			e.refusedNPI(http.StatusConflict, npiBody(validNPI, ""))
			check := e.waitingNPICheck()
			want := staffauth.OwnNPICheck{
				ID: check.ID, NPI: validNPI, Name: "Maya Chen", Status: npiregistry.Active,
				NameDiffers: c.nameDiffers, KindDiffers: c.kindDiffers, RegistryName: c.entry.Name, RegistryKind: c.entry.Kind,
			}
			if check != want {
				t.Fatalf("check = %+v, want %+v", check, want)
			}

			got := e.saveCredentials(npiBody(validNPI, check.ID))

			if got.NPI != validNPI || len(fake.Asked) != 1 {
				t.Fatalf("kept %q after asking %d times, want the NPI on the first answer", got.NPI, len(fake.Asked))
			}
			if n := e.npiChecks(`accepted_at = '2027-02-01T15:00:00Z'`); n != 1 {
				t.Fatalf("accepted checks = %d, want 1", n)
			}
			apierrtest.Expect(t, http.MethodGet, e.URL(npiCheckRoute), http.StatusNotFound, e.SignedIn)
		})
	}
}

func TestOwnNPI_GoingOnHoldsOnlyForTheEntryThePersonRead(t *testing.T) {
	e, fake := newNPIEnv(t, listedPerson("DANA PRUITT"), nil)
	e.refusedNPI(http.StatusConflict, npiBody(validNPI, ""))
	read := e.waitingNPICheck().ID

	if got := e.refusedNPI(http.StatusConflict, npiBody(otherNPI, read)); got != staffauth.MsgNPIDiffers {
		t.Fatalf("another NPI was kept on the first one's check: %q", got)
	}

	e.saveCredentials(npiBody(validNPI, read))
	e.MoveClockTo(npiSavedAt.Add(time.Hour))
	e.saveCredentials(npiBody("", ""))
	e.MoveClockTo(npiSavedAt.Add(25 * time.Hour))
	e.SignedIn = e.As(e.Staff)
	e.saveCredentials(npiBody(validNPI, ""))
	if len(fake.Asked) != 3 {
		t.Fatalf("asked %d times, want a second look at the same entry a day later", len(fake.Asked))
	}

	e.saveCredentials(npiBody("", ""))
	fake.Entry.Name = "SOMEBODY ELSE"
	e.MoveClockTo(npiSavedAt.Add(50 * time.Hour))
	e.SignedIn = e.As(e.Staff)
	e.refusedNPI(http.StatusConflict, npiBody(validNPI, ""))
}

func TestOwnNPI_AnOutageKeepsTheNPIAndSaysItWasNotChecked(t *testing.T) {
	e, fake := newNPIEnv(t, npiregistry.Entry{}, errors.New("down"))

	got := e.saveCredentials(npiBody(validNPI, ""))

	if got.NPI != validNPI || got.NPIStatus != npiregistry.Unavailable {
		t.Fatalf("response = %+v, want the NPI kept and not checked", got)
	}
	if n := e.npiChecks(`status = 'unavailable'`); n != 1 {
		t.Fatalf("checks = %d, want one that says there was no answer", n)
	}
	if status := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff->>'npiStatus' FROM activity WHERE action = $1`, string(activity.ActionCredentialsChanged)); status != "unavailable" {
		t.Fatalf("activity says %q, want unavailable", status)
	}

	fake.Err, fake.Entry = nil, listedPerson("MAYA CHEN")
	e.MoveClockTo(npiSavedAt.Add(time.Minute))
	if got := e.saveCredentials(npiBody(validNPI, "")); got.NPIStatus != npiregistry.Active {
		t.Fatalf("saving again = %+v, want the registry asked again", got)
	}
}

func TestOwnNPI_TheNPIOnFileIsAskedAboutOnce(t *testing.T) {
	e, fake := newNPIEnv(t, listedPerson("MAYA CHEN"), nil)
	e.saveCredentials(npiBody(validNPI, ""))

	e.MoveClockTo(npiSavedAt.Add(48 * time.Hour))
	e.SignedIn = e.As(e.Staff)
	e.saveCredentials(`{"npi":"` + validNPI + `","certification":"CD(DONA)"}`)

	if len(fake.Asked) != 1 {
		t.Fatalf("asked %d times, want no second look when only the certification changed", len(fake.Asked))
	}
}

func TestOwnNPI_ClearingItAsksNothing(t *testing.T) {
	e, fake := newNPIEnv(t, listedPerson("MAYA CHEN"), nil)

	if got := e.saveCredentials(npiBody("", "")); got.NPIStatus != "" || len(fake.Asked) != 0 {
		t.Fatalf("response = %+v after asking %v, want nothing asked", got, fake.Asked)
	}
}

func TestDeleteLoginHandler_TakesTheNumberAndNamesOffEachNPICheck(t *testing.T) {
	fake := &npiregistry.Fake{Entry: listedPerson("DANA PRUITT")}
	e := newEnv(t, signedInAs(fixture.Doula()), asking(fake))
	e.accounts.Seed(e.Staff.UID, "tasha@example.com", true)
	e.Colleague(fixture.Owner())
	e.refusedNPI(http.StatusConflict, npiBody(validNPI, ""))

	e.erase()

	if n := e.npiChecks(`npi IS NULL AND staff_name IS NULL AND registry_name IS NULL AND status = 'active' AND name_differs`); n != 1 {
		t.Fatalf("redacted checks = %d, want 1 that keeps only the answer", n)
	}
	row := testdb.Scalar[string](t, e.DB.Admin, `SELECT to_jsonb(k)::text FROM staff_npi_checks k`)
	if strings.Contains(row, validNPI) || strings.Contains(row, "PRUITT") {
		t.Fatalf("the check still identifies the person: %s", row)
	}
}

func TestRLS_AnotherPersonsNPICheckIsNotReadable(t *testing.T) {
	e, _ := newNPIEnv(t, listedPerson("DANA PRUITT"), nil)
	e.refusedNPI(http.StatusConflict, npiBody(validNPI, ""))

	apierrtest.Expect(t, http.MethodGet, e.URL(npiCheckRoute), http.StatusNotFound, e.As(e.Colleague(fixture.Owner())))
}
