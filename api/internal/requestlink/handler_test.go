package requestlink_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/requestlink"
	"doula-cloud/api/internal/testdb"
)

// The link is off until an Owner turns it on, and a Practice that never
// has has no row at all.
func TestGet_OffByDefault(t *testing.T) {
	e := newEnv(t)

	got := e.get(e.SignedIn)

	if got.Enabled || got.State != requestlink.StateOff {
		t.Fatalf("got enabled=%v state=%q, want off", got.Enabled, got.State)
	}
	if got.LinkURL != "" || got.Snippet != "" || got.UpdatedBy != "" || got.UpdatedAt != "" {
		t.Fatalf("got %+v, want nothing to show", got)
	}
}

// An Owner turns it on and off. Each move is an activity row naming who
// did it, queues a rebuild, and reads back with who and when.
func TestPut_OwnerTurnsItOnAndOff(t *testing.T) {
	e := newEnv(t)

	on := e.put(e.SignedIn, onBody)

	if !on.Enabled || on.State != requestlink.StatePending {
		t.Fatalf("on = enabled=%v state=%q, want on and pending until a probe confirms it", on.Enabled, on.State)
	}
	if on.UpdatedBy != ownerName || on.UpdatedAt == "" {
		t.Fatalf("on = by %q at %q, want the Owner and the moment", on.UpdatedBy, on.UpdatedAt)
	}
	if got := queuedRebuilds(t, e.DB, e.Practice.ID); got != 1 {
		t.Fatalf("queued %d rebuilds after turning on, want 1", got)
	}

	off := e.put(e.SignedIn, offBody)

	if off.Enabled || off.State != requestlink.StateOff {
		t.Fatalf("off = enabled=%v state=%q, want off", off.Enabled, off.State)
	}
	if got := queuedRebuilds(t, e.DB, e.Practice.ID); got != 2 {
		t.Fatalf("queued %d rebuilds after turning off, want 2: the page goes at the next build", got)
	}
	if got := activityRows(t, e.DB, e.Practice.ID, string(activity.ActionRequestLinkTurnedOn)); got != 1 {
		t.Fatalf("got %d turned-on rows, want 1", got)
	}
	if got := activityRows(t, e.DB, e.Practice.ID, string(activity.ActionRequestLinkTurnedOff)); got != 1 {
		t.Fatalf("got %d turned-off rows, want 1", got)
	}
	actor := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT actor_staff_id::text FROM activity WHERE practice_id = $1 AND action = $2`,
		e.Practice.ID, string(activity.ActionRequestLinkTurnedOn))
	if actor != e.Staff.ID {
		t.Fatalf("turned-on actor = %q, want the Owner %q", actor, e.Staff.ID)
	}
}

// Sending the answer she already has is safe: no second record, no second
// deploy, and a page a probe has confirmed stays confirmed.
func TestPut_RepeatingTheSameAnswerChangesNothing(t *testing.T) {
	e := newEnv(t)
	e.put(e.SignedIn, onBody)
	probeResult(t, e.DB, e.Practice.ID, requestlink.StateLive, "")

	got := e.put(e.SignedIn, onBody)

	if got.State != requestlink.StateLive {
		t.Fatalf("state = %q, want the confirmed page left alone", got.State)
	}
	if rows := activityRows(t, e.DB, e.Practice.ID, string(activity.ActionRequestLinkTurnedOn)); rows != 1 {
		t.Fatalf("got %d turned-on rows, want 1", rows)
	}
	if rebuilds := queuedRebuilds(t, e.DB, e.Practice.ID); rebuilds != 1 {
		t.Fatalf("queued %d rebuilds, want 1", rebuilds)
	}

	off := newEnv(t)
	off.put(off.SignedIn, offBody)
	if rows := activityRows(t, off.DB, off.Practice.ID, string(activity.ActionRequestLinkTurnedOff)); rows != 0 {
		t.Fatalf("turning off a link that was never on wrote %d rows, want none", rows)
	}
}

// Turning it on again after it was off is a new page to confirm, whatever
// a probe found before.
func TestPut_TurningItBackOnStartsFromPending(t *testing.T) {
	e := newEnv(t)
	e.put(e.SignedIn, onBody)
	probeResult(t, e.DB, e.Practice.ID, requestlink.StateFailed, "the site answered 404 for this page")
	e.put(e.SignedIn, offBody)

	got := e.put(e.SignedIn, onBody)

	if got.State != requestlink.StatePending || got.PageCheckDetail != "" || got.PageCheckedAt != "" {
		t.Fatalf("got %+v, want pending with the earlier probe cleared", got)
	}
}

// The slug is minted when the link is first turned on, for a Practice that
// has none, and never changed for one that has.
func TestPut_MintsASlugOnlyWhenThereIsNone(t *testing.T) {
	e := newEnv(t)

	e.put(e.SignedIn, onBody)

	if got := slugOf(t, e.DB, e.Practice.ID); got != firstSlug {
		t.Fatalf("slug = %q, want %q", got, firstSlug)
	}

	other := newEnv(t)
	other.Exec(`UPDATE practices SET slug = 'the-slug-she-has' WHERE id = $1`, other.Practice.ID)
	other.put(other.SignedIn, onBody)
	other.put(other.SignedIn, offBody)
	other.put(other.SignedIn, onBody)

	if got := slugOf(t, other.DB, other.Practice.ID); got != "the-slug-she-has" {
		t.Fatalf("slug = %q, want the one she had", got)
	}
}

// Two Practices of one name each get an address.
func TestPut_TwoPracticesOfTheSameNameGetDifferentAddresses(t *testing.T) {
	first := newEnv(t)
	first.put(first.SignedIn, onBody)
	secondPractice := fixture.Practice(t, first.DB, fixture.PracticeName(practiceName))
	secondOwner := fixture.Staff(t, first.DB, secondPractice, fixture.Owner(), fixture.StaffName(ownerName))

	reqtest.ExpectStatus(t, http.MethodPut, first.Srv.URL+"/api/practices/"+secondPractice.ID+"/request-link",
		http.StatusOK, first.As(secondOwner), rawBody(onBody))

	if got := slugOf(t, first.DB, secondPractice.ID); got != "rochester-doulas-2" {
		t.Fatalf("second slug = %q, want %q", got, "rochester-doulas-2")
	}
}

// The link and the snippet are the BFF's to withhold: they come back only
// once a probe has fetched the page.
func TestGet_TheLinkAndSnippetComeOnlyWhenLive(t *testing.T) {
	e := newEnv(t)
	e.put(e.SignedIn, onBody)

	for _, state := range []requestlink.State{requestlink.StatePending, requestlink.StateFailed} {
		probeResult(t, e.DB, e.Practice.ID, state, "")
		got := e.get(e.SignedIn)
		if got.LinkURL != "" || got.Snippet != "" {
			t.Fatalf("state %q returned link %q and snippet %q, want neither", state, got.LinkURL, got.Snippet)
		}
	}

	probeResult(t, e.DB, e.Practice.ID, requestlink.StateLive, "")
	got := e.get(e.SignedIn)

	wantURL := "https://doula.cloud/p/" + firstSlug + "/request"
	if got.State != requestlink.StateLive || got.LinkURL != wantURL {
		t.Fatalf("got state %q link %q, want live and %q", got.State, got.LinkURL, wantURL)
	}
	wantSnippet := `<a href="` + wantURL + `">Request a consultation</a>`
	if got.Snippet != wantSnippet {
		t.Fatalf("snippet = %q, want %q", got.Snippet, wantSnippet)
	}
	if got.PageCheckedAt == "" {
		t.Fatal("pageCheckedAt is empty, want when the probe ran")
	}
}

func TestGet_AFailedProbeSaysWhy(t *testing.T) {
	e := newEnv(t)
	e.put(e.SignedIn, onBody)
	probeResult(t, e.DB, e.Practice.ID, requestlink.StateFailed, "the site answered 404 for this page")

	got := e.get(e.SignedIn)

	if got.State != requestlink.StateFailed || got.PageCheckDetail != "the site answered 404 for this page" {
		t.Fatalf("got state %q detail %q", got.State, got.PageCheckDetail)
	}
}

// An Admin turns it on and off too, and the record names the Admin (#4435).
func TestPut_AnAdminTurnsItOnAndOff(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin(), fixture.StaffName("Ana Reyes"))

	on := e.put(e.As(admin), onBody)
	off := e.put(e.As(admin), offBody)

	if !on.Enabled || on.UpdatedBy != "Ana Reyes" || off.Enabled || off.UpdatedBy != "Ana Reyes" {
		t.Fatalf("on = %+v, off = %+v, want each by the Admin", on, off)
	}
	actors := testdb.Column[string](t, e.DB.Admin,
		`SELECT actor_staff_id::text FROM activity WHERE practice_id = $1 AND action LIKE 'request_link_%'`, e.Practice.ID)
	if !slices.Equal(actors, []string{admin.ID, admin.ID}) {
		t.Fatalf("actors = %v, want the Admin %s twice", actors, admin.ID)
	}
}

// A Doula, an Admin of another Practice and a caller with no session are each
// refused, and nothing is written.
func TestPut_RefusesEveryoneButAnOwnerOrAnAdmin(t *testing.T) {
	e := newEnv(t)
	contractor := e.Colleague(fixture.ContractorDoulaCase.Opts...)
	elsewhere := fixture.Staff(t, e.DB, fixture.Practice(t, e.DB), fixture.Admin())
	doula := e.Colleague(fixture.Doula(), fixture.StaffName("Dee Park"))
	cases := []struct {
		name string
		who  []reqtest.Option
		want int
	}{
		{"a contractor Doula", []reqtest.Option{e.As(contractor)}, http.StatusForbidden},
		{"another Practice's Admin", []reqtest.Option{e.As(elsewhere)}, http.StatusForbidden},
		{"a Doula", []reqtest.Option{e.As(doula)}, http.StatusForbidden},
		{"nobody signed in", nil, http.StatusUnauthorized},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			opts := append([]reqtest.Option{rawBody(onBody)}, c.who...)

			reqtest.ExpectStatus(t, http.MethodPut, e.linkURL(), c.want, opts...)

			rows := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM practice_request_links WHERE practice_id = $1`, e.Practice.ID)
			if rows != 0 {
				t.Fatalf("got %d rows, want none written", rows)
			}
			if rebuilds := queuedRebuilds(t, e.DB, e.Practice.ID); rebuilds != 0 {
				t.Fatalf("queued %d rebuilds, want none", rebuilds)
			}
		})
	}
}

// An Admin sees the state and the link; a Doula and a caller with no
// session do not.
func TestGet_AnAdminMayReadAndADoulaMayNot(t *testing.T) {
	e := newEnv(t)
	e.put(e.SignedIn, onBody)
	probeResult(t, e.DB, e.Practice.ID, requestlink.StateLive, "")
	admin := e.Colleague(fixture.Admin(), fixture.StaffName("Ana Reyes"))
	doula := e.Colleague(fixture.Doula(), fixture.StaffName("Dee Park"))

	got := e.get(e.As(admin))

	if got.State != requestlink.StateLive || got.LinkURL == "" {
		t.Fatalf("an Admin read %+v, want the state and the link", got)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.linkURL(), http.StatusForbidden, e.As(doula))
	reqtest.ExpectStatus(t, http.MethodGet, e.linkURL(), http.StatusUnauthorized)
}

// A body that does not say which way is refused, not read as "off".
func TestPut_RefusesABodyThatDoesNotSayWhichWay(t *testing.T) {
	for _, body := range []string{`{}`, `{"enabled":null}`} {
		t.Run(body, func(t *testing.T) {
			e := newEnv(t)

			got := apierrtest.Expect(t, http.MethodPut, e.linkURL(), http.StatusBadRequest, e.SignedIn, rawBody(body))

			if got.Details["enabled"] != requestlink.MsgEnabledNeeded {
				t.Fatalf("details = %v, want enabled named", got.Details)
			}
		})
	}
	e := newEnv(t)
	reqtest.ExpectStatus(t, http.MethodPut, e.linkURL(), http.StatusBadRequest, e.SignedIn, rawBody(`not json`))
}

// A Practice for testing has no request page on the site (#3351), so the
// link carries no address even when a probe row says live. The switch
// still turns on, and requests still arrive.
func TestGet_APracticeForTestingIsFlaggedAndHasNoAddress(t *testing.T) {
	e := newEnv(t)
	e.put(e.SignedIn, onBody)
	probeResult(t, e.DB, e.Practice.ID, requestlink.StateLive, "")
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`UPDATE practices SET for_testing = true WHERE id = $1`, e.Practice.ID,
	); err != nil {
		t.Fatalf("mark the Practice for testing: %v", err)
	}

	got := e.get(e.SignedIn)

	if !got.ForTesting || !got.Enabled {
		t.Fatalf("got %+v, want forTesting and enabled", got)
	}
	if got.LinkURL != "" || got.Snippet != "" {
		t.Fatalf("got link %q and snippet %q, want neither for a test Practice", got.LinkURL, got.Snippet)
	}
}

// A Practice in its deletion window reads as off whatever the row holds:
// the middleware locks every route to it, so the read is proved on the
// function the BFF's reads and (in #3175) the public endpoint share.
func TestRead_APracticeInItsDeletionWindowReadsAsOff(t *testing.T) {
	e := newEnv(t)
	e.put(e.SignedIn, onBody)
	probeResult(t, e.DB, e.Practice.ID, requestlink.StateLive, "")
	testdb.SeedPendingDeletion(t, e.DB, e.Practice.ID)

	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
	got, err := requestlink.Read(t.Context(), tx, e.Practice.ID)
	if err != nil {
		t.Fatalf("Read: %v", err)
	}

	if got.Enabled || got.State != requestlink.StateOff || got.LinkURL != "" || got.Snippet != "" {
		t.Fatalf("got %+v, want off with no link", got)
	}
	enabled := testdb.Scalar[bool](t, e.DB.Admin, `SELECT enabled FROM practice_request_links WHERE practice_id = $1`, e.Practice.ID)
	if !enabled {
		t.Fatal("the row's enabled is false; the test must hold it true to prove the window overrides it")
	}
}
