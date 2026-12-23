package supportperson_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/supportperson"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

const (
	emailField = "email"
	bodyField  = "body"
	theStaff   = "Staff"
	theClient  = "Jordan"

	invited         = "support_person_invited/client"
	joined          = "support_person_joined/support_person"
	messagesShared  = "support_person_messages_shared/client"
	messagesStopped = "support_person_messages_stopped/client"
	removedByClient = "support_person_removed/client"
)

func TestInvite_MailsTheLinkAndNamesNobody(t *testing.T) {
	e := newEnv(t)
	if got := e.person(); got != nil {
		t.Fatalf("person before any invite = %+v, want none", got)
	}

	got := e.invite(supportperson.InviteRequest{Name: "  Alex   Rivera ", Email: " Alex@Example.com ", SeesMessages: true})
	if got.Name != alex || got.Email != alexEmail || got.State != supportperson.StateInvited || !got.SeesMessages ||
		got.ExpiresAt == nil || !got.ExpiresAt.Equal(now.Add(7*24*time.Hour)) || got.Undelivered {
		t.Fatalf("person = %+v", got)
	}
	e.requireActions(invited)
	if types := e.nudges.Calls(); len(types) != 1 || types[0] != tasknudge.PortalInvite {
		t.Errorf("nudged %v, want the portal invite mail", types)
	}

	if token := e.sendMail(); token != e.token() {
		t.Errorf("mailed token %q, want the invitation's", token)
	}
	sent := e.mail.Sent()
	if len(sent) != 1 || sent[0].To != alexEmail {
		t.Fatalf("sent %+v, want one mail to the person invited", sent)
	}
	for _, name := range []string{theClient, "Alex", e.Practice.Name, "doula", "birth"} {
		if name != "" && strings.Contains(sent[0].Subject+sent[0].Text, name) {
			t.Errorf("the mail says %q, want nothing about whose care it is", name)
		}
	}
}

func TestInvite_Refusals(t *testing.T) {
	e := newEnv(t)
	const blocked = "blocked@example.com"
	e.Exec(`INSERT INTO email_suppressions (address, cause) VALUES ($1, 'bounce')`, blocked)
	e.Exec(`UPDATE portal_accounts SET sign_in_address = 'jordan-login@example.com' WHERE identifier = $1`, e.Engagement.Client.PortalUID)
	for name, c := range map[string]struct {
		req         supportperson.InviteRequest
		field, want string
	}{
		"no name":         {supportperson.InviteRequest{Name: " ", Email: alexEmail}, "name", supportperson.MsgNameRequired},
		"a long name":     {supportperson.InviteRequest{Name: strings.Repeat("é", 101), Email: alexEmail}, "name", supportperson.MsgNameTooLong},
		"no address":      {supportperson.InviteRequest{Name: alex}, emailField, supportperson.MsgEmailRequired},
		"not an address":  {supportperson.InviteRequest{Name: alex, Email: "alex"}, emailField, supportperson.MsgEmailMalformed},
		"their own":       {supportperson.InviteRequest{Name: alex, Email: "Jordan@example.com"}, emailField, supportperson.MsgEmailYourOwn},
		"their own login": {supportperson.InviteRequest{Name: alex, Email: "jordan-login@example.com"}, emailField, supportperson.MsgEmailYourOwn},
		"a blocked one":   {supportperson.InviteRequest{Name: alex, Email: blocked}, emailField, supportperson.MsgEmailBlocked},
	} {
		t.Run(name, func(t *testing.T) {
			e.Exec(`DELETE FROM rate_limit_buckets`)
			got := e.refuse(e.personURL(), http.StatusBadRequest, e.AsClient, reqtest.JSON(c.req))
			if got.Details[c.field] != c.want {
				t.Errorf("details = %v, want %s: %s", got.Details, c.field, c.want)
			}
		})
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.personURL(), http.StatusBadRequest, e.AsClient, reqtest.RawJSON([]byte("{")))
	reqtest.ExpectStatus(t, http.MethodPut, e.personURL(), http.StatusBadRequest, e.AsClient, reqtest.RawJSON([]byte("{")))
	if e.actions() != "" || e.person() != nil {
		t.Error("a refused invite left something behind")
	}
}

func TestInvite_AgainReplacesTheOneWaiting(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	first := e.token()
	got := e.invite(supportperson.InviteRequest{Name: "Robin", Email: "robin@example.com", SeesMessages: true})
	if got.Name != "Robin" || !got.SeesMessages {
		t.Fatalf("person = %+v, want the second invite", got)
	}
	e.refuseJoin(first, http.StatusNotFound)
	e.requireActions(invited, removedByClient, invited)
	if got := e.actedOn(); got != "Alex Rivera/false Alex Rivera/- Robin/true" {
		t.Errorf("the entries are about %q, want each to name whose invite it was", got)
	}
	e.sendMail()
	if sent := e.mail.Sent(); len(sent) != 1 || sent[0].To != "robin@example.com" {
		t.Errorf("sent %+v, want only the invite that stands", sent)
	}
	e.join(e.token())

	if msg := e.refuse(e.personURL(), http.StatusConflict, e.AsClient, reqtest.JSON(inviteAlex(false))); msg.Message != supportperson.MsgAlreadyHasAccess {
		t.Errorf("message = %q", msg.Message)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM support_people WHERE state <> 'removed'`); n != 1 {
		t.Errorf("%d people have access, want one for one Engagement", n)
	}
}

func TestInvite_AgainToTheSameAddressIsANewLinkForTheSamePerson(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	first := e.token()
	e.invite(inviteAlex(true))
	e.refuseJoin(first, http.StatusNotFound)
	e.requireActions(invited, invited)
	if got := e.actedOn(); got != "Alex Rivera/false Alex Rivera/true" {
		t.Errorf("the entries are about %q", got)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM support_people`); n != 1 {
		t.Errorf("%d rows, want the one person", n)
	}
}

func TestInvite_IsRateLimited(t *testing.T) {
	e := newEnv(t)
	for range 5 {
		e.invite(inviteAlex(false))
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.personURL(), http.StatusTooManyRequests, e.AsClient, reqtest.JSON(inviteAlex(false)))

	again := newEnv(t)
	again.invite(inviteAlex(false))
	for range 10 {
		again.refuseJoin("00000000-0000-4000-8000-000000000000", http.StatusNotFound)
	}
	again.refuseJoin("00000000-0000-4000-8000-000000000000", http.StatusTooManyRequests)
}

func TestInvite_NotOnAnErasedRecord(t *testing.T) {
	e := newEnv(t)
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	reqtest.ExpectStatus(t, http.MethodPost, e.personURL(), http.StatusConflict, e.AsClient, reqtest.JSON(inviteAlex(false)))
}

func TestInvite_UndeliveredIsSaid(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	e.Exec(`UPDATE portal_invite_outbox SET status = 'bounced', sent_at = now(), last_error = 'no such address'`)
	if got := e.person(); !got.Undelivered {
		t.Errorf("person = %+v, want undelivered", got)
	}
}

func TestAccept_SignsThePersonInWithTheirOwnLogin(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	support := e.join(e.token())
	e.requireActions(invited, joined)

	got := e.person()
	if got.State != supportperson.StateAccepted || got.AcceptedAt == nil || got.ExpiresAt != nil {
		t.Fatalf("person = %+v, want accepted", got)
	}
	login := testdb.Scalar[string](t, e.DB.Admin, `SELECT identity_uid FROM support_people`)
	if login == e.Engagement.Client.PortalUID {
		t.Error("joined with the Client's own login")
	}
	if at := testdb.Scalar[string](t, e.DB.Admin, `SELECT sign_in_address FROM portal_accounts WHERE identifier = $1`, login); at != alexEmail {
		t.Errorf("signs in with %q", at)
	}
	detail := reqtest.Expect[portal.Detail](t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, support)
	if detail.SupportAccess == nil || detail.SupportAccess.Name != alex || detail.SupportAccess.SeesMessages {
		t.Errorf("supportAccess = %+v", detail.SupportAccess)
	}
}

func TestAccept_Refusals(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	token := e.token()

	e.refuseJoin("not-a-token", http.StatusNotFound)
	reqtest.ExpectStatus(t, http.MethodPost, e.URL(accept), http.StatusBadRequest, reqtest.RawJSON([]byte("{")))

	e.MoveClockTo(now.Add(7*24*time.Hour + time.Minute))
	if got := e.refuseJoin(token, http.StatusGone); got.Message != supportperson.MsgInviteExpired {
		t.Errorf("expired says %q", got.Message)
	}
	e.AsClient = e.As(e.Engagement.Client)
	if got := e.person(); got.State != supportperson.StateExpired {
		t.Errorf("state = %q, want expired", got.State)
	}
	e.MoveClockTo(now)
	e.AsClient = e.As(e.Engagement.Client)

	e.join(token)
	if got := e.refuseJoin(token, http.StatusNotFound); got.Message != supportperson.MsgInviteUnusable {
		t.Errorf("reused says %q", got.Message)
	}
	e.requireActions(invited, joined)
}

func TestAccept_AsksBeforeItReplacesAnotherPersonsSession(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	token := e.token()
	body := reqtest.JSON(supportperson.AcceptRequest{InviteToken: token})
	got := e.refuse(e.URL(accept), http.StatusConflict, e.AsClient, body)
	if got.Code != apierr.CodeSessionEvictionUnconfirmed {
		t.Fatalf("code = %q, want the one that asks for a second press", got.Code)
	}
	if e.token() != token {
		t.Error("asking spent the invite")
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.URL(accept), http.StatusOK, e.AsClient, body, reqtest.Header("X-Confirmed", "true"))
}

func TestAccept_DoesNotAskAPersonSignedInAsThemselves(t *testing.T) {
	e := newEnv(t)
	other := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin()))
	e.Exec(`UPDATE portal_accounts SET sign_in_address = $2 WHERE identifier = $1`, other.Client.PortalUID, alexEmail)
	e.invite(inviteAlex(false))
	reqtest.ExpectStatus(t, http.MethodPost, e.URL(accept), http.StatusOK, e.As(other.Client),
		reqtest.JSON(supportperson.AcceptRequest{InviteToken: e.token()}))
}

func TestAccept_NotWithTheClientsOwnLogin(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	token := e.token()
	e.Exec(`UPDATE portal_accounts SET sign_in_address = $2 WHERE identifier = $1`, e.Engagement.Client.PortalUID, alexEmail)
	if got := e.refuseJoin(token, http.StatusConflict); got.Message != supportperson.MsgInviteIsYours {
		t.Errorf("message = %q", got.Message)
	}
	e.requireActions(invited)
}

// A login somebody already has is used again: a Client of the same Practice,
// or of another, or somebody's Support Person elsewhere.
func TestAccept_APersonWithALoginKeepsIt(t *testing.T) {
	e := newEnv(t)
	other := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin()))
	e.Exec(`UPDATE portal_accounts SET sign_in_address = $2 WHERE identifier = $1`, other.Client.PortalUID, "Alex@Example.com")
	elsewhere := fixture.Engagement(t, e.DB, fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice")))
	testdb.SeedSupportPerson(t, e.DB, elsewhere.ID, other.Client.PortalUID, "A. Rivera", true)

	e.invite(inviteAlex(false))
	support := e.join(e.token())

	got := reqtest.Expect[clientauth.SessionResponse](t, http.MethodGet, e.URL("/api/portal/session"), http.StatusOK, support)
	careOf := map[string]string{}
	for _, g := range got.Engagements {
		careOf[g.EngagementID] = g.CareOf
	}
	if len(careOf) != 3 || careOf[other.ID] != "" || careOf[e.Engagement.ID] == "" || careOf[elsewhere.ID] == "" {
		t.Fatalf("the login reaches %v, want its own care and the two shared with it, each naming whose", careOf)
	}

	detail := reqtest.Expect[portal.Detail](t, http.MethodGet, e.portalURL(other.ID, ""), http.StatusOK, support)
	if detail.SupportAccess != nil {
		t.Error("their own care reads as somebody else's")
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(other.ID, "/messages"), http.StatusOK, support)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(elsewhere.ID, "/messages"), http.StatusOK, support)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, "/messages"), http.StatusForbidden, support)

	reqtest.ExpectStatus(t, http.MethodDelete, e.personURL(), http.StatusOK, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusForbidden, support)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(other.ID, ""), http.StatusOK, support)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(elsewhere.ID, ""), http.StatusOK, support)
}

func TestChange_MessagesTakesEffectOnTheNextRequest(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	support := e.join(e.token())
	thread := e.portalURL(e.Engagement.ID, "/messages")

	change := func(sees bool) {
		t.Helper()
		got := reqtest.Expect[supportperson.StateResponse](t, http.MethodPut, e.personURL(), http.StatusOK, e.AsClient, reqtest.JSON(supportperson.ChangeRequest{SeesMessages: sees}))
		if got.Person.SeesMessages != sees {
			t.Fatalf("seesMessages = %v, want %v", got.Person.SeesMessages, sees)
		}
	}
	reqtest.ExpectStatus(t, http.MethodGet, thread, http.StatusForbidden, support)
	change(true)
	reqtest.ExpectStatus(t, http.MethodGet, thread, http.StatusOK, support)
	change(true)
	written := reqtest.Expect[message.Message](t, http.MethodPost, thread, http.StatusCreated, support, reqtest.JSON(map[string]string{bodyField: "We are on our way"}))
	if written.SenderName != alex || written.SupportPersonID == "" {
		t.Errorf("written = %+v, want it in their own name", written)
	}
	change(false)
	reqtest.ExpectStatus(t, http.MethodGet, thread, http.StatusForbidden, support)
	reqtest.ExpectStatus(t, http.MethodPost, thread, http.StatusForbidden, support, reqtest.JSON(map[string]string{bodyField: "x"}))
	e.requireActions(invited, joined, messagesShared, messagesStopped)

	for who, read := range map[string]struct {
		url string
		as  reqtest.Option
	}{
		"the Client": {thread, e.AsClient},
		theStaff:     {e.PracticeURL("/engagements/" + e.Engagement.ID + "/messages"), e.SignedIn},
	} {
		items := reqtest.Expect[message.ListResponse](t, http.MethodGet, read.url, http.StatusOK, read.as).Items
		if len(items) != 1 || items[0].SenderName != alex || items[0].SupportPersonID != written.SupportPersonID {
			t.Errorf("%s reads %+v, want one Message by the person who wrote it", who, items)
		}
	}
}

func TestRemove_RefusesTheNextRequestAndForgetsTheAddress(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(true))
	support := e.join(e.token())
	thread := e.portalURL(e.Engagement.ID, "/messages")
	reqtest.ExpectStatus(t, http.MethodPost, thread, http.StatusCreated, support, reqtest.JSON(map[string]string{bodyField: "hello"}))

	if got := reqtest.Expect[supportperson.StateResponse](t, http.MethodDelete, e.personURL(), http.StatusOK, e.AsClient); got.Person != nil {
		t.Errorf("person after removal = %+v", got.Person)
	}
	for _, tail := range []string{"", "/visits", "/messages"} {
		reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, tail), http.StatusUnauthorized, support)
	}
	if left := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT name || '/' || state || '/' || removed_by || '/' || COALESCE(email, '-') || '/' || COALESCE(identity_uid, '-') FROM support_people`); left != alex+"/removed/client/-/-" {
		t.Errorf("row = %q", left)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM portal_accounts WHERE sign_in_address = $1`, alexEmail); n != 0 {
		t.Error("a login that reaches nothing was kept")
	}
	items := reqtest.Expect[message.ListResponse](t, http.MethodGet, thread, http.StatusOK, e.AsClient).Items
	if len(items) != 1 || items[0].SenderName != alex {
		t.Errorf("Messages = %+v, want the name still on it", items)
	}

	reqtest.ExpectStatus(t, http.MethodDelete, e.personURL(), http.StatusOK, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodPut, e.personURL(), http.StatusNotFound, e.AsClient, reqtest.JSON(supportperson.ChangeRequest{SeesMessages: true}))
	e.requireActions(invited, joined, removedByClient)

	e.invite(inviteAlex(false))
	e.join(e.token())
}

func TestRemove_WithdrawsAnInviteNobodyAccepted(t *testing.T) {
	e := newEnv(t)
	e.invite(inviteAlex(false))
	token := e.token()
	reqtest.ExpectStatus(t, http.MethodDelete, e.personURL(), http.StatusOK, e.AsClient)
	e.refuseJoin(token, http.StatusNotFound)
	e.sendMail()
	if sent := e.mail.Sent(); len(sent) != 0 {
		t.Errorf("sent %+v, want no mail for a withdrawn invite", sent)
	}
}

func TestSupportPerson_CannotReachTheAccessItself(t *testing.T) {
	e := newEnv(t)
	support := e.As(fixture.SupportPerson(t, e.DB, e.Engagement, alex, true))
	stranger := e.As(e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin())).Client)
	for who, as := range map[string]reqtest.Option{"the Support Person": support, "another Client": stranger, theStaff: e.SignedIn} {
		want := http.StatusForbidden
		if who == theStaff {
			want = http.StatusUnauthorized
		}
		for method, body := range map[string]any{http.MethodGet: nil, http.MethodPost: inviteAlex(true), http.MethodPut: supportperson.ChangeRequest{SeesMessages: true}, http.MethodDelete: nil} {
			t.Run(who+" "+method, func(t *testing.T) {
				reqtest.ExpectStatus(t, method, e.personURL(), want, as, reqtest.JSON(body))
			})
		}
	}
}

func TestStaff_SeeThatAPersonHasAccessAndNotTheirAddress(t *testing.T) {
	e := newEnv(t)
	url := e.PracticeURL("/engagements/" + e.Engagement.ID)
	if got := reqtest.Expect[engagement.Detail](t, http.MethodGet, url, http.StatusOK, e.SignedIn); got.SupportPerson != nil {
		t.Fatalf("supportPerson = %+v, want none", got.SupportPerson)
	}
	e.invite(inviteAlex(true))
	body := string(reqtest.ExpectBody(t, http.MethodGet, url, http.StatusOK, e.SignedIn))
	if !strings.Contains(body, `"supportPerson":{"name":"Alex Rivera","state":"invited","seesMessages":true}`) || strings.Contains(body, alexEmail) {
		t.Errorf("detail = %s", body)
	}
}

// A loss changes nothing by itself, and shows the Support Person exactly what
// it shows the Client.
func TestLoss_ReadsWhatTheClientReads(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement(fixture.DueDate("2027-01-20"), fixture.Status("active")))
	support := e.As(fixture.SupportPerson(t, e.DB, e.Engagement, alex, true))
	url := e.portalURL(e.Engagement.ID, "")
	before := reqtest.Expect[portal.Detail](t, http.MethodGet, url, http.StatusOK, support)
	if before.DueDate == nil {
		t.Fatal("no due date before the loss, so this test proves nothing")
	}

	e.Exec(`UPDATE engagements SET birth_outcome = 'loss', pregnancy_ended_on = '2026-12-16' WHERE id = $1`, e.Engagement.ID)
	theirs := reqtest.Expect[portal.Detail](t, http.MethodGet, url, http.StatusOK, support)
	clients := reqtest.Expect[portal.Detail](t, http.MethodGet, url, http.StatusOK, e.AsClient)
	if theirs.DueDate != nil || clients.DueDate != nil {
		t.Error("a due date is still sent after a loss")
	}
	if (theirs.BirthPlan == nil) != (clients.BirthPlan == nil) || theirs.OffersBirthPlan != clients.OffersBirthPlan {
		t.Errorf("the Birth Plan differs: %+v and %+v", theirs.BirthPlan, clients.BirthPlan)
	}
	for _, tail := range []string{"/birth-plan", "/visits", "/messages"} {
		reads := func(as reqtest.Option) (int, string) {
			resp := reqtest.Get(t, e.portalURL(e.Engagement.ID, tail), as)
			defer resp.Body.Close()
			return resp.StatusCode, string(reqtest.ReadBody(t, resp))
		}
		theirStatus, theirBody := reads(support)
		clientStatus, clientBody := reads(e.AsClient)
		if theirStatus != clientStatus || theirBody != clientBody {
			t.Errorf("%s answers the Support Person %d %s and the Client %d %s", tail, theirStatus, theirBody, clientStatus, clientBody)
		}
	}
	if got := e.person(); got == nil || got.State != supportperson.StateAccepted {
		t.Errorf("person after a loss = %+v, want no change", got)
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.personURL(), http.StatusOK, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, url, http.StatusUnauthorized, support)
}

// The records of what an Erasure and a merge leave are client's own tests;
// these say what the person at the other end can still open.
func TestErasure_RefusesTheirNextRequest(t *testing.T) {
	e := newEnv(t)
	support := e.As(fixture.SupportPerson(t, e.DB, e.Engagement, alex, true))
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure"), http.StatusOK, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusUnauthorized, support)
}

func TestMerge_LeavesThemWithTheSameCare(t *testing.T) {
	e := newEnv(t)
	support := e.As(fixture.SupportPerson(t, e.DB, e.Engagement, alex, false))
	survivor := e.AnotherEngagement(fixture.NewClient(fixture.ClientName(theClient), fixture.ClientEmail("other@example.com")))
	e.Exec(`UPDATE clients SET created_at = '2026-01-01' WHERE id = $1`, survivor.Client.ID)
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/merge"), http.StatusOK, e.SignedIn,
		reqtest.JSON(client.MergeRequest{GivenName: theClient, OtherClientID: survivor.Client.ID}))
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, support)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(survivor.ID, ""), http.StatusForbidden, support)
}

func TestMerge_EndsAccessThatIsNowTheClientsOwn(t *testing.T) {
	e := newEnv(t)
	survivor := e.AnotherEngagement(fixture.NewClient(fixture.ClientName(theClient), fixture.WithPortalLogin()))
	absorbed := e.AnotherEngagement(fixture.NewClient(fixture.ClientName(theClient), fixture.NoEmail()))
	e.Exec(`UPDATE clients SET created_at = '2026-01-01' WHERE id = $1`, survivor.Client.ID)
	self := testdb.SeedSupportPerson(t, e.DB, absorbed.ID, survivor.Client.PortalUID, theClient, true)
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+absorbed.Client.ID+"/merge"), http.StatusOK, e.SignedIn,
		reqtest.JSON(client.MergeRequest{GivenName: theClient, OtherClientID: survivor.Client.ID}))
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff ->> 'supportPersonId' FROM activity WHERE subject_id = $1 AND action = 'support_person_removed'`, absorbed.ID); got != self {
		t.Errorf("the removal is about %q, want %q", got, self)
	}
}
