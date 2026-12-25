package portal_test

import (
	"bytes"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const picturedVersion = "3f1c2a4e-7d4b-4e57-9a60-0b9d2f6a1c11"

func (e *env) givePicture(staffID string) {
	e.T.Helper()
	e.Exec(`UPDATE staff SET picture_version = $1 WHERE id = $2`, picturedVersion, staffID)
	if err := e.store.Put(e.T.Context(), staffauth.PictureObjectPath(staffID, picturedVersion), "image/jpeg", bytes.NewReader([]byte("jpeg bytes"))); err != nil {
		e.T.Fatal(err)
	}
}

func (e *env) giveColor(staffID string) {
	e.T.Helper()
	e.Exec(`UPDATE practice_memberships SET color = 'plum' WHERE staff_id = $1`, staffID)
}

// The Client sees a Doula in the color the Practice picked, on a Visit and on
// the care, and automatic again once the Doula has left (#4589).
func TestDoulaColor_TheClientReadsThePracticesChoice(t *testing.T) {
	e := newEnv(t)
	doula := e.Colleague(fixture.Doula())
	e.giveColor(doula.ID)
	e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type, color)
		VALUES ($1, $2, '{doula}', 'contractor', 'slate')`, fixture.Practice(t, e.DB).ID, doula.ID)
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, doula.ID)
	e.visitFor(e.Engagement.ID, doula.ID, time.Now().Add(-48*time.Hour))

	if got := e.visitsPage("").Items[0].DoulaColor; got != doulacolor.Plum {
		t.Fatalf("doulaColor = %q, want this Practice's", got)
	}
	detail := reqtest.Expect[portal.Detail](t, http.MethodGet, e.engagementURL(""), http.StatusOK, e.AsClient)
	if len(detail.Doulas) != 1 || detail.Doulas[0].Color != doulacolor.Plum {
		t.Fatalf("doulas = %+v, want the one with this Practice's color", detail.Doulas)
	}

	testdb.EndMembership(t, e.DB, e.Practice.ID, doula.ID, e.Staff.ID)
	if got := e.visitsPage("").Items[0].DoulaColor; got != "" {
		t.Fatalf("doulaColor = %q, want automatic for a Doula who has left", got)
	}
}

func (e *env) pictureURL(version string) string {
	return e.engagementURL("/doula-pictures/" + version)
}

func TestDoulaPicture_AClientReadsThePictureOfADoulaHerVisitsName(t *testing.T) {
	e := newEnv(t)
	e.givePicture(e.Staff.ID)
	e.visit(time.Now().Add(7 * 24 * time.Hour))

	items := e.visitsPage("").Items
	if len(items) != 1 || items[0].DoulaPicture != picturedVersion {
		t.Fatalf("visits = %+v, want the Visit to carry the picture's version", items)
	}

	// jscpd:ignore-start -- the cache assertion the Staff route's test makes of the same header
	resp := reqtest.Get(t, e.pictureURL(picturedVersion)+"?v="+picturedVersion, e.AsClient)
	defer func() { _ = resp.Body.Close() }()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	if got := resp.Header.Get("Cache-Control"); got != "private, max-age=31536000, immutable" {
		t.Fatalf("Cache-Control = %q", got)
	}
	// jscpd:ignore-end
	if got := resp.Header.Get("Content-Type"); got != "image/jpeg" {
		t.Fatalf("Content-Type = %q", got)
	}
}

func TestDoulaPicture_TheVisitNeverCarriesAStaffId(t *testing.T) {
	e := newEnv(t)
	e.givePicture(e.Staff.ID)
	e.visit(time.Now().Add(7 * 24 * time.Hour))

	body := reqtest.ExpectBody(t, http.MethodGet, e.engagementURL("/visits"), http.StatusOK, e.AsClient)
	if bytes.Contains(body, []byte(e.Staff.ID)) {
		t.Fatalf("the Visit names the Doula by her staff id: %s", body)
	}
}

func TestDoulaPicture_NoPictureLeavesTheFieldOut(t *testing.T) {
	e := newEnv(t)
	e.visit(time.Now().Add(7 * 24 * time.Hour))
	if got := e.visitsPage("").Items[0].DoulaPicture; got != "" {
		t.Fatalf("doulaPicture = %q, want none", got)
	}
}

func TestDoulaPicture_ADoulaTakenOffABookedVisitShowsNoPicture(t *testing.T) {
	e := newEnv(t)
	e.givePicture(e.Staff.ID)
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		 VALUES ($1, $2, 'granted', $2, now(), $2, 'taken_off')`, e.Engagement.ID, e.Staff.ID)
	e.visit(time.Now().Add(7 * 24 * time.Hour))

	if got := e.visitsPage("").Items[0].DoulaPicture; got != "" {
		t.Fatalf("doulaPicture = %q, want none for a Doula taken off", got)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusNotFound, e.AsClient)
}

func TestDoulaPicture_ReachesOnlyADoulaOnHerOwnEngagement(t *testing.T) {
	e := newEnv(t)
	colleague := e.Colleague(fixture.Doula())
	e.givePicture(colleague.ID)
	e.visit(time.Now().Add(7 * 24 * time.Hour))

	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusNotFound, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL("not-a-uuid"), http.StatusBadRequest, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusUnauthorized, reqtest.Session(""))

	e.visitFor(e.Engagement.ID, colleague.ID, time.Now().Add(9*24*time.Hour))
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusOK, e.AsClient)
}

func TestDoulaPicture_AMissingFileIs404(t *testing.T) {
	e := newEnv(t)
	e.givePicture(e.Staff.ID)
	e.visit(time.Now().Add(7 * 24 * time.Hour))
	if err := e.store.Delete(t.Context(), staffauth.PictureObjectPath(e.Staff.ID, picturedVersion)); err != nil {
		t.Fatal(err)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusNotFound, e.AsClient)
}

func TestDoulaPicture_ReachesADoulaTheClientIsAskedToPick(t *testing.T) {
	e := newEnv(t)
	lena := e.Colleague(fixture.Doula(), fixture.Contractor())
	e.givePicture(lena.ID)
	e.giveColor(lena.ID)
	e.Exec(`WITH pick AS (
		INSERT INTO family_picks (engagement_id, family_decides_by, runs_out_at, opened_at, opened_by)
		VALUES ($1, current_date + 3, now() + interval '3 days', now() - interval '1 hour', $3) RETURNING id)
		INSERT INTO engagement_offers
		     (engagement_id, staff_id, employment_type, amount_cents, client_first_initial, client_area, due_date,
		      state, offered_by, offered_at, expires_at, family_pick_id, available_at, shown_at, shown_by)
		SELECT $1, $2, 'contractor', 45000, 'A', 'North side', '2027-02-14',
		       'available', $3, now() - interval '1 hour', now() + interval '3 days', id, now() - interval '30 minutes', now(), $3 FROM pick`,
		e.Engagement.ID, lena.ID, e.Staff.ID)

	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusOK, e.AsClient)
	detail := reqtest.Expect[portal.Detail](t, http.MethodGet, e.engagementURL(""), http.StatusOK, e.AsClient)
	if detail.DoulaPick == nil || len(detail.DoulaPick.Doulas) != 1 || detail.DoulaPick.Doulas[0].Picture != picturedVersion {
		t.Fatalf("doulaPick = %+v, want the one Doula shown, with the picture", detail.DoulaPick)
	}
	if got := detail.DoulaPick.Doulas[0].Color; got != doulacolor.Plum {
		t.Fatalf("color to pick from = %q, want the Practice's", got)
	}
}
