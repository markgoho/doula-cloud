package claimsagreement_test

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/legal"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T) *env {
	t.Helper()
	return &env{fixture.NewScene(t, fixture.Routes(claimsagreement.Mount),
		fixture.InPractice(fixture.FlagOn(flag.MedicaidBilling)),
		fixture.SignedInAs(fixture.Owner(), fixture.StaffName("Maya Chen")))}
}

func (e *env) agreementURL() string { return e.PracticeURL("/billing-setup/agreement") }

func (e *env) withdrawURL() string {
	return e.PracticeURL("/billing-setup/signing-consent/withdraw")
}

var current = claimsagreement.AcceptRequest{
	BAAVersion:     claimsagreement.BAAVersion,
	ConsentVersion: claimsagreement.ConsentVersion,
}

func (e *env) accept(who reqtest.Option) claimsagreement.Status {
	e.T.Helper()
	return reqtest.Expect[claimsagreement.Status](e.T, http.MethodPost, e.agreementURL(), http.StatusOK, who, reqtest.JSON(current))
}

func (e *env) withdraw(who reqtest.Option) claimsagreement.Status {
	e.T.Helper()
	return reqtest.Expect[claimsagreement.Status](e.T, http.MethodPost, e.withdrawURL(), http.StatusOK, who)
}

func (e *env) rows(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND action = $2`,
		e.Practice.ID, action)
}

func (e *env) requireAgreement() error {
	e.T.Helper()
	tx := e.DB.BeginAdmin(e.T)
	if err := claimsagreement.RequireClaimsAgreement(e.T.Context(), tx, e.Practice.ID); err != nil {
		return fmt.Errorf("require claims agreement: %w", err)
	}
	return nil
}

func (e *env) requireConsent() error {
	e.T.Helper()
	tx := e.DB.BeginAdmin(e.T)
	if err := claimsagreement.RequireSigningConsent(e.T.Context(), tx, e.Practice.ID); err != nil {
		return fmt.Errorf("require signing consent: %w", err)
	}
	return nil
}

func TestBAAVersionIsAVersionOfTheTerms(t *testing.T) {
	for _, v := range legal.Terms.Versions {
		if v.Effective == claimsagreement.BAAVersion {
			return
		}
	}
	t.Fatalf("BAAVersion %q is not a version of the Terms of Service", claimsagreement.BAAVersion)
}

func TestGet_NothingAcceptedYet(t *testing.T) {
	e := newEnv(t)

	st := reqtest.Expect[claimsagreement.Status](t, http.MethodGet, e.agreementURL(), http.StatusOK, e.SignedIn)

	if st.Accepted || st.ConsentWithdrawn || st.AcceptedAt != "" {
		t.Fatalf("status = %+v, want nothing accepted", st)
	}
	if st.BAAVersion != claimsagreement.BAAVersion || st.ConsentVersion != claimsagreement.ConsentVersion || st.ConsentText == "" {
		t.Fatalf("status = %+v, want the versions and the consent text an acceptance would record", st)
	}
}

func TestAccept_RecordsBothVersionsTheOwnerAndTheTime(t *testing.T) {
	e := newEnv(t)

	st := e.accept(e.SignedIn)

	if !st.Accepted || st.ConsentWithdrawn || st.AcceptedBy != "Maya Chen" || st.AcceptedAt == "" {
		t.Fatalf("status = %+v, want accepted by the Owner with a time", st)
	}
	if got := e.rows("baa_accepted"); got != 1 {
		t.Fatalf("baa_accepted rows = %d, want 1", got)
	}
	diff := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT diff->>'baaVersion' || '|' || (diff->>'consentVersion') FROM activity WHERE practice_id = $1 AND action = 'baa_accepted'`,
		e.Practice.ID)
	if want := claimsagreement.BAAVersion + "|" + claimsagreement.ConsentVersion; diff != want {
		t.Fatalf("diff versions = %q, want %q", diff, want)
	}
	actor := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT actor_staff_id::text FROM activity WHERE practice_id = $1 AND action = 'baa_accepted'`, e.Practice.ID)
	if actor != e.Staff.ID {
		t.Fatalf("actor = %q, want the Owner %q", actor, e.Staff.ID)
	}
}

func TestAccept_AfterAWithdrawalMarksItGivenAgain(t *testing.T) {
	e := newEnv(t)
	e.accept(e.SignedIn)
	e.withdraw(e.SignedIn)

	e.accept(e.SignedIn)

	if n := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM clearinghouse_consent_withdrawals WHERE practice_id = $1 AND given_again_by = $2 AND given_again_at IS NOT NULL`,
		e.Practice.ID, e.Staff.ID); n != 1 {
		t.Fatalf("withdrawals given again by the Owner = %d, want 1", n)
	}
}

func TestAccept_PressedAgainRecordsNothingNew(t *testing.T) {
	e := newEnv(t)
	e.accept(e.SignedIn)

	st := e.accept(e.SignedIn)

	if !st.Accepted || e.rows("baa_accepted") != 1 {
		t.Fatalf("status = %+v, rows = %d, want one row", st, e.rows("baa_accepted"))
	}
}

func TestAccept_RefusesVersionsThePageDidNotShow(t *testing.T) {
	e := newEnv(t)

	stale := claimsagreement.AcceptRequest{BAAVersion: "2026-01-01", ConsentVersion: claimsagreement.ConsentVersion}
	reqtest.ExpectStatus(t, http.MethodPost, e.agreementURL(), http.StatusConflict, e.SignedIn, reqtest.JSON(stale))

	if e.rows("baa_accepted") != 0 {
		t.Fatal("a stale acceptance wrote a row")
	}
}

func TestAccept_RefusesAnUnreadableBody(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPost, e.agreementURL(), http.StatusBadRequest, e.SignedIn, reqtest.Body("application/json", []byte("{")))
}

// jscpd:ignore-start -- the Owner-only role table every Practice settings package tests the same way
func TestOnlyAnOwnerAccepts(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin(), fixture.StaffName("Ana Reyes"))
	doula := e.Colleague(fixture.Doula(), fixture.StaffName("Dee Park"))

	for _, c := range []struct {
		name string
		who  reqtest.Option
	}{{"an Admin", e.As(admin)}, {"a Doula", e.As(doula)}} {
		t.Run(c.name, func(t *testing.T) {
			reqtest.ExpectStatus(t, http.MethodPost, e.agreementURL(), http.StatusForbidden, c.who, reqtest.JSON(current))
			reqtest.ExpectStatus(t, http.MethodPost, e.withdrawURL(), http.StatusForbidden, c.who)
		})
	}
	if e.rows("baa_accepted") != 0 {
		t.Fatal("a refused acceptance wrote a row")
	}
}

// jscpd:ignore-end

func TestGet_AnAdminReadsAndADoulaMayNot(t *testing.T) {
	e := newEnv(t)
	e.accept(e.SignedIn)
	admin := e.Colleague(fixture.Admin(), fixture.StaffName("Ana Reyes"))
	doula := e.Colleague(fixture.Doula(), fixture.StaffName("Dee Park"))

	got := reqtest.Expect[claimsagreement.Status](t, http.MethodGet, e.agreementURL(), http.StatusOK, e.As(admin))
	if !got.Accepted {
		t.Fatalf("an Admin read %+v, want the accepted status", got)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.agreementURL(), http.StatusForbidden, e.As(doula))
}

func TestWithdraw_IsItsOwnEntryAndRefusesNewEnrollments(t *testing.T) {
	e := newEnv(t)
	e.accept(e.SignedIn)
	if err := e.requireConsent(); err != nil {
		t.Fatalf("consent refused before withdrawal: %v", err)
	}

	st := e.withdraw(e.SignedIn)

	if !st.Accepted || !st.ConsentWithdrawn || st.WithdrawnBy != "Maya Chen" || st.WithdrawnAt == "" {
		t.Fatalf("status = %+v, want withdrawn by the Owner with the agreement standing", st)
	}
	if e.rows("signing_consent_withdrawn") != 1 {
		t.Fatalf("withdrawn rows = %d, want 1", e.rows("signing_consent_withdrawn"))
	}
	if err := e.requireConsent(); !errors.Is(err, claimsagreement.ErrSigningConsentWithdrawn) {
		t.Fatalf("enrollment gate = %v, want the withdrawn refusal", err)
	}
	if err := e.requireAgreement(); err != nil {
		t.Fatalf("eligibility and claim gate = %v, want it open: only signing is withdrawn", err)
	}
}

func TestWithdraw_WhenNotGivenRecordsNothing(t *testing.T) {
	e := newEnv(t)

	e.withdraw(e.SignedIn)
	e.accept(e.SignedIn)
	e.withdraw(e.SignedIn)
	e.withdraw(e.SignedIn)

	if e.rows("signing_consent_withdrawn") != 1 {
		t.Fatalf("withdrawn rows = %d, want 1", e.rows("signing_consent_withdrawn"))
	}
}

func TestAcceptAfterWithdrawalGivesConsentAgain(t *testing.T) {
	e := newEnv(t)
	e.accept(e.SignedIn)
	e.withdraw(e.SignedIn)

	st := e.accept(e.SignedIn)

	if st.ConsentWithdrawn || e.rows("baa_accepted") != 2 {
		t.Fatalf("status = %+v, accepted rows = %d, want consent given again and both acts recorded", st, e.rows("baa_accepted"))
	}
	if err := e.requireConsent(); err != nil {
		t.Fatalf("enrollment gate = %v, want it open again", err)
	}
}

func TestRequireClaimsAgreement_RefusesUntilAccepted(t *testing.T) {
	e := newEnv(t)

	if err := e.requireAgreement(); !errors.Is(err, claimsagreement.ErrClaimsAgreementRequired) {
		t.Fatalf("gate = %v, want the agreement refusal", err)
	}
	if err := e.requireConsent(); !errors.Is(err, claimsagreement.ErrClaimsAgreementRequired) {
		t.Fatalf("enrollment gate = %v, want the agreement refusal", err)
	}

	e.accept(e.SignedIn)

	if err := e.requireAgreement(); err != nil {
		t.Fatalf("gate = %v, want it open", err)
	}
}

func TestRequireClaimsAgreement_AnOlderVersionDoesNotCount(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id)
	        VALUES ($1, 'practice', $1, 'baa_accepted', '{"baaVersion":"2026-01-01"}', 'staff', $2)`,
		e.Practice.ID, e.Staff.ID)

	if err := e.requireAgreement(); !errors.Is(err, claimsagreement.ErrClaimsAgreementRequired) {
		t.Fatalf("gate = %v, want the agreement refusal for an older version", err)
	}

	e.Exec(`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id)
	        VALUES ($1, 'practice', $1, 'baa_accepted', '{"baaVersion":"2028-01-01"}', 'staff', $2)`,
		e.Practice.ID, e.Staff.ID)

	if err := e.requireAgreement(); err != nil {
		t.Fatalf("gate = %v, want a later version to count", err)
	}
}

// A Practice is covered from the acceptance on, whichever version it was and
// whatever the Owner takes back later (#4696).
func TestCovered_FromAnyAcceptanceOn(t *testing.T) {
	e := newEnv(t)
	covered := func() bool {
		t.Helper()
		got, err := claimsagreement.Covered(t.Context(), e.DB.BeginAdmin(t), e.Practice.ID)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	if covered() {
		t.Fatal("covered before an Owner accepts")
	}
	testdb.SeedActivityWithDiff(t, e.DB, e.Practice.ID, "practice", e.Practice.ID, "baa_accepted", activity.StaffActor(e.Staff.ID), []byte(`{"baaVersion":"2026-01-01"}`))
	if err := e.requireAgreement(); !errors.Is(err, claimsagreement.ErrClaimsAgreementRequired) {
		t.Fatalf("the gate answers %v for an older version, want it shut", err)
	}
	if !covered() {
		t.Error("not covered after an older version was accepted, want covered: checks were sent under it")
	}
	e.accept(e.SignedIn)
	e.withdraw(e.SignedIn)
	if !covered() {
		t.Error("not covered after the signing consent was withdrawn, want covered")
	}
}

func TestConsentWithdrawn_ReportsTheNewestAct(t *testing.T) {
	e := newEnv(t)
	tx := e.DB.BeginAdmin(t)
	if got, err := claimsagreement.ConsentWithdrawn(t.Context(), tx, e.Practice.ID); err != nil || got {
		t.Fatalf("before any act = %v, %v, want false", got, err)
	}
	e.accept(e.SignedIn)
	e.withdraw(e.SignedIn)

	tx = e.DB.BeginAdmin(t)
	if got, err := claimsagreement.ConsentWithdrawn(t.Context(), tx, e.Practice.ID); err != nil || !got {
		t.Fatalf("after withdrawal = %v, %v, want true", got, err)
	}
}

func TestWriteRefusal_SendsAnOwnerToBillingSetupAndAnyoneElseToAnOwner(t *testing.T) {
	for _, c := range []struct {
		name    string
		err     error
		isOwner bool
		asksOne bool
	}{
		{"before acceptance, an Owner", claimsagreement.ErrClaimsAgreementRequired, true, false},
		{"before acceptance, anyone else", claimsagreement.ErrClaimsAgreementRequired, false, true},
		{"after withdrawal, an Owner", claimsagreement.ErrSigningConsentWithdrawn, true, false},
		{"after withdrawal, anyone else", claimsagreement.ErrSigningConsentWithdrawn, false, true},
	} {
		t.Run(c.name, func(t *testing.T) {
			rec := httptest.NewRecorder()

			if !claimsagreement.WriteRefusal(rec, c.err, c.isOwner) {
				t.Fatal("WriteRefusal did not take its own refusal")
			}

			body := apierrtest.Decode(t, rec.Result())
			if rec.Code != http.StatusConflict || body.Code != apierr.CodeClaimsAgreementRequired {
				t.Fatalf("got %d %q, want 409 %q", rec.Code, body.Code, apierr.CodeClaimsAgreementRequired)
			}
			if !strings.Contains(body.Message, "in Claims in Settings") {
				t.Fatalf("message %q does not name Claims in Settings", body.Message)
			}
			if got := strings.Contains(body.Message, "Ask an Owner"); got != c.asksOne {
				t.Fatalf("message %q: asks an Owner = %v, want %v", body.Message, got, c.asksOne)
			}
		})
	}
}

func TestWriteRefusal_LeavesOtherErrorsToTheCaller(t *testing.T) {
	rec := httptest.NewRecorder()

	if claimsagreement.WriteRefusal(rec, errors.New("boom"), true) || rec.Body.Len() != 0 {
		t.Fatal("WriteRefusal answered an error that is not its own")
	}
}
