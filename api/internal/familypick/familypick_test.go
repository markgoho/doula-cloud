package familypick_test

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/familypick"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	workerSecret = "worker-secret-test"
	appBaseURL   = "https://app.example.test"
	pickedMail   = "A client picked a doula on DoulaCloud"
	lenaPicked   = "picked Lena Vasquez"
	lostMail     = "The doula a client picked is not available on DoulaCloud"
)

// env is a Practice with an Owner, an Admin and two Doulas who said yes to
// work the family picks for, both shown in the portal.
type env struct {
	*fixture.Scene
	admin, lena, imani    fixture.StaffRecord
	lenaOffer, imaniOffer string
}

// jscpd:ignore-start -- the pick's own scene, mounted and driven as doulapick's tests do theirs
func newEnv(t *testing.T, lenaIs ...fixture.StaffOption) *env {
	t.Helper()
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		offer.Mount(g, ir, app, &tasknudge.FakeEnqueuer{})
		engagement.Mount(g, ir)
		doulapick.Mount(ir, app)
	}
	e := &env{Scene: fixture.NewScene(t, mount, fixture.SignedInAs(fixture.Owner()),
		fixture.WithClient(fixture.WithPortalLogin(), fixture.ClientName("Camille Boyd")))}
	e.admin = e.Colleague(fixture.Admin(), fixture.StaffName("Dee Whitlock"))
	e.lena = e.Colleague(append([]fixture.StaffOption{fixture.Doula(), fixture.Contractor(), fixture.StaffName("Lena Vasquez")}, lenaIs...)...)
	e.imani = e.Colleague(fixture.Doula(), fixture.Contractor(), fixture.StaffName("Imani Brooks"))
	e.lenaOffer = e.available(e.Engagement.ID, e.lena)
	e.imaniOffer = e.available(e.Engagement.ID, e.imani)
	return e
}

func (e *env) offerTo(engagementID string, d fixture.StaffRecord, getsWork offer.GetsWork) string {
	e.T.Helper()
	fee := int64(48213)
	req := offer.CreateRequest{StaffID: d.ID, AmountCents: &fee, ClientFirstInitial: "C", ClientArea: "North side", DueDate: "2027-06-01", GetsWork: getsWork}
	if getsWork == offer.GetsWorkFamilyPick {
		req.FamilyDecidesBy = time.Now().AddDate(0, 0, 4).Format(time.DateOnly)
	}
	return reqtest.Expect[offer.CreateResponse](e.T, http.MethodPost, e.PracticeURL("/engagements/"+engagementID+"/offers"), http.StatusCreated, e.SignedIn, reqtest.JSON(req)).OfferID
}

func (e *env) available(engagementID string, d fixture.StaffRecord) string {
	e.T.Helper()
	id := e.offerTo(engagementID, d, offer.GetsWorkFamilyPick)
	e.act(e.As(d), http.MethodPost, id, "available", map[string]any{})
	e.act(e.SignedIn, http.MethodPut, id, "shown", offer.ShownRequest{Shown: true})
	return id
}

func (e *env) act(who reqtest.Option, method, offerID, action string, body any) {
	e.T.Helper()
	resp := reqtest.Do(e.T, method, e.PracticeURL("/offers/"+offerID+"/"+action), who, reqtest.JSON(body), reqtest.Header("X-Confirmed", "true"))
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= http.StatusBadRequest {
		e.T.Fatalf("%s = %d: %s", action, resp.StatusCode, reqtest.ReadBody(e.T, resp))
	}
}

// jscpd:ignore-end

func (e *env) picks(offerID string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.URL("/api/portal/engagements/"+e.Engagement.ID+"/doula-pick"), http.StatusNoContent, e.AsClient, reqtest.JSON(doulapick.Request{ID: offerID}))
}

func (e *env) dropsOut(d fixture.StaffRecord, offerID string) {
	e.T.Helper()
	e.act(e.As(d), http.MethodPost, offerID, "decline", map[string]any{})
}

func (e *env) ownerDoes(offerID, action string) {
	e.T.Helper()
	e.act(e.SignedIn, http.MethodPost, offerID, action, map[string]any{})
}

func (e *env) putOn(at string) {
	e.T.Helper()
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, attached_at) VALUES ($1, $2, 'granted', $3, `+at+`)`,
		e.Engagement.ID, e.imani.ID, e.Staff.ID)
}

func (e *env) outcome(outcome string) {
	e.T.Helper()
	e.Exec(`UPDATE engagements SET birth_outcome = $2::birth_outcome, pregnancy_ended_on = current_date WHERE id = $1`, e.Engagement.ID, outcome)
}

func (e *env) dayPasses() {
	e.T.Helper()
	e.Exec(`UPDATE family_picks SET opened_at = opened_at - interval '30 days', runs_out_at = now() - interval '1 hour'`)
	e.Exec(`UPDATE engagement_offers SET offered_at = offered_at - interval '29 days', available_at = available_at - interval '28 days', expires_at = now() - interval '1 hour'
	         WHERE state IN ('offered', 'available')`)
}

func (e *env) waiting(who reqtest.Option) []familypick.Waiting {
	e.T.Helper()
	return reqtest.Expect[offer.FamilyPicksWaitingResponse](e.T, http.MethodGet, e.PracticeURL("/family-picks-waiting"), http.StatusOK, who).Items
}

// lines is the Overview's rows, each as what needs somebody and the Doula.
func (e *env) lines() []string {
	e.T.Helper()
	lines := []string{}
	for _, w := range e.waiting(e.SignedIn) {
		lines = append(lines, strings.TrimSpace(string(w.State)+" "+w.DoulaName))
	}
	return lines
}

func TestList_SaysWhyAPickNeedsSomebody(t *testing.T) {
	for name, tc := range map[string]struct {
		act  func(e *env)
		want []string
	}{
		"the family has not picked":          {func(*env) {}, []string{}},
		"the family picked":                  {func(e *env) { e.picks(e.lenaOffer) }, []string{lenaPicked}},
		"the family changed the pick":        {func(e *env) { e.picks(e.lenaOffer); e.picks(e.imaniOffer) }, []string{"picked Imani Brooks"}},
		"the picked Doula dropped out":       {func(e *env) { e.picks(e.lenaOffer); e.dropsOut(e.lena, e.lenaOffer) }, []string{"not_available Lena Vasquez"}},
		"another Doula dropped out":          {func(e *env) { e.picks(e.lenaOffer); e.dropsOut(e.imani, e.imaniOffer) }, []string{lenaPicked}},
		"the Practice took the Offer back":   {func(e *env) { e.picks(e.lenaOffer); e.ownerDoes(e.lenaOffer, "withdraw") }, []string{"not_available Lena Vasquez"}},
		"the family picked again":            {func(e *env) { e.picks(e.lenaOffer); e.dropsOut(e.lena, e.lenaOffer); e.picks(e.imaniOffer) }, []string{"picked Imani Brooks"}},
		"the pick is booked":                 {func(e *env) { e.picks(e.lenaOffer); e.ownerDoes(e.lenaOffer, "book") }, []string{}},
		"somebody else is booked":            {func(e *env) { e.picks(e.lenaOffer); e.ownerDoes(e.imaniOffer, "book") }, []string{}},
		"a Doula was put on after the pick":  {func(e *env) { e.picks(e.lenaOffer); e.putOn("clock_timestamp()") }, []string{}},
		"a Doula was on before the pick":     {func(e *env) { e.putOn("clock_timestamp()"); e.picks(e.lenaOffer) }, []string{lenaPicked}},
		"the pregnancy ended in a loss":      {func(e *env) { e.picks(e.lenaOffer); e.outcome("loss") }, []string{}},
		"a loss after the Doula dropped out": {func(e *env) { e.picks(e.lenaOffer); e.dropsOut(e.lena, e.lenaOffer); e.outcome("loss") }, []string{}},
		"a loss after the day passed":        {func(e *env) { e.picks(e.lenaOffer); e.dayPasses(); e.outcome("loss") }, []string{}},
		"how the pregnancy ended is unknown": {func(e *env) { e.picks(e.lenaOffer); e.outcome("unknown") }, []string{}},
		"the baby is born":                   {func(e *env) { e.picks(e.lenaOffer); e.outcome("live_birth") }, []string{lenaPicked}},
		"the day passed with a pick":         {func(e *env) { e.picks(e.lenaOffer); e.dayPasses() }, []string{"day_passed Lena Vasquez"}},
		"the day passed with no pick":        {func(e *env) { e.dayPasses() }, []string{"day_passed"}},
		"the pick waits on a new yes": {func(e *env) {
			e.picks(e.lenaOffer)
			e.Exec(`UPDATE engagement_offers SET state = 'offered', available_at = NULL WHERE id = $1`, e.lenaOffer)
		}, []string{}},
		"the Client is erased": {func(e *env) { e.picks(e.lenaOffer); fixture.EraseClient(e.T, e.DB, e.Engagement.Client.ID) }, []string{}},
		"the work goes to the first yes instead": {func(e *env) {
			e.picks(e.lenaOffer)
			e.ownerDoes(e.lenaOffer, "withdraw")
			e.ownerDoes(e.imaniOffer, "withdraw")
			e.offerTo(e.Engagement.ID, e.imani, offer.GetsWorkFirstYes)
		}, []string{}},
		"the care ended": {func(e *env) {
			e.picks(e.lenaOffer)
			e.outcome("live_birth")
			e.Exec(`UPDATE engagements SET status = 'completed', ending_reason = 'care_complete' WHERE id = $1`, e.Engagement.ID)
		}, []string{}},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			tc.act(e)
			if got := e.lines(); !slices.Equal(got, tc.want) {
				t.Fatalf("the Overview says %q, want %q", got, tc.want)
			}
		})
	}
}

func TestList_NamesTheClientAndTheWork(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE engagements SET kind = 'birth', due_date = '2027-06-01' WHERE id = $1`, e.Engagement.ID)
	e.picks(e.lenaOffer)

	for name, who := range map[string]reqtest.Option{"the Owner": e.SignedIn, "an Admin": e.As(e.admin)} {
		got := e.waiting(who)
		if len(got) != 1 {
			t.Fatalf("%s reads %+v, want one row", name, got)
		}
		if w := got[0]; w.ClientName != "Camille Boyd" || w.ClientID != e.Engagement.Client.ID || w.EngagementID != e.Engagement.ID ||
			w.Kind != "birth" || w.DueDate != "2027-06-01" || w.OfferID != e.lenaOffer || w.FamilyDecidesBy == "" {
			t.Fatalf("%s reads %+v", name, w)
		}
	}
	e.outcome("live_birth")
	if got := e.waiting(e.SignedIn); got[0].DueDate != "" {
		t.Fatalf("due date = %q once the baby is born, want none", got[0].DueDate)
	}
}

func TestList_AClientWithTwoPicksIsOneRowForTheMorePressing(t *testing.T) {
	e := newEnv(t)
	e.picks(e.lenaOffer)
	postpartum := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO engagements (client_id, practice_id, kind, status) VALUES ($1, $2, 'postpartum', 'active') RETURNING id`, e.Engagement.Client.ID, e.Practice.ID)
	second := e.available(postpartum, e.lena)
	e.Exec(`UPDATE family_picks SET picked_offer_id = $1, picked_at = now() WHERE engagement_id = $2`, second, postpartum)
	e.dropsOut(e.lena, second)

	got := e.waiting(e.SignedIn)

	if len(got) != 1 || got[0].EngagementID != postpartum || got[0].State != familypick.StateNotAvailable || got[0].OfferID != "" {
		t.Fatalf("rows = %+v, want the one Doula who dropped out", got)
	}
}

func TestList_IsTheOwnersAndAdminsOfThatPracticeAlone(t *testing.T) {
	e := newEnv(t)
	e.picks(e.lenaOffer)
	testdb.SeedStaffAtNewPractice(t, e.DB, "uid-elsewhere", []string{"owner"}, "employee")
	for name, who := range map[string]reqtest.Option{
		"the Doula who was picked": e.As(e.lena), "another Doula": e.As(e.imani), "the Client": e.AsClient,
		"an Owner elsewhere": reqtest.Session(authntest.SeedSession(t, e.DB.App, "uid-elsewhere")),
	} {
		resp := reqtest.Get(t, e.PracticeURL("/family-picks-waiting"), who)
		body := reqtest.ReadBody(t, resp)
		_ = resp.Body.Close()
		if (resp.StatusCode != http.StatusForbidden && resp.StatusCode != http.StatusUnauthorized) || strings.Contains(string(body), "Camille") {
			t.Errorf("%s reads %d: %s", name, resp.StatusCode, body)
		}
	}
}

// jscpd:ignore-start -- the drain every outbox package's test drives its own worker with
func (e *env) drain() []mail.Message {
	e.T.Helper()
	sender := &mail.FakeSender{}
	worker := staffnotice.NewWorker(outbox.Mailer{
		Sender: sender, Now: time.Now, AppBaseURL: appBaseURL,
		From: "DoulaCloud <notifications@mg.example.test>", ReplyTo: "support@mg.example.test",
	})
	srv := httptest.NewServer(outbox.ProcessHandler(e.DB.App, worker, internalauth.FromSecret(workerSecret), outbox.NotificationDoor))
	e.T.Cleanup(srv.Close)
	reqtest.ExpectStatus(e.T, http.MethodPost, srv.URL, http.StatusOK, reqtest.Header("X-Internal-Secret", workerSecret))
	return sender.Sent()
}

// jscpd:ignore-end

// mailed is what is sent once the hold is over, as "address: subject". The
// pick's notices alone: an Offer sent or closed has its own.
func (e *env) mailed() []string {
	e.T.Helper()
	e.Exec(`DELETE FROM staff_notice_outbox WHERE kind <> 'family_pick_waiting'`)
	e.Exec(`UPDATE staff_notice_outbox SET next_attempt_at = next_attempt_at - interval '1 hour' WHERE status = 'pending'`)
	lines := []string{}
	for _, m := range e.drain() {
		lines = append(lines, m.To+": "+m.Subject)
	}
	slices.Sort(lines)
	return lines
}

func (e *env) everyone(subject string, people ...fixture.StaffRecord) []string {
	e.T.Helper()
	lines := []string{}
	for _, p := range people {
		lines = append(lines, testdb.Scalar[string](e.T, e.DB.Admin, `SELECT email FROM staff WHERE id = $1`, p.ID)+": "+subject)
	}
	slices.Sort(lines)
	return lines
}

func TestNotice_TellsTheOwnersAndAdminsWhatIsTrueWhenItIsSent(t *testing.T) {
	owners := func(e *env) []fixture.StaffRecord { return []fixture.StaffRecord{e.Staff, e.admin} }
	for name, tc := range map[string]struct {
		act  func(e *env)
		want func(e *env) []string
	}{
		"the family picked": {func(e *env) { e.picks(e.lenaOffer) }, func(e *env) []string { return e.everyone(pickedMail, owners(e)...) }},
		"the family picked and changed the pick twice": {func(e *env) { e.picks(e.lenaOffer); e.picks(e.imaniOffer); e.picks(e.lenaOffer) },
			func(e *env) []string { return e.everyone(pickedMail, owners(e)...) }},
		"the picked Doula dropped out": {func(e *env) { e.picks(e.lenaOffer); e.dropsOut(e.lena, e.lenaOffer) },
			func(e *env) []string { return e.everyone(lostMail, owners(e)...) }},
		"the family picked again after that": {func(e *env) { e.picks(e.lenaOffer); e.dropsOut(e.lena, e.lenaOffer); e.picks(e.imaniOffer) },
			func(e *env) []string { return e.everyone(pickedMail, owners(e)...) }},
		"a pick just before the day ended": {func(e *env) { e.picks(e.lenaOffer); e.dayPasses() },
			func(e *env) []string { return e.everyone(pickedMail, owners(e)...) }},
		"a Doula nobody picked dropped out":      {func(e *env) { e.dropsOut(e.lena, e.lenaOffer) }, nil},
		"the pick was booked":                    {func(e *env) { e.picks(e.lenaOffer); e.ownerDoes(e.lenaOffer, "book") }, nil},
		"the Practice took it back":              {func(e *env) { e.picks(e.lenaOffer); e.ownerDoes(e.lenaOffer, "withdraw") }, nil},
		"a loss followed the pick":               {func(e *env) { e.picks(e.lenaOffer); e.outcome("loss") }, nil},
		"a loss followed the Doula dropping out": {func(e *env) { e.picks(e.lenaOffer); e.dropsOut(e.lena, e.lenaOffer); e.outcome("loss") }, nil},
		"the Admin lost the role": {func(e *env) {
			e.picks(e.lenaOffer)
			e.Exec(`UPDATE practice_memberships SET roles = '{doula}' WHERE staff_id = $1`, e.admin.ID)
		}, func(e *env) []string { return e.everyone(pickedMail, e.Staff) }},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			tc.act(e)
			want := []string{}
			if tc.want != nil {
				want = tc.want(e)
			}
			if got := e.mailed(); !slices.Equal(got, want) {
				t.Fatalf("mailed %q, want %q", got, want)
			}
		})
	}
}

func TestNotice_WaitsAndThenTellsOfTheNextChangeToo(t *testing.T) {
	e := newEnv(t)
	e.picks(e.lenaOffer)
	e.Exec(`DELETE FROM staff_notice_outbox WHERE kind <> 'family_pick_waiting'`)
	if sent := e.drain(); len(sent) != 0 {
		t.Fatalf("sent %d mails before the wait was over", len(sent))
	}
	if got := e.mailed(); len(got) != 2 {
		t.Fatalf("mailed %q, want the Owner and the Admin", got)
	}
	e.dropsOut(e.lena, e.lenaOffer)
	if got, want := e.mailed(), e.everyone(lostMail, e.Staff, e.admin); !slices.Equal(got, want) {
		t.Fatalf("mailed %q, want %q", got, want)
	}
}

func TestNotice_AnOwnerWhoIsThePickedDoula(t *testing.T) {
	picked := newEnv(t, fixture.Owner())
	picked.picks(picked.lenaOffer)
	if got, want := picked.mailed(), picked.everyone(pickedMail, picked.Staff, picked.admin, picked.lena); !slices.Equal(got, want) {
		t.Fatalf("the family picked: mailed %q, want %q", got, want)
	}
	picked.dropsOut(picked.lena, picked.lenaOffer)
	if got, want := picked.mailed(), picked.everyone(lostMail, picked.Staff, picked.admin); !slices.Equal(got, want) {
		t.Fatalf("their own dropping out: mailed %q, want %q", got, want)
	}

	atOnce := newEnv(t, fixture.Owner())
	atOnce.picks(atOnce.lenaOffer)
	atOnce.dropsOut(atOnce.lena, atOnce.lenaOffer)
	if got, want := atOnce.mailed(), atOnce.everyone(lostMail, atOnce.Staff, atOnce.admin); !slices.Equal(got, want) {
		t.Fatalf("dropping out before the first notice went: mailed %q, want %q", got, want)
	}
}

func TestNotice_AnOwnerAloneIsNotToldOfTheirOwnAct(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	e.picks(e.lenaOffer)
	e.mailed()
	e.Exec(`UPDATE practice_memberships SET roles = '{doula}' WHERE staff_id IN ($1, $2)`, e.Staff.ID, e.admin.ID)

	e.dropsOut(e.lena, e.lenaOffer)

	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM staff_notice_outbox WHERE kind = 'family_pick_waiting' AND status = 'pending'`); n != 0 {
		t.Fatalf("%d notices queued about the only Owner's own act", n)
	}
	if got := e.waiting(e.As(e.lena)); len(got) != 1 || got[0].State != familypick.StateNotAvailable {
		t.Fatalf("the Overview reads %+v, want the pick that needs somebody", got)
	}
}
