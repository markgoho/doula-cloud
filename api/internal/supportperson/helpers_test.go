package supportperson_test

import (
	"database/sql"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/supportperson"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

var now = time.Date(2026, 12, 17, 17, 0, 0, 0, time.UTC)

const (
	alex      = "Alex Rivera"
	alexEmail = "alex@example.com"
	accept    = "/api/portal/support-person/accept"
)

type env struct {
	*fixture.Scene
	nudges *tasknudge.FakeEnqueuer
	mail   *mail.FakeSender
}

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	e := &env{nudges: &tasknudge.FakeEnqueuer{}, mail: &mail.FakeSender{}}
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		supportperson.Mount(g, ir, app, e.nudges)
		clientauth.Mount(g, ir, app, e.nudges)
		portal.Mount(g, ir, app, objectstore.NewMemoryStore())
		message.Mount(g, ir, app, objectstore.NewMemoryStore(), push.NewFakePusher())
		plans.Mount(g, ir, app)
		engagement.Mount(g, ir)
		client.Mount(g, ir)
	}
	base := []fixture.SceneOption{
		fixture.At(now), fixture.SignedInAs(fixture.Owner()),
		fixture.WithClient(fixture.WithPortalLogin(), fixture.ClientName("Jordan"), fixture.ClientEmail("jordan@example.com")),
	}
	e.Scene = fixture.NewScene(t, mount, append(base, opts...)...)
	return e
}

func (e *env) portalURL(engagementID, tail string) string {
	return e.URL("/api/portal/engagements/" + engagementID + tail)
}

func (e *env) personURL() string { return e.portalURL(e.Engagement.ID, "/support-person") }

func inviteAlex(seesMessages bool) supportperson.InviteRequest {
	return supportperson.InviteRequest{Name: alex, Email: alexEmail, SeesMessages: seesMessages}
}

func (e *env) invite(req supportperson.InviteRequest) *supportperson.Person {
	e.T.Helper()
	return reqtest.Expect[supportperson.StateResponse](e.T, http.MethodPost, e.personURL(), http.StatusCreated, e.AsClient, reqtest.JSON(req)).Person
}

func (e *env) person() *supportperson.Person {
	e.T.Helper()
	return reqtest.Expect[supportperson.StateResponse](e.T, http.MethodGet, e.personURL(), http.StatusOK, e.AsClient).Person
}

func (e *env) refuse(method, url string, want int, opts ...reqtest.Option) apierr.APIError {
	e.T.Helper()
	return reqtest.Expect[apierr.APIError](e.T, method, url, want, opts...)
}

// sendMail runs the outbox worker and returns the token in the last link sent.
func (e *env) sendMail() string {
	e.T.Helper()
	w := portalinvite.NewWorker(outbox.Mailer{Sender: e.mail, Now: time.Now, AppBaseURL: "https://app.example.test", From: "a@b.test", ReplyTo: "c@b.test"})
	e.DB.RunAsWorker(e.T, w.ProcessPending)
	sent := e.mail.Sent()
	if len(sent) == 0 {
		return ""
	}
	_, after, _ := strings.Cut(sent[len(sent)-1].Text, "/portal/accept-support-invite#token=")
	token, _, _ := strings.Cut(after, "\n")
	return token
}

func (e *env) token() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT invite_token::text FROM support_people WHERE engagement_id = $1 AND state = 'invited'`, e.Engagement.ID)
}

// join accepts token and returns the new session.
func (e *env) join(token string) reqtest.Option {
	e.T.Helper()
	resp := reqtest.Post(e.T, e.URL(accept), reqtest.JSON(supportperson.AcceptRequest{InviteToken: token}))
	defer resp.Body.Close()
	got := reqtest.DecodeStatus[supportperson.AcceptResponse](e.T, resp, http.StatusOK)
	if got.EngagementID != e.Engagement.ID {
		e.T.Fatalf("joined %q, want the Engagement invited to", got.EngagementID)
	}
	i := slices.IndexFunc(resp.Cookies(), func(c *http.Cookie) bool { return c.Value != "" })
	if i < 0 {
		e.T.Fatal("accepting set no session")
	}
	return reqtest.Session(resp.Cookies()[i].Value)
}

func (e *env) refuseJoin(token string, want int) apierr.APIError {
	e.T.Helper()
	return e.refuse(http.MethodPost, e.URL(accept), want, reqtest.JSON(supportperson.AcceptRequest{InviteToken: token}))
}

func (e *env) actions() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT COALESCE(string_agg(action || '/' || actor_kind::text, ' ' ORDER BY created_at, id), '')
		   FROM activity WHERE subject_id = $1 AND action LIKE 'support_person%'`, e.Engagement.ID)
}

func (e *env) requireActions(want ...string) {
	e.T.Helper()
	if got := e.actions(); got != strings.Join(want, " ") {
		e.T.Errorf("activity = %q, want %q", got, strings.Join(want, " "))
	}
}

// actedOn is whose access each entry is about, and whether it says Messages
// were shared, oldest first.
func (e *env) actedOn() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT string_agg(sp.name || '/' || COALESCE(a.diff ->> 'seesMessages', '-'), ' ' ORDER BY a.created_at, a.id)
		   FROM activity a JOIN support_people sp ON sp.id = (a.diff ->> 'supportPersonId')::uuid WHERE a.subject_id = $1`, e.Engagement.ID)
}
