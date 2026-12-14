package staffauth_test

import (
	"database/sql"
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	validNPI          = "1234567893"
	npiRoute          = "/api/staff/credentials"
	certificationText = "CD(DONA), DONA International"
)

func (e *env) saveCredentials(body string) staffauth.CredentialsResponse {
	e.T.Helper()
	return reqtest.Expect[staffauth.CredentialsResponse](e.T, http.MethodPut, e.URL(npiRoute), http.StatusOK, e.SignedIn, reqtest.RawJSON([]byte(body)))
}

func (e *env) storedCredentials() (npi, certification sql.NullString) {
	e.T.Helper()
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT npi, certification FROM staff WHERE id = $1`, e.Staff.ID,
	).Scan(&npi, &certification); err != nil {
		e.T.Fatalf("read credentials: %v", err)
	}
	return npi, certification
}

func (e *env) credentialsEntries() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE action = $1 AND subject_id = $2`,
		string(activity.ActionCredentialsChanged), e.Staff.ID)
}

func TestUpdateCredentials_StoresBothAndTheSessionReadsThemBack(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))

	got := e.saveCredentials(`{"npi":" 1234567893 ","certification":"  ` + certificationText + ` "}`)
	if got.NPI != validNPI || got.Certification != certificationText {
		t.Fatalf("response = %+v, want both trimmed", got)
	}
	npi, cert := e.storedCredentials()
	if npi.String != validNPI || cert.String != certificationText {
		t.Fatalf("stored = %v, %v", npi, cert)
	}
	session := e.sessionAs(e.SignedIn)
	if session.NPI != validNPI || session.Certification != certificationText {
		t.Fatalf("session = %q, %q, want the stored pair", session.NPI, session.Certification)
	}
}

func TestUpdateCredentials_EmptyFieldsStoreNull(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	e.saveCredentials(`{"npi":"` + validNPI + `","certification":"x"}`)

	got := e.saveCredentials(`{"npi":"  ","certification":""}`)
	if got.NPI != "" || got.Certification != "" {
		t.Fatalf("response = %+v, want both empty", got)
	}
	npi, cert := e.storedCredentials()
	if npi.Valid || cert.Valid {
		t.Fatalf("stored = %v, %v, want NULL so a cleared field is not an empty string", npi, cert)
	}
}

func TestUpdateCredentials_ToleratesSpacesAndHyphensInTheNPI(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))

	got := e.saveCredentials(`{"npi":"1234 567-893","certification":""}`)
	if got.NPI != validNPI {
		t.Fatalf("npi = %q, want the ten digits alone", got.NPI)
	}
}

func TestUpdateCredentials_RefusesAnNPIThatFailsTheCheckDigitAndChangesNothing(t *testing.T) {
	cases := []struct {
		name, npi, message string
	}{
		{"wrong check digit", "1234567890", staffauth.MsgNPIFailsCheck},
		{"too short", "12345", staffauth.MsgNPIWrongShape},
		{"letters", "12345678AB", staffauth.MsgNPIWrongShape},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Doula()))
			out := apierrtest.Expect(t, http.MethodPut, e.URL(npiRoute), http.StatusBadRequest, e.SignedIn,
				reqtest.RawJSON([]byte(`{"npi":"`+c.npi+`","certification":"kept out"}`)))
			if out.Details["npi"] != c.message {
				t.Fatalf("details = %v, want npi: %q", out.Details, c.message)
			}
			npi, cert := e.storedCredentials()
			if npi.Valid || cert.Valid || e.credentialsEntries() != 0 {
				t.Fatalf("a refused save changed something: %v, %v", npi, cert)
			}
		})
	}
}

func TestUpdateCredentials_RefusesAnOverlongCertification(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))

	out := apierrtest.Expect(t, http.MethodPut, e.URL(npiRoute), http.StatusBadRequest, e.SignedIn,
		reqtest.RawJSON([]byte(`{"npi":"","certification":"`+strings.Repeat("a", staffauth.MaxCertificationLength+1)+`"}`)))
	if out.Details["certification"] != staffauth.MsgCertificationTooLong {
		t.Fatalf("details = %v", out.Details)
	}
}

func TestUpdateCredentials_RecordsOneEntryOnEachMembershipWithHerAsActor(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	second := e.contractAtSecondPractice("{doula}")

	e.saveCredentials(`{"npi":"` + validNPI + `","certification":""}`)

	practices := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT string_agg(practice_id::text, ',' ORDER BY practice_id::text) FROM activity
		  WHERE action = $1 AND subject_id = $2 AND subject_kind = 'membership' AND actor_staff_id = $2`,
		string(activity.ActionCredentialsChanged), e.Staff.ID)
	want := []string{e.Practice.ID, second.ID}
	slices.Sort(want)
	if practices != strings.Join(want, ",") {
		t.Fatalf("entries at %s, want one at each of %v with her as the actor", practices, want)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE action = $1 AND diff::text LIKE '%1234567893%'`,
		string(activity.ActionCredentialsChanged)); n != 0 {
		t.Fatalf("%d entries carry the number; the diff should only name the fields", n)
	}
}

func TestUpdateCredentials_SavingTheSameValuesRecordsNothing(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	e.saveCredentials(`{"npi":"` + validNPI + `","certification":"` + certificationText + `"}`)
	before := e.credentialsEntries()

	e.saveCredentials(`{"npi":"` + validNPI + `","certification":"` + certificationText + `"}`)

	if got := e.credentialsEntries(); got != before {
		t.Fatalf("entries = %d, want %d: nothing changed", got, before)
	}
}

func TestUpdateCredentials_ChangingOneFieldNamesOnlyThatField(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	e.saveCredentials(`{"npi":"` + validNPI + `","certification":"a"}`)

	e.saveCredentials(`{"npi":"` + validNPI + `","certification":"b"}`)

	fields := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT diff->>'fields' FROM activity WHERE action = $1 AND subject_id = $2 ORDER BY created_at DESC, id DESC LIMIT 1`,
		string(activity.ActionCredentialsChanged), e.Staff.ID)
	if fields != `["certification"]` {
		t.Fatalf("fields = %s", fields)
	}
}

func TestDeleteLoginHandler_ClearsNPIAndCertification(t *testing.T) {
	e := newDeleter(t, fixture.Doula())
	e.saveCredentials(`{"npi":"` + validNPI + `","certification":"` + certificationText + `"}`)

	e.erase()

	npi, cert := e.storedCredentials()
	if npi.Valid || cert.Valid {
		t.Fatalf("stored after login deletion = %v, %v, want both NULL", npi, cert)
	}
}
