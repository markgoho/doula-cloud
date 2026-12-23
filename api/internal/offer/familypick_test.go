package offer_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/clock"
	fixtures "doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/testdb"
)

const (
	stateAvailable  = "available"
	stateSuperseded = "superseded"
	stateAccepted   = "accepted"
)

// pickFixture is work that goes to the Doula the family picks, offered to two
// Doulas.
type pickFixture struct {
	fixture
	decidesBy             string
	lenaOffer, imaniOffer string
	imaniID               string
	imaniSession          string
}

func dayFromNow(days int) string {
	return time.Now().AddDate(0, 0, days).Format(time.DateOnly)
}

func pickBody(staffID, decidesBy string) offer.CreateRequest {
	body := offerBody(staffID, 45000)
	body.GetsWork, body.FamilyDecidesBy = offer.GetsWorkFamilyPick, decidesBy
	return body
}

func newPickFixture(t *testing.T) pickFixture {
	t.Helper()
	f := pickFixture{fixture: newFixture(t), decidesBy: dayFromNow(4)}
	f.imaniID = testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-imani", []string{doulaRole}, contractorType)
	f.imaniSession = seedSessionFor(t, f.db, "uid-imani")
	f.lenaOffer = f.makeOffer(t, pickBody(f.doulaID, f.decidesBy))
	second := offerBody(f.imaniID, 52000)
	second.GetsWork = ""
	f.imaniOffer = f.makeOffer(t, second)
	return f
}

func (f fixture) act(t *testing.T, session, offerID, action string, want int) response {
	t.Helper()
	resp := do(t, http.MethodPost, f.offerURL(offerID, action), session, nil)
	expectStatus(t, resp, want)
	return resp
}

func (f fixture) show(t *testing.T, offerID string, shown bool, want int) response {
	t.Helper()
	resp := do(t, http.MethodPut, f.offerURL(offerID, "shown"), f.ownerSession, offer.ShownRequest{Shown: shown})
	expectStatus(t, resp, want)
	return resp
}

func (f fixture) met(t *testing.T, offerID, day string, want int) response {
	t.Helper()
	resp := do(t, http.MethodPut, f.offerURL(offerID, "family-met"), f.ownerSession, offer.FamilyMetRequest{FamilyMetOn: day})
	expectStatus(t, resp, want)
	return resp
}

func (f fixture) newDay(t *testing.T, day string) response {
	t.Helper()
	return do(t, http.MethodPost, f.srv+"/api/practices/"+f.practiceID+"/engagements/"+f.engagementID+"/family-pick/new-day",
		f.ownerSession, offer.NewDayRequest{FamilyDecidesBy: day})
}

func (f fixture) offers(t *testing.T) offer.EngagementOffersResponse {
	t.Helper()
	var got offer.EngagementOffersResponse
	decode(t, do(t, http.MethodGet, f.offersURL(), f.ownerSession, nil), http.StatusOK, &got)
	return got
}

func (f fixture) summary(t *testing.T, offerID string) offer.Summary {
	t.Helper()
	for _, s := range f.offers(t).Items {
		if s.OfferID == offerID {
			return s
		}
	}
	t.Fatalf("no Offer %s on the Engagement", offerID)
	return offer.Summary{}
}

func (f fixture) requireRefusal(t *testing.T, resp response, message string) {
	t.Helper()
	expectStatus(t, resp, http.StatusConflict)
	if got := decodeRefusal(t, resp); got.Message != message {
		t.Fatalf("refusal = %q, want %q", got.Message, message)
	}
}

func (f fixture) requireFieldRefusal(t *testing.T, resp response, want int, field, message string) {
	t.Helper()
	expectStatus(t, resp, want)
	if got := decodeRefusal(t, resp); got.Details[field] != message {
		t.Fatalf("details = %v, want %s: %q", got.Details, field, message)
	}
}

func (f pickFixture) familyPicks(t *testing.T, offerID string) {
	t.Helper()
	f.exec(t, `UPDATE family_picks SET picked_offer_id = $1, picked_at = now()
	            WHERE id = (SELECT family_pick_id FROM engagement_offers WHERE id = $1)`, offerID)
}

// theDayPasses serves f from an hour after the family's day has ended.
func (f pickFixture) theDayPasses(t *testing.T) pickFixture {
	t.Helper()
	at := testdb.Scalar[time.Time](t, f.db.Admin, `SELECT max(runs_out_at) FROM family_picks WHERE engagement_id = $1`, f.engagementID).Add(time.Hour)
	f.fixture = atClock(t, f.fixture, at)
	f.imaniSession = authntest.SeedSessionAt(t, f.db.App, "uid-imani", at)
	return f
}

func (f fixture) attachments(t *testing.T) int {
	t.Helper()
	return testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM engagement_attachments WHERE engagement_id = $1 AND ended_at IS NULL`, f.engagementID)
}

func (f fixture) recorded(t *testing.T, action string) int {
	t.Helper()
	return testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM activity WHERE subject_id = $1 AND action = $2`, f.engagementID, action)
}

func (f fixture) told(t *testing.T, kind, staffID string) int {
	t.Helper()
	return testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM staff_notice_outbox WHERE kind = $1::staff_notice_kind AND recipient_staff_id = $2`, kind, staffID)
}

func TestCreateHandler_AsksWhoGetsTheWorkOnce(t *testing.T) {
	f := newFixture(t)
	send := func(getsWork offer.GetsWork, day string) response {
		body := offerBody(f.doulaID, 45000)
		body.GetsWork, body.FamilyDecidesBy = getsWork, day
		return do(t, http.MethodPost, f.offersURL(), f.ownerSession, body)
	}
	f.requireFieldRefusal(t, send("", ""), http.StatusBadRequest, "getsWork", offer.MsgSelectGetsWork)
	f.requireFieldRefusal(t, send("the_best", ""), http.StatusBadRequest, "getsWork", offer.MsgSelectGetsWork)
	f.requireFieldRefusal(t, send(offer.GetsWorkFamilyPick, ""), http.StatusBadRequest, "familyDecidesBy", offer.MsgEnterDecidesBy)
	f.requireFieldRefusal(t, send(offer.GetsWorkFamilyPick, dayFromNow(-3)), http.StatusBadRequest, "familyDecidesBy", offer.MsgDecidesByPassed)
	if got := f.offers(t); got.GetsWork != "" || got.FamilyPick != nil || len(got.Items) != 0 {
		t.Fatalf("offers = %+v after four refusals, want none and no answer", got)
	}

	day := dayFromNow(3)
	expectStatus(t, send(offer.GetsWorkFamilyPick, day), http.StatusCreated)
	if got := f.offers(t); got.GetsWork != offer.GetsWorkFamilyPick || got.FamilyPick == nil || got.FamilyPick.FamilyDecidesBy != day || got.FamilyPick.DayPassed {
		t.Fatalf("offers = %+v, want the family's pick by %s", got, day)
	}
	f.requireFieldRefusal(t, send(offer.GetsWorkFirstYes, ""), http.StatusConflict, "getsWork", offer.MsgAlreadyFamilyPick)
	f.requireFieldRefusal(t, send(offer.GetsWorkFamilyPick, dayFromNow(5)), http.StatusConflict, "familyDecidesBy", offer.MsgOtherDay)
	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM family_picks`); n != 1 {
		t.Fatalf("family_picks = %d, want 1", n)
	}
}

func TestCreateHandler_AnOfferToTheFirstYesSettlesTheAnswer(t *testing.T) {
	f := newFixture(t)
	f.makeOffer(t, offerBody(f.doulaID, 45000))
	other := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-imani", []string{doulaRole}, contractorType)

	f.requireFieldRefusal(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession, pickBody(other, dayFromNow(3))),
		http.StatusConflict, "getsWork", offer.MsgAlreadyFirstYes)

	if got := f.offers(t); got.GetsWork != offer.GetsWorkFirstYes || got.FamilyPick != nil {
		t.Fatalf("offers = %+v, want the first yes", got)
	}
}

func TestCreateHandler_ADifferentAnswerMintsNoInvitation(t *testing.T) {
	f := newFixture(t)
	f.makeOffer(t, offerBody(f.doulaID, 45000))
	fee := int64(45000)
	body := emailOfferBody(testAddress, &fee)
	body.GetsWork, body.FamilyDecidesBy = offer.GetsWorkFamilyPick, dayFromNow(3)

	expectStatus(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession, body), http.StatusConflict)

	if _, invitations, _ := offerRowCounts(t, f.db, f.engagementID, testAddress); invitations != 0 {
		t.Fatalf("invitations = %d after a refusal, want 0", invitations)
	}
}

func TestCreateHandler_AnOfferStopsAtTheFamilysDayWhenThatIsSooner(t *testing.T) {
	f := newPickFixture(t)
	runsOut := testdb.Scalar[time.Time](t, f.db.Admin, `SELECT runs_out_at FROM family_picks`)
	if got := testdb.Scalar[time.Time](t, f.db.Admin, `SELECT expires_at FROM engagement_offers WHERE id = $1`, f.lenaOffer); !got.Equal(runsOut) {
		t.Fatalf("expires_at = %v, want the end of the family's day %v", got, runsOut)
	}

	g := newFixture(t)
	later := g.makeOffer(t, pickBody(g.doulaID, dayFromNow(20)))
	sentAt := testdb.Scalar[time.Time](t, g.db.Admin, `SELECT offered_at FROM engagement_offers WHERE id = $1`, later)
	if got := testdb.Scalar[time.Time](t, g.db.Admin, `SELECT expires_at FROM engagement_offers WHERE id = $1`, later); !got.Equal(sentAt.Add(offer.Lifetime)) {
		t.Fatalf("expires_at = %v, want seven days after %v", got, sentAt)
	}
	g.act(t, g.doulaSession, later, stateAvailable, http.StatusOK)
	runsOut = testdb.Scalar[time.Time](t, g.db.Admin, `SELECT runs_out_at FROM family_picks`)
	if got := testdb.Scalar[time.Time](t, g.db.Admin, `SELECT expires_at FROM engagement_offers WHERE id = $1`, later); !got.Equal(runsOut) {
		t.Fatalf("a yes holds until %v, want the end of the family's day %v", got, runsOut)
	}
}

func TestAvailableHandler_AttachesNobodyAndOpensNothing(t *testing.T) {
	f := newPickFixture(t)

	var got offer.DecisionResponse
	decode(t, f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK), http.StatusOK, &got)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)

	if got.State != offer.StateAvailable || got.ClientName != "" || got.EngagementID != "" {
		t.Fatalf("response = %+v, want the state and nothing of the Client", got)
	}
	if n := f.attachments(t); n != 0 {
		t.Fatalf("attachments = %d after a yes, want 0", n)
	}
	if n := f.recorded(t, "offer_available"); n != 1 {
		t.Fatalf("offer_available recorded %d times, want 1", n)
	}
	expectStatus(t, do(t, http.MethodGet, f.srv+"/api/practices/"+f.practiceID+"/engagements/"+f.engagementID, f.doulaSession, nil), http.StatusNotFound)
	mine := inbox(t, f.fixture, f.doulaSession)
	if mine.State != offer.StateAvailable || mine.GetsWork != offer.GetsWorkFamilyPick || mine.FamilyDecidesBy != f.decidesBy || mine.AvailableOn == "" {
		t.Fatalf("inbox = %+v, want the yes, who gets the work and the day", mine)
	}
	if mine.EngagementID != "" || mine.ClientArea == "" {
		t.Fatalf("inbox = %+v, want the Offer's own facts and no way into the record", mine)
	}
}

func TestInboxHandler_DoesNotTellADoulaTheFamilysChoice(t *testing.T) {
	f := newPickFixture(t)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.show(t, f.lenaOffer, true, http.StatusNoContent)
	f.met(t, f.lenaOffer, dayFromNow(-2), http.StatusNoContent)
	f.familyPicks(t, f.lenaOffer)

	if got := inbox(t, f.fixture, f.doulaSession); got.IsFamilyPick || got.IsShown || got.FamilyMetOn != "" {
		t.Fatalf("inbox = %+v, want nothing of the family's choice", got)
	}
	if got := f.summary(t, f.lenaOffer); !got.IsFamilyPick || !got.IsShown || got.FamilyMetOn != dayFromNow(-2) {
		t.Fatalf("Staff's row = %+v, want the pick, shown, and the day met", got)
	}
}

func TestSayYes_EachKindOfOfferRefusesTheOthersAnswer(t *testing.T) {
	f := newPickFixture(t)
	f.requireRefusal(t, f.act(t, f.doulaSession, f.lenaOffer, "accept", http.StatusConflict), offer.MsgFamilyPicks)
	f.act(t, f.imaniSession, f.lenaOffer, stateAvailable, http.StatusNotFound)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.doulaSession, f.lenaOffer, "accept", http.StatusConflict)
	if n := f.attachments(t); n != 0 {
		t.Fatalf("attachments = %d, want 0", n)
	}

	g := newFixture(t)
	first := g.makeOffer(t, offerBody(g.doulaID, 45000))
	g.requireRefusal(t, g.act(t, g.doulaSession, first, stateAvailable, http.StatusConflict), offer.MsgFirstYes)
}

func TestAvailableHandler_NeedsTheDoulaRole(t *testing.T) {
	f := newPickFixture(t)
	f.exec(t, `UPDATE practice_memberships SET roles = '{admin}' WHERE staff_id = $1`, f.doulaID)

	if got := decodeRefusal(t, f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusConflict)); got.Code != apierr.CodeDoulaRoleRequired {
		t.Fatalf("refusal = %+v, want %s", got, apierr.CodeDoulaRoleRequired)
	}
}

func TestDeclineHandler_TakesAYesBackUntilSomebodyIsBooked(t *testing.T) {
	f := newPickFixture(t)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.doulaSession, f.lenaOffer, "decline", http.StatusOK)

	if got := f.summary(t, f.lenaOffer); got.State != offer.StateDeclined || got.AvailableOn == "" {
		t.Fatalf("row = %+v, want a yes taken back", got)
	}
	if f.recorded(t, "offer_no_longer_available") != 1 || f.recorded(t, "offer_declined") != 0 {
		t.Fatal("want the yes taken back recorded, and no decline")
	}
	f.requireRefusal(t, f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusConflict),
		"This Doula is not available, so you cannot book this Doula.")

	f.act(t, f.imaniSession, f.imaniOffer, stateAvailable, http.StatusOK)
	f.act(t, f.ownerSession, f.imaniOffer, "book", http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, "decline", http.StatusConflict)
}

func TestBookHandler_AttachesTheDoulaOnWhatTheySaidYesTo(t *testing.T) {
	f := newPickFixture(t)
	fee := int64(39000)
	emailed := f.makeOffer(t, func() offer.CreateRequest {
		body := emailOfferBody(testAddress, &fee)
		body.GetsWork = ""
		return body
	}())
	sender := &mail.FakeSender{}
	expectStatus(t, runWorker(t, f.db, newWorker(sender, time.Now())), http.StatusOK)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, stateAvailable, http.StatusOK)
	f.familyPicks(t, f.imaniOffer)

	var got offer.DecisionResponse
	decode(t, f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusOK), http.StatusOK, &got)

	if got.State != offer.StateAccepted || got.EngagementID != f.engagementID {
		t.Fatalf("response = %+v, want the Offer accepted", got)
	}
	a, found := readAttachment(t, f.fixture, f.doulaID)
	if !found || a.ended || a.origin != "granted" || a.fee == nil || *a.fee != 45000 || a.terms == nil {
		t.Fatalf("attachment = %+v (found %v), want the fee and terms on the Offer", a, found)
	}
	if n := f.attachments(t); n != 1 {
		t.Fatalf("attachments = %d, want 1", n)
	}
	for _, closed := range []string{f.imaniOffer, emailed} {
		f.requireState(t, closed, stateSuperseded)
	}
	if f.told(t, "put_on_engagement", f.doulaID) != 1 || f.told(t, "offer_closed", f.imaniID) != 1 || f.told(t, "offer_closed", f.doulaID) != 0 {
		t.Fatal("want the booked Doula told of the work, and the other told it has gone")
	}
	if diff := testdb.Scalar[string](t, f.db.Admin, `SELECT diff::text FROM activity WHERE subject_id = $1 AND action = 'offer_booked'`, f.engagementID); !strings.Contains(diff, f.doulaID) || !strings.Contains(diff, `"familyPick": false`) {
		t.Fatalf("diff = %s, want the Doula, and that the family had picked somebody else", diff)
	}

	before := len(sender.Sent())
	expectStatus(t, runWorker(t, f.db, newWorker(sender, time.Now().Add(time.Minute))), http.StatusOK)
	sent := sender.Sent()[before:]
	if len(sent) != 1 || sent[0].To != testAddress || !strings.Contains(sent[0].Text, "has gone to someone else") {
		t.Fatalf("sent = %+v, want the one mail to the address that never joined", sent)
	}
	for _, named := range []string{"http", "Test Practice", testClientArea, "uid-doula"} {
		if strings.Contains(sent[0].Subject+sent[0].Text, named) {
			t.Fatalf("mail carries %q: %q", named, sent[0].Text)
		}
	}
	f.requireRefusal(t, f.act(t, f.ownerSession, f.imaniOffer, "book", http.StatusConflict),
		"This work has gone to someone else, so you cannot book this Doula.")
}

func TestBookHandler_ABookingBeforeTheOfferMailWentMailsNobody(t *testing.T) {
	f := newPickFixture(t)
	fee := int64(39000)
	body := emailOfferBody(testAddress, &fee)
	body.GetsWork = ""
	f.makeOffer(t, body)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusOK)
	sender := &mail.FakeSender{}

	expectStatus(t, runWorker(t, f.db, newWorker(sender, time.Now())), http.StatusOK)

	if sent := sender.Sent(); len(sent) != 0 {
		t.Fatalf("sent = %+v to somebody never told of the work", sent)
	}
}

func TestBookHandler_AnOwnerWhoBooksThemselvesIsNotMailed(t *testing.T) {
	f := newPickFixture(t)
	f.exec(t, `UPDATE practice_memberships SET roles = '{owner,doula}' WHERE staff_id = $1`, f.imaniID)
	f.act(t, f.imaniSession, f.imaniOffer, stateAvailable, http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, "book", http.StatusOK)
	if n := f.told(t, "put_on_engagement", f.imaniID); n != 0 {
		t.Fatalf("told %d times of their own act, want 0", n)
	}
}

func TestBookHandler_Refuses(t *testing.T) {
	f := newPickFixture(t)
	missing := "00000000-0000-4000-8000-000000000000"
	f.act(t, f.ownerSession, missing, "book", http.StatusNotFound)
	f.requireRefusal(t, f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusConflict),
		"This Offer is still open, so you cannot book this Doula.")
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)

	elsewhere, _ := testdb.SeedStaffAtNewPractice(t, f.db, "uid-elsewhere", []string{ownerRole}, employeeType)
	outsider := seedSessionFor(t, f.db, "uid-elsewhere")
	for name, url := range map[string]string{
		"their own Practice": f.srv + "/api/practices/" + elsewhere + "/offers/" + f.lenaOffer + "/",
		"this Practice":      f.srv + "/api/practices/" + f.practiceID + "/offers/" + f.lenaOffer + "/",
	} {
		for path, method := range map[string]string{"book": http.MethodPost, "shown": http.MethodPut, "family-met": http.MethodPut} {
			if resp := do(t, method, url+path, outsider, map[string]any{}); resp.status != http.StatusNotFound && resp.status != http.StatusForbidden {
				t.Fatalf("an Owner elsewhere, through %s, %s = %d: %s", name, path, resp.status, resp.body)
			}
		}
	}
	for _, practiceID := range []string{elsewhere, f.practiceID} {
		url := f.srv + "/api/practices/" + practiceID + "/engagements/" + f.engagementID + "/family-pick/new-day"
		if resp := do(t, http.MethodPost, url, outsider, map[string]any{}); resp.status != http.StatusNotFound && resp.status != http.StatusForbidden {
			t.Fatalf("an Owner elsewhere setting a new day through %s = %d: %s", practiceID, resp.status, resp.body)
		}
	}
	f.act(t, f.doulaSession, f.lenaOffer, "book", http.StatusForbidden)
	for _, path := range []string{"shown", "family-met"} {
		expectStatus(t, do(t, http.MethodPut, f.offerURL(f.lenaOffer, path), f.doulaSession, nil), http.StatusForbidden)
	}
	expectStatus(t, do(t, http.MethodPost, f.srv+"/api/practices/"+f.practiceID+"/engagements/"+f.engagementID+"/family-pick/new-day", f.doulaSession, nil), http.StatusForbidden)

	f.exec(t, `UPDATE practice_memberships SET roles = '{admin}' WHERE staff_id = $1`, f.doulaID)
	f.requireRefusal(t, f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusConflict), offer.MsgDoulaRoleGone)
	f.exec(t, `UPDATE practice_memberships SET roles = '{doula}' WHERE staff_id = $1`, f.doulaID)

	fixtures.EraseClient(t, f.db, testdb.Scalar[string](t, f.db.Admin, `SELECT client_id FROM engagements WHERE id = $1`, f.engagementID))
	f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusConflict)
	if n := f.attachments(t); n != 0 {
		t.Fatalf("attachments = %d after every refusal, want 0", n)
	}
}

func TestFamilyPick_AnEndedEngagementBooksNobody(t *testing.T) {
	f := newPickFixture(t)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)

	completeEngagement(t, f.fixture)

	f.requireState(t, f.lenaOffer, stateWithdrawn)
	f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusConflict)
	f.show(t, f.lenaOffer, true, http.StatusConflict)
	expectStatus(t, f.newDay(t, dayFromNow(9)), http.StatusConflict)
	if got := f.offers(t); got.FamilyPick != nil || got.GetsWork != "" {
		t.Fatalf("offers = %+v on an ended Engagement, want nothing to decide", got)
	}
}

func TestShownHandler_ShowsAnAvailableDoulaAndTellsTheClientOnce(t *testing.T) {
	f := newPickFixture(t)
	f.requireRefusal(t, f.show(t, f.lenaOffer, true, http.StatusConflict),
		"This Offer is still open, so you cannot show this Doula to the family.")
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, stateAvailable, http.StatusOK)

	for range 2 {
		f.show(t, f.lenaOffer, true, http.StatusNoContent)
		f.show(t, f.imaniOffer, true, http.StatusNoContent)
	}

	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM doula_pick_notice_outbox WHERE triggered_by_staff_id = $1`, f.ownerID); n != 1 {
		t.Fatalf("notices to the Client = %d, want 1 for the set", n)
	}
	if n := f.recorded(t, "offer_shown_to_family"); n != 2 {
		t.Fatalf("offer_shown_to_family recorded %d times, want once for each Doula", n)
	}

	f.act(t, f.doulaSession, f.lenaOffer, "decline", http.StatusOK)
	f.show(t, f.lenaOffer, false, http.StatusNoContent)
	if f.summary(t, f.lenaOffer).IsShown || f.recorded(t, "offer_hidden_from_family") != 1 {
		t.Fatal("want the Doula hidden, and that recorded")
	}
	f.requireRefusal(t, f.show(t, f.lenaOffer, true, http.StatusConflict),
		"This Doula is not available, so you cannot show this Doula to the family.")
}

func TestShownHandler_AnOfferToTheFirstYesHasNoFamilyToShow(t *testing.T) {
	f := newFixture(t)
	first := f.makeOffer(t, offerBody(f.doulaID, 45000))
	f.requireRefusal(t, f.show(t, first, true, http.StatusConflict), offer.MsgAlreadyFirstYes+".")
}

func TestFamilyPickHandlers_RefuseABodyTheyCannotRead(t *testing.T) {
	f := newPickFixture(t)
	for method, url := range map[string]string{
		http.MethodPut:  f.offerURL(f.lenaOffer, "shown"),
		http.MethodPost: f.srv + "/api/practices/" + f.practiceID + "/engagements/" + f.engagementID + "/family-pick/new-day",
	} {
		expectStatus(t, do(t, method, url, f.ownerSession, "not an object"), http.StatusBadRequest)
	}
	expectStatus(t, do(t, http.MethodPut, f.offerURL(f.lenaOffer, "family-met"), f.ownerSession, "not an object"), http.StatusBadRequest)
}

func TestFamilyMetHandler_RecordsAndChangesTheDate(t *testing.T) {
	f := newPickFixture(t)
	f.met(t, f.lenaOffer, dayFromNow(-2), http.StatusConflict)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)

	f.requireFieldRefusal(t, f.met(t, f.lenaOffer, "", http.StatusBadRequest), http.StatusBadRequest, "familyMetOn", offer.MsgEnterFamilyMetOn)
	f.requireFieldRefusal(t, f.met(t, f.lenaOffer, dayFromNow(3), http.StatusBadRequest), http.StatusBadRequest, "familyMetOn", offer.MsgFamilyMetInFuture)
	for _, day := range []string{dayFromNow(-2), dayFromNow(-2), dayFromNow(-4), ""} {
		f.met(t, f.lenaOffer, day, http.StatusNoContent)
		if got := f.summary(t, f.lenaOffer).FamilyMetOn; got != day {
			t.Fatalf("familyMetOn = %q, want %q", got, day)
		}
	}
	if n := f.recorded(t, "family_met_doula"); n != 3 {
		t.Fatalf("family_met_doula recorded %d times, want one for each change", n)
	}
}

func TestNewDayHandler_AsksEachDoulaAgainOnceTheDayHasPassed(t *testing.T) {
	f := newPickFixture(t)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, stateAvailable, http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, "decline", http.StatusOK)
	f.met(t, f.lenaOffer, dayFromNow(-2), http.StatusNoContent)
	f.show(t, f.lenaOffer, true, http.StatusNoContent)
	f.familyPicks(t, f.lenaOffer)
	f.requireRefusal(t, f.newDay(t, dayFromNow(30)), offer.MsgNoNewDay)

	f = f.theDayPasses(t)

	got := f.offers(t)
	if got.GetsWork != "" || got.FamilyPick == nil || !got.FamilyPick.DayPassed || !got.FamilyPick.CanSetNewDay || got.FamilyPick.FamilyDecidesBy != f.decidesBy {
		t.Fatalf("offers = %+v, want the day passed and a new one to set", got)
	}
	f.act(t, f.ownerSession, f.lenaOffer, "book", http.StatusConflict)
	f.requireFieldRefusal(t, f.newDay(t, f.decidesBy), http.StatusBadRequest, "familyDecidesBy", offer.MsgDecidesByPassed)
	day := dayFromNow(9)
	expectStatus(t, f.newDay(t, day), http.StatusNoContent)
	expectStatus(t, f.newDay(t, day), http.StatusConflict)

	got = f.offers(t)
	if got.GetsWork != offer.GetsWorkFamilyPick || got.FamilyPick == nil || got.FamilyPick.DayPassed || got.FamilyPick.FamilyDecidesBy != day {
		t.Fatalf("offers = %+v, want the new day", got)
	}
	var again []offer.Summary
	for _, s := range got.Items {
		if s.State == offer.StateOffered {
			again = append(again, s)
		}
	}
	if len(again) != 1 || again[0].TargetStaffID != f.doulaID {
		t.Fatalf("asked again = %+v, want the Doula who had not dropped out", again)
	}
	if s := again[0]; !s.IsFamilyPick || !s.IsShown || s.FamilyMetOn != dayFromNow(-2) || s.AvailableOn != "" || *s.AmountCents != 45000 {
		t.Fatalf("asked again = %+v, want the same fee, what the family knows, and no yes yet", s)
	}
	f.requireState(t, f.lenaOffer, stateExpired)
	if f.told(t, "offer_received", f.doulaID) != 2 || f.recorded(t, "family_pick_new_day") != 1 || f.recorded(t, "offer_sent") != 3 {
		t.Fatal("want the Doula told again, the new day recorded, and the Offer")
	}

	f.act(t, f.doulaSession, again[0].OfferID, stateAvailable, http.StatusOK)
	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM doula_pick_notice_outbox`); n != 2 {
		t.Fatalf("notices to the Client = %d, want one for each set", n)
	}
	f.act(t, f.ownerSession, again[0].OfferID, "book", http.StatusOK)
}

func TestNewDayHandler_WithNobodyToAskAgainTheFormAsksAfresh(t *testing.T) {
	f := newPickFixture(t)
	f.act(t, f.doulaSession, f.lenaOffer, "decline", http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, "decline", http.StatusOK)
	if got := f.offers(t); got.FamilyPick != nil {
		t.Fatalf("familyPick = %+v with nobody asked and the day to come, want none", got.FamilyPick)
	}

	f = f.theDayPasses(t)

	if got := f.offers(t); got.FamilyPick == nil || !got.FamilyPick.DayPassed || got.FamilyPick.CanSetNewDay {
		t.Fatalf("familyPick = %+v, want the day passed and nobody to ask again", got.FamilyPick)
	}
	expectStatus(t, f.newDay(t, dayFromNow(9)), http.StatusConflict)
	f.makeOffer(t, offerBody(f.doulaID, 45000))
	if got := f.offers(t); got.GetsWork != offer.GetsWorkFirstYes || got.FamilyPick != nil {
		t.Fatalf("offers = %+v, want the fresh answer and no passed day", got)
	}
}

func TestReadHandler_SaysWhoGetsTheWork(t *testing.T) {
	f := newPickFixture(t)
	fee := int64(39000)
	body := emailOfferBody(testAddress, &fee)
	body.GetsWork = ""
	offerID := f.makeOffer(t, body)
	token, code := outboxCredentials(t, f.db, offerID)

	var got offer.PreAccountOffer
	decode(t, f.read(t, offerID, token, code), http.StatusOK, &got)
	if got.GetsWork != offer.GetsWorkFamilyPick || got.FamilyDecidesBy != f.decidesBy {
		t.Fatalf("offer = %+v, want who gets the work and the day", got)
	}

	g := newFixture(t)
	offerID, token, code = seedEmailOffer(t, g)
	got = offer.PreAccountOffer{}
	decode(t, g.read(t, offerID, token, code), http.StatusOK, &got)
	if got.GetsWork != offer.GetsWorkFirstYes || got.FamilyDecidesBy != "" {
		t.Fatalf("offer = %+v, want the first yes and no day", got)
	}
}

const holdEngagement = `SELECT 1 FROM engagements WHERE id = $1 FOR UPDATE`

func TestBookHandler_TwoPeopleBookingAtOnceBookOne(t *testing.T) {
	f := newPickFixture(t)
	testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin", []string{adminRole}, employeeType)
	admin := seedSessionFor(t, f.db, "uid-admin")
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, stateAvailable, http.StatusOK)

	got := f.inTurn(t, holdEngagement, f.engagementID,
		func() response { return do(t, http.MethodPost, f.offerURL(f.lenaOffer, "book"), f.ownerSession, nil) },
		func() response { return do(t, http.MethodPost, f.offerURL(f.imaniOffer, "book"), admin, nil) })

	requireStatuses(t, got, http.StatusOK, http.StatusConflict)
	f.requireState(t, f.lenaOffer, stateAccepted)
	f.requireState(t, f.imaniOffer, stateSuperseded)
	if n := f.attachments(t); n != 1 {
		t.Fatalf("attachments = %d, want 1", n)
	}
}

func TestBookHandler_ADoulaWithdrawingAsTheyAreBooked(t *testing.T) {
	for _, bookedFirst := range []bool{true, false} {
		f := newPickFixture(t)
		f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
		acts := []func() response{
			func() response { return do(t, http.MethodPost, f.offerURL(f.lenaOffer, "book"), f.ownerSession, nil) },
			func() response {
				return do(t, http.MethodPost, f.offerURL(f.lenaOffer, "decline"), f.doulaSession, nil)
			},
		}
		state, attached := stateAccepted, 1
		if !bookedFirst {
			slices.Reverse(acts)
			state, attached = stateDeclined, 0
		}

		requireStatuses(t, f.inTurn(t, holdEngagement, f.engagementID, acts...), http.StatusOK, http.StatusConflict)

		f.requireState(t, f.lenaOffer, state)
		if n := f.attachments(t); n != attached {
			t.Fatalf("booked first %t: attachments = %d, want %d", bookedFirst, n, attached)
		}
	}
}

func TestCreateHandler_TwoFirstOffersAtOnceShareOneAnswer(t *testing.T) {
	f := newFixture(t)
	other := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-imani", []string{doulaRole}, contractorType)

	got := f.inTurn(t, holdEngagement, f.engagementID,
		f.offerTo(t, offerBody(f.doulaID, 45000)),
		f.offerTo(t, pickBody(other, dayFromNow(4))))

	requireStatuses(t, got, http.StatusCreated, http.StatusConflict)
	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM engagement_offers`); n != 1 {
		t.Fatalf("Offers = %d, want 1", n)
	}
}

func (f fixture) completing(t *testing.T) func() response {
	return func() response {
		return do(t, http.MethodPatch, f.srv+"/api/practices/"+f.practiceID+"/engagements/"+f.engagementID+"/status", f.ownerSession, completeStatusBody)
	}
}

func TestCreateHandler_TheEngagementEndingFirstRefusesTheOffer(t *testing.T) {
	f := newFixture(t)
	testdb.SeedBirthOutcome(t, f.db, f.engagementID)
	got := f.inTurn(t, holdEngagement, f.engagementID,
		f.completing(t),
		f.offerTo(t, offerBody(f.doulaID, 45000)))
	requireStatuses(t, got, http.StatusOK, http.StatusConflict)
}

func TestNewDayHandler_TheEngagementEndingFirstRefusesTheDay(t *testing.T) {
	f := newPickFixture(t)
	testdb.SeedBirthOutcome(t, f.db, f.engagementID)
	got := f.inTurn(t, holdEngagement, f.engagementID,
		f.completing(t),
		func() response { return f.newDay(t, dayFromNow(9)) })
	requireStatuses(t, got, http.StatusOK, http.StatusConflict)
}

func TestNewDayHandler_RefusesAnErasedClient(t *testing.T) {
	f := newPickFixture(t)
	fixtures.EraseClient(t, f.db, testdb.Scalar[string](t, f.db.Admin, `SELECT client_id FROM engagements WHERE id = $1`, f.engagementID))
	expectStatus(t, f.newDay(t, dayFromNow(9)), http.StatusConflict)
}

func TestNewDayHandler_RefusesAnEngagementThatIsNotHere(t *testing.T) {
	f := newFixture(t)
	f.engagementID = "00000000-0000-4000-8000-000000000000"
	expectStatus(t, f.newDay(t, dayFromNow(3)), http.StatusNotFound)
}

func TestFamilyPick_TheDayIsThePracticesAndLastsToItsEnd(t *testing.T) {
	f := newFixture(t)
	const zone = "Pacific/Honolulu"
	testdb.SetPracticeTimezone(t, f.db, f.practiceID, zone)
	where, err := time.LoadLocation(zone)
	if err != nil {
		t.Fatalf("load %s: %v", zone, err)
	}
	today := practicetimezone.DayOf(clock.Now(t.Context()), where)
	f.makeOffer(t, pickBody(f.doulaID, string(today)))
	if got, want := testdb.Scalar[time.Time](t, f.db.Admin, `SELECT runs_out_at FROM family_picks`), today.AddDays(1).Start(where); !got.Equal(want) {
		t.Fatalf("runs_out_at = %v, want %v", got, want)
	}
}

func (f fixture) picksWaitingURL() string {
	return f.srv + "/api/practices/" + f.practiceID + "/family-picks-waiting"
}

func TestDeclineHandler_TellsTheOwnersAndAdminsWhenThePickedDoulaDropsOut(t *testing.T) {
	const kind = "family_pick_waiting"
	f := newPickFixture(t)
	f.act(t, f.doulaSession, f.lenaOffer, stateAvailable, http.StatusOK)
	f.act(t, f.imaniSession, f.imaniOffer, stateAvailable, http.StatusOK)
	f.familyPicks(t, f.lenaOffer)

	f.act(t, f.imaniSession, f.imaniOffer, "decline", http.StatusOK)
	if n := f.told(t, kind, f.ownerID); n != 0 {
		t.Fatalf("told %d times of a Doula nobody picked, want 0", n)
	}
	f.act(t, f.doulaSession, f.lenaOffer, "decline", http.StatusOK)
	f.act(t, f.doulaSession, f.lenaOffer, "decline", http.StatusOK)

	if f.told(t, kind, f.ownerID) != 1 || f.told(t, kind, f.doulaID) != 0 || f.told(t, kind, f.imaniID) != 0 {
		t.Fatal("want the Owner told once, and neither Doula")
	}
}

func TestFamilyPicksWaitingHandler_PagesAndRefusesADoula(t *testing.T) {
	f := newFixture(t)
	for range 31 {
		_, f.engagementID = testdb.SeedEngagement(t, f.db, f.practiceID)
		offerID := f.makeOffer(t, pickBody(f.doulaID, dayFromNow(4)))
		f.act(t, f.doulaSession, offerID, stateAvailable, http.StatusOK)
		pickFixture{fixture: f}.familyPicks(t, offerID)
	}

	var first, second offer.FamilyPicksWaitingResponse
	decode(t, do(t, http.MethodGet, f.picksWaitingURL(), f.ownerSession, nil), http.StatusOK, &first)
	if len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore %v", len(first.Items), first.HasMore)
	}
	last := first.Items[29].EngagementID
	pagecursortest.RequireTimeAndID(t, first.NextCursor,
		testdb.Scalar[time.Time](t, f.db.Admin, `SELECT opened_at FROM family_picks WHERE engagement_id = $1`, last),
		testdb.Scalar[string](t, f.db.Admin, `SELECT id FROM family_picks WHERE engagement_id = $1`, last))
	decode(t, do(t, http.MethodGet, f.picksWaitingURL()+"?cursor="+*first.NextCursor, f.ownerSession, nil), http.StatusOK, &second)
	if len(second.Items) != 1 || second.HasMore || second.Items[0].EngagementID != f.engagementID {
		t.Fatalf("second page = %+v, want the one asked last", second)
	}
	expectStatus(t, do(t, http.MethodGet, f.picksWaitingURL()+"?cursor=not-a-cursor", f.ownerSession, nil), http.StatusBadRequest)
	expectStatus(t, do(t, http.MethodGet, f.picksWaitingURL(), f.doulaSession, nil), http.StatusForbidden)
}
