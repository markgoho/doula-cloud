package superbill_test

import (
	"database/sql"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

const firstReference = "SB-0001"

func portalMount(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
	superbill.MountPortal(g, ir, app)
}

func newPortalEnv(t *testing.T) *env {
	t.Helper()
	return newEnv(t, fixture.WithClient(fixture.ClientName("Nadia Haddad"), fixture.WithPortalLogin()), fixture.AlsoMounting(portalMount))
}

func (e *env) portalURL(engagementID, path string) string {
	return e.URL("/api/portal/engagements/" + engagementID + "/superbills" + path)
}

func TestPortal_ListsIssuedSuperbillsOnlyAndNeverADraftOrAVoidOne(t *testing.T) {
	e := newPortalEnv(t)
	got := reqtest.Expect[superbill.PortalList](t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, e.AsClient)
	if len(got.Items) != 0 {
		t.Fatalf("items = %v, want none before any Superbill", got.Items)
	}

	draft := e.paidDraft()
	got = reqtest.Expect[superbill.PortalList](t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, e.AsClient)
	if len(got.Items) != 0 {
		t.Fatalf("items = %v, want a draft kept from the Client", got.Items)
	}

	e.issue(draft.SuperbillID)
	got = reqtest.Expect[superbill.PortalList](t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, e.AsClient)
	if len(got.Items) != 1 || got.Items[0].SuperbillID != draft.SuperbillID || got.Items[0].Reference != firstReference ||
		got.Items[0].TotalCents != 5000 || got.Items[0].LineCount != 1 || got.Items[0].IssuedAt.IsZero() {
		t.Fatalf("items = %+v, want the one issued Superbill with its reference, total and line count", got.Items)
	}

	e.Exec(`UPDATE superbills SET status = 'voided', voided_at = now(), void_reason = 'wrong dates' WHERE id = $1`, draft.SuperbillID)
	got = reqtest.Expect[superbill.PortalList](t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, e.AsClient)
	if len(got.Items) != 0 {
		t.Fatalf("items = %v, want a voided Superbill kept from the Client", got.Items)
	}
}

func TestPortal_ServesTheSameTextStaffGetAndRecordsTheClientAsActor(t *testing.T) {
	e := newPortalEnv(t)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)

	staff := reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(draft.SuperbillID), e.SignedIn)
	portal := reqtest.ExpectPDF(t, http.MethodGet, e.portalURL(e.Engagement.ID, "/"+draft.SuperbillID+"/pdf"), e.AsClient)

	if !strings.Contains(portal.Disposition, "superbill-SB-0001.pdf") || pdftext.Text(portal.Body) != pdftext.Text(staff.Body) {
		t.Fatalf("portal disposition %q and text differ from Staff's:\n%q\n%q", portal.Disposition, pdftext.Text(portal.Body), pdftext.Text(staff.Body))
	}
	var actorKind, actorClient, diff string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT actor_kind::text, actor_client_id::text, diff::text FROM activity
		  WHERE action = 'superbill_downloaded' AND actor_kind = 'client'`,
	).Scan(&actorKind, &actorClient, &diff); err != nil {
		t.Fatal(err)
	}
	if actorClient != e.Engagement.Client.ID || !strings.Contains(diff, firstReference) {
		t.Fatalf("actor %s/%s diff %s, want the Client and the reference", actorKind, actorClient, diff)
	}
}

func TestPortal_RefusesADraftAnotherEngagementAnotherClientAndAnErasedClient(t *testing.T) {
	e := newPortalEnv(t)
	draft := e.paidDraft()
	pdf := e.portalURL(e.Engagement.ID, "/"+draft.SuperbillID+"/pdf")
	reqtest.ExpectStatus(t, http.MethodGet, pdf, http.StatusNotFound, e.AsClient)

	e.issue(draft.SuperbillID)
	other := e.AnotherEngagement()
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(other.ID, "/"+draft.SuperbillID+"/pdf"), http.StatusForbidden, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(other.ID, ""), http.StatusForbidden, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, "/not-a-uuid/pdf"), http.StatusBadRequest, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, pdf, http.StatusOK, e.AsClient)
	if n := e.activityCount("superbill_downloaded"); n != 1 {
		t.Fatalf("downloaded entries = %d, want just the one successful download", n)
	}

	e.Exec(`UPDATE superbills SET client_given_name = NULL, client_family_name = NULL, client_date_of_birth = NULL WHERE id = $1`, draft.SuperbillID)
	reqtest.ExpectStatus(t, http.MethodGet, pdf, http.StatusGone, e.AsClient)
}

func TestPortal_AnotherSignedInClientCannotListOrDownloadThisSuperbill(t *testing.T) {
	e := newPortalEnv(t)
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	stranger := e.AnotherEngagement(fixture.NewClient(fixture.ClientName("Camille Boyd"), fixture.WithPortalLogin()))
	asStranger := e.As(stranger.Client)

	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusForbidden, asStranger)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, "/"+draft.SuperbillID+"/pdf"), http.StatusForbidden, asStranger)
	reqtest.Expect[superbill.PortalList](t, http.MethodGet, e.portalURL(stranger.ID, ""), http.StatusOK, asStranger)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(stranger.ID, "/"+draft.SuperbillID+"/pdf"), http.StatusNotFound, asStranger)
	if n := e.activityCount("superbill_downloaded"); n != 0 {
		t.Fatalf("downloaded entries = %d, want none for a refusal", n)
	}
}

func TestPortal_ASuperbillOfAnotherEngagementOfTheSameClientIsNotFound(t *testing.T) {
	e := newPortalEnv(t)
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	sibling := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO engagements (client_id, practice_id, kind, status) VALUES ($1, $2, 'birth', 'active') RETURNING id`,
		e.Engagement.Client.ID, e.Practice.ID)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(sibling, "/"+draft.SuperbillID+"/pdf"), http.StatusNotFound, e.AsClient)
}
