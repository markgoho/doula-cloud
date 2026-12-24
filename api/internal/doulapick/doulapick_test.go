package doulapick_test

import (
	"bytes"
	"database/sql"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	lenasPicture = "3f1c2a4e-7d4b-4e57-9a60-0b9d2f6a1c11"
	secretTerms  = "Two prenatal visits at the usual rate"
)

// env is a Practice's work that goes to the Doula the family picks, offered
// to three Doulas, with the Client signed in to the portal.
type env struct {
	*fixture.Scene
	lena, imani, noor                fixture.StaffRecord
	lenaOffer, imaniOffer, noorOffer string
	decidesBy                        time.Time
	store                            *objectstore.MemoryStore
}

func newEnv(t *testing.T) *env {
	t.Helper()
	store := objectstore.NewMemoryStore()
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		offer.Mount(g, ir, app, &tasknudge.FakeEnqueuer{})
		engagement.Mount(g, ir)
		doulapick.Mount(ir, app)
		portal.Mount(g, ir, app, store)
	}
	e := &env{Scene: fixture.NewScene(t, mount, fixture.SignedInAs(fixture.Owner()),
		fixture.WithClient(fixture.WithPortalLogin(), fixture.ClientName("Jordan Client"))), decidesBy: time.Now().AddDate(0, 0, 4), store: store}
	e.lena = e.Colleague(fixture.Doula(), fixture.Contractor(), fixture.StaffName("Lena Vasquez"))
	e.imani = e.Colleague(fixture.Doula(), fixture.Contractor(), fixture.StaffName("Imani Brooks"))
	e.noor = e.Colleague(fixture.Doula(), fixture.Contractor(), fixture.StaffName("Noor Aziz"))
	e.lenaOffer, e.imaniOffer, e.noorOffer = e.offerTo(e.lena), e.offerTo(e.imani), e.offerTo(e.noor)
	return e
}

func (e *env) offerTo(d fixture.StaffRecord) string {
	e.T.Helper()
	fee := int64(48213)
	return reqtest.Expect[offer.CreateResponse](e.T, http.MethodPost, e.PracticeURL("/engagements/"+e.Engagement.ID+"/offers"), http.StatusCreated, e.SignedIn,
		reqtest.JSON(offer.CreateRequest{
			StaffID: d.ID, AmountCents: &fee, Terms: secretTerms, ClientFirstInitial: "J", ClientArea: "North side", DueDate: "2027-06-01",
			GetsWork: offer.GetsWorkFamilyPick, FamilyDecidesBy: e.decidesBy.Format(time.DateOnly),
		})).OfferID
}

func (e *env) staffAct(who reqtest.Option, method, offerID, action string, body any) {
	e.T.Helper()
	resp := reqtest.Do(e.T, method, e.PracticeURL("/offers/"+offerID+"/"+action), who, reqtest.JSON(body), reqtest.Header("X-Confirmed", "true"))
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= http.StatusBadRequest {
		e.T.Fatalf("%s = %d: %s", action, resp.StatusCode, reqtest.ReadBody(e.T, resp))
	}
}

func (e *env) saysYes(d fixture.StaffRecord, offerID string) {
	e.T.Helper()
	e.staffAct(e.As(d), http.MethodPost, offerID, "available", map[string]any{})
}

func (e *env) dropsOut(d fixture.StaffRecord, offerID string) {
	e.T.Helper()
	e.staffAct(e.As(d), http.MethodPost, offerID, "decline", map[string]string{"reason": "A clash nobody should hear of"})
}

func (e *env) shows(offerID string, shown bool) {
	e.T.Helper()
	e.staffAct(e.SignedIn, http.MethodPut, offerID, "shown", offer.ShownRequest{Shown: shown})
}

func (e *env) books(offerID string) {
	e.T.Helper()
	e.staffAct(e.SignedIn, http.MethodPost, offerID, "book", map[string]any{})
}

// bothShown has Lena and Imani say yes and the family see them.
func (e *env) bothShown() {
	e.T.Helper()
	e.saysYes(e.lena, e.lenaOffer)
	e.saysYes(e.imani, e.imaniOffer)
	e.shows(e.lenaOffer, true)
	e.shows(e.imaniOffer, true)
}

func (e *env) portalURL() string {
	return e.URL("/api/portal/engagements/" + e.Engagement.ID)
}

func (e *env) detail() portal.Detail {
	e.T.Helper()
	return reqtest.Expect[portal.Detail](e.T, http.MethodGet, e.portalURL(), http.StatusOK, e.AsClient)
}

func (e *env) pick(as reqtest.Option, offerID string) *http.Response {
	e.T.Helper()
	return reqtest.Do(e.T, http.MethodPut, e.portalURL()+"/doula-pick", as, reqtest.JSON(doulapick.Request{ID: offerID}))
}

func (e *env) picks(offerID string) {
	e.T.Helper()
	resp := e.pick(e.AsClient, offerID)
	defer func() { _ = resp.Body.Close() }()
	reqtest.RequireStatus(e.T, resp, http.StatusNoContent)
}

func (e *env) refused(offerID string) apierr.APIError {
	e.T.Helper()
	return reqtest.Expect[apierr.APIError](e.T, http.MethodPut, e.portalURL()+"/doula-pick", http.StatusConflict, e.AsClient, reqtest.JSON(doulapick.Request{ID: offerID}))
}

// seen is the card, one line for each Doula.
func (e *env) seen() []string {
	e.T.Helper()
	pick := e.detail().DoulaPick
	if pick == nil {
		return nil
	}
	lines := []string{}
	for _, d := range pick.Doulas {
		line := d.Name
		if d.IsPicked {
			line += ", picked"
		}
		if !d.IsAvailable {
			line += ", not available"
		}
		lines = append(lines, line)
	}
	return lines
}

func (e *env) requireSeen(want ...string) {
	e.T.Helper()
	if got := e.seen(); !slices.Equal(got, want) {
		e.T.Fatalf("the portal shows %q, want %q", got, want)
	}
}

// jscpd:ignore-start -- a count over this package's own env
func (e *env) count(query string, args ...any) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, query, args...)
}

// jscpd:ignore-end

func TestPortal_ShowsOnlyTheDoulasStaffShow(t *testing.T) {
	e := newEnv(t)
	e.requireSeen()
	e.saysYes(e.lena, e.lenaOffer)
	e.requireSeen()
	e.shows(e.lenaOffer, true)
	e.requireSeen("Lena Vasquez")
	e.saysYes(e.imani, e.imaniOffer)
	e.requireSeen("Lena Vasquez")
	e.shows(e.imaniOffer, true)
	e.requireSeen("Imani Brooks", "Lena Vasquez")
	e.shows(e.lenaOffer, false)
	e.requireSeen("Imani Brooks")
}

// An id or a time can hold any digits, so the fee is looked for with those taken out.
var idsAndTimes = regexp.MustCompile(`(?i)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})`)

func TestPortal_NeverCarriesTheFeeTheTermsOrWhoDidNotSayYes(t *testing.T) {
	e := newEnv(t)
	e.bothShown()
	e.picks(e.lenaOffer)
	e.dropsOut(e.lena, e.lenaOffer)

	body := string(reqtest.ExpectBody(t, http.MethodGet, e.portalURL(), http.StatusOK, e.AsClient))

	for _, private := range []string{secretTerms, "A clash", "Noor", e.noorOffer, e.lena.ID, e.imani.ID, e.noor.ID, "declined", "offered", "amountCents", e.decidesBy.Format(time.DateOnly)} {
		if strings.Contains(body, private) {
			t.Fatalf("the portal carries %q: %s", private, body)
		}
	}
	if strings.Contains(idsAndTimes.ReplaceAllString(body, ""), "48213") {
		t.Fatalf("the portal carries the fee: %s", body)
	}
}

func TestPick_IsKeptAndChangedAndBooksNobody(t *testing.T) {
	e := newEnv(t)
	e.bothShown()

	e.picks(e.lenaOffer)
	e.picks(e.lenaOffer)
	e.requireSeen("Imani Brooks", "Lena Vasquez, picked")
	e.picks(e.imaniOffer)
	e.requireSeen("Imani Brooks, picked", "Lena Vasquez")

	if n := e.count(`SELECT count(*) FROM engagement_attachments WHERE engagement_id = $1`, e.Engagement.ID); n != 0 {
		t.Fatalf("attachments = %d after a pick, want 0", n)
	}
	if n := e.count(`SELECT count(*) FROM activity WHERE subject_id = $1 AND action = 'doula_picked' AND actor_kind = 'client' AND actor_client_id = $2`, e.Engagement.ID, e.Engagement.Client.ID); n != 2 {
		t.Fatalf("doula_picked recorded %d times, want one for each change", n)
	}
	if n := e.count(`SELECT count(*) FROM staff_notice_outbox WHERE kind = 'family_pick_waiting' AND recipient_staff_id = $1`, e.Staff.ID); n != 1 {
		t.Fatalf("the Owner has %d notices, want one for the two changes", n)
	}
}

func TestPick_ADoulaWhoDropsOutReadsAsNotAvailableAndTheClientPicksAgain(t *testing.T) {
	e := newEnv(t)
	e.bothShown()
	e.picks(e.lenaOffer)

	e.dropsOut(e.lena, e.lenaOffer)

	e.requireSeen("Imani Brooks", "Lena Vasquez, picked, not available")
	if err := e.refused(e.lenaOffer); err.Message != doulapick.MsgNotAvailable {
		t.Fatalf("refusal = %+v, want not available", err)
	}
	e.picks(e.imaniOffer)
	e.requireSeen("Imani Brooks, picked")
	e.dropsOut(e.imani, e.imaniOffer)
	e.requireSeen("Imani Brooks, picked, not available")
	if err := e.refused(e.imaniOffer); err.Message != doulapick.MsgNothingToPick {
		t.Fatalf("refusal = %+v, want nobody to pick", err)
	}
}

func TestPick_OnceBookedThatDoulaIsUnderYourDoulaWhoeverWasPicked(t *testing.T) {
	e := newEnv(t)
	e.bothShown()
	e.picks(e.lenaOffer)

	e.books(e.imaniOffer)

	got := e.detail()
	if got.DoulaPick != nil || len(got.Doulas) != 1 || got.Doulas[0].Name != "Imani Brooks" {
		t.Fatalf("detail = %+v, want Imani as the doula and nobody to pick", got)
	}
	e.refused(e.lenaOffer)
}

func TestPick_RefusesADoulaTheFamilyWasNotShown(t *testing.T) {
	e := newEnv(t)
	e.bothShown()
	e.saysYes(e.noor, e.noorOffer)
	for _, id := range []string{e.noorOffer, "not-an-id", ""} {
		e.refused(id)
	}
	resp := reqtest.Do(t, http.MethodPut, e.portalURL()+"/doula-pick", e.AsClient, reqtest.RawJSON([]byte(`"no object"`)))
	defer func() { _ = resp.Body.Close() }()
	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
	e.requireSeen("Imani Brooks", "Lena Vasquez")
}

func TestPick_IsTheClientsAlone(t *testing.T) {
	e := newEnv(t)
	e.bothShown()
	other := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin()))
	support := fixture.SupportPerson(t, e.DB, e.Engagement, "Alex", true)

	for name, who := range map[string]struct {
		as   reqtest.Option
		want int
	}{
		"another Client":                         {e.As(other.Client), http.StatusForbidden},
		"the person the Client shares care with": {e.As(support), http.StatusForbidden},
		"a Doula with a yes":                     {e.As(e.lena), http.StatusUnauthorized},
		"the Owner":                              {e.SignedIn, http.StatusUnauthorized},
		"nobody signed in":                       {reqtest.Header("X-None", "1"), http.StatusUnauthorized},
	} {
		resp := e.pick(who.as, e.lenaOffer)
		_ = resp.Body.Close()
		if resp.StatusCode != who.want {
			t.Errorf("%s picking = %d, want %d", name, resp.StatusCode, who.want)
		}
	}
	e.requireSeen("Imani Brooks", "Lena Vasquez")

	theirs := reqtest.Expect[portal.Detail](t, http.MethodGet, e.portalURL(), http.StatusOK, e.As(support))
	if theirs.DoulaPick != nil {
		t.Fatalf("the person the Client shares care with is shown %+v", theirs.DoulaPick)
	}
}

func TestPick_StopsWhenThereIsNothingToAsk(t *testing.T) {
	for name, stop := range map[string]func(e *env){
		"the pregnancy ended in a loss": func(e *env) {
			e.Exec(`UPDATE engagements SET birth_outcome = 'loss', pregnancy_ended_on = current_date WHERE id = $1`, e.Engagement.ID)
		},
		"the care ended": func(e *env) {
			testdb.SeedBirthOutcome(e.T, e.DB, e.Engagement.ID)
			resp := reqtest.Do(e.T, http.MethodPatch, e.PracticeURL("/engagements/"+e.Engagement.ID+"/status"), e.SignedIn,
				reqtest.JSON(map[string]string{"status": "completed", "endingReason": "care_complete"}), reqtest.Header("X-Confirmed", "true"))
			defer func() { _ = resp.Body.Close() }()
			reqtest.RequireStatus(e.T, resp, http.StatusOK)
		},
		"the day passed": func(e *env) {
			e.Exec(`UPDATE family_picks SET opened_at = opened_at - interval '30 days', runs_out_at = now() - interval '1 hour'`)
		},
		"the Practice asks for the first yes instead": func(e *env) {
			e.Exec(`UPDATE engagement_offers SET state = 'withdrawn', decided_at = now(), decided_by = $1, decided_by_kind = 'staff'`, e.Staff.ID)
			fee := int64(48213)
			reqtest.Expect[offer.CreateResponse](e.T, http.MethodPost, e.PracticeURL("/engagements/"+e.Engagement.ID+"/offers"), http.StatusCreated, e.SignedIn,
				reqtest.JSON(offer.CreateRequest{StaffID: e.noor.ID, AmountCents: &fee, ClientFirstInitial: "J", ClientArea: "North side", DueDate: "2027-06-01", GetsWork: offer.GetsWorkFirstYes}))
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.bothShown()
			e.picks(e.lenaOffer)
			stop(e)
			e.requireSeen()
			resp := e.pick(e.AsClient, e.imaniOffer)
			defer func() { _ = resp.Body.Close() }()
			reqtest.RequireStatus(t, resp, http.StatusConflict)
		})
	}
}

func TestPick_AnErasedClientPicksNobody(t *testing.T) {
	e := newEnv(t)
	e.bothShown()
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	resp := e.pick(e.AsClient, e.lenaOffer)
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < http.StatusBadRequest || resp.StatusCode >= http.StatusInternalServerError {
		t.Fatalf("status = %d, want a refusal", resp.StatusCode)
	}
}

func TestPick_AskedAgainForANewDayThePickWaitsForAYes(t *testing.T) {
	e := newEnv(t)
	e.bothShown()
	e.picks(e.lenaOffer)
	e.Exec(`UPDATE engagement_offers SET state = 'offered', available_at = NULL WHERE id = $1`, e.lenaOffer)
	e.requireSeen("Imani Brooks")
}

func TestPicture_OfAShownDoulaIsTheClientsAlone(t *testing.T) {
	e := newEnv(t)
	support := fixture.SupportPerson(t, e.DB, e.Engagement, "Alex", true)
	e.Exec(`UPDATE staff SET picture_version = $1 WHERE id = $2`, lenasPicture, e.lena.ID)
	if err := e.store.Put(t.Context(), staffauth.PictureObjectPath(e.lena.ID, lenasPicture), "image/jpeg", bytes.NewReader([]byte("jpeg bytes"))); err != nil {
		t.Fatal(err)
	}
	read := func(as reqtest.Option) int {
		resp := reqtest.Get(t, e.portalURL()+"/doula-pictures/"+lenasPicture, as)
		defer func() { _ = resp.Body.Close() }()
		return resp.StatusCode
	}
	if got := read(e.AsClient); got != http.StatusNotFound {
		t.Fatalf("a picture before the Doula is shown = %d, want 404", got)
	}
	e.bothShown()
	if got := read(e.AsClient); got != http.StatusOK {
		t.Fatalf("a shown Doula's picture = %d, want 200", got)
	}
	if got := read(e.As(support)); got != http.StatusNotFound {
		t.Fatalf("the picture for the person the Client shares care with = %d, want 404", got)
	}
	const nobodysPicture = "00000000-0000-4000-8000-000000000000"
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL()+"/doula-pictures/"+nobodysPicture, http.StatusNotFound, e.AsClient)
	if got := e.detail().DoulaPick.Doulas[1].Picture; got != lenasPicture {
		t.Fatalf("picture = %q, want the version", got)
	}
}

// inTurn sends acts at once, in order, each waiting for the Engagement.
func (e *env) inTurn(acts ...func() int) []int {
	e.T.Helper()
	e.DB.OptOutOfOneConnectionPool("the acts overlap on purpose, each on its own connection")
	// jscpd:ignore-start -- the holding transaction each concurrency test opens over the row its own acts meet on
	held, err := e.DB.Admin.BeginTx(e.T.Context(), nil)
	if err != nil {
		e.T.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = held.Rollback() }()
	if _, err := held.ExecContext(e.T.Context(), `SELECT 1 FROM engagements WHERE id = $1 FOR UPDATE`, e.Engagement.ID); err != nil {
		e.T.Fatalf("hold the Engagement: %v", err)
	}
	answers := make([]chan int, len(acts))
	for i, act := range acts {
		answers[i] = make(chan int, 1)
		go func() {
			defer close(answers[i])
			answers[i] <- act()
		}()
		// jscpd:ignore-end
		for deadline := time.Now().Add(time.Minute); e.count(`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`) != i+1; time.Sleep(5 * time.Millisecond) {
			if time.Now().After(deadline) {
				e.T.Fatalf("act %d never waited for the Engagement", i)
			}
		}
	}
	if err := held.Rollback(); err != nil {
		e.T.Fatalf("let the Engagement go: %v", err)
	}
	statuses := make([]int, len(acts))
	for i := range answers {
		statuses[i] = <-answers[i]
	}
	return statuses
}

func TestPick_RacingADoulaDroppingOutOrBeingBooked(t *testing.T) {
	for name, other := range map[string]struct {
		action    string
		as        func(e *env) reqtest.Option
		pickAfter int
		seen      []string
	}{
		"dropping out": {"decline", func(e *env) reqtest.Option { return e.As(e.lena) }, http.StatusConflict,
			[]string{"Imani Brooks", "Lena Vasquez, picked, not available"}},
		"being booked": {"book", func(e *env) reqtest.Option { return e.SignedIn }, http.StatusConflict, nil},
	} {
		for _, pickedFirst := range []bool{true, false} {
			e := newEnv(t)
			e.bothShown()
			as := other.as(e)
			pick := func() int {
				resp := e.pick(e.AsClient, e.lenaOffer)
				defer func() { _ = resp.Body.Close() }()
				return resp.StatusCode
			}
			act := func() int {
				resp := reqtest.Do(t, http.MethodPost, e.PracticeURL("/offers/"+e.lenaOffer+"/"+other.action), as, reqtest.JSON(map[string]any{}), reqtest.Header("X-Confirmed", "true"))
				defer func() { _ = resp.Body.Close() }()
				return resp.StatusCode
			}
			if pickedFirst {
				if got := e.inTurn(pick, act); !slices.Equal(got, []int{http.StatusNoContent, http.StatusOK}) {
					t.Fatalf("%s after the pick = %v", name, got)
				}
				e.requireSeen(other.seen...)
				continue
			}
			if got := e.inTurn(act, pick); !slices.Equal(got, []int{http.StatusOK, other.pickAfter}) {
				t.Fatalf("%s before the pick = %v", name, got)
			}
			if n := e.count(`SELECT count(*) FROM family_picks WHERE picked_offer_id IS NOT NULL`); n != 0 {
				t.Fatalf("%s before the pick left a pick", name)
			}
		}
	}
}
