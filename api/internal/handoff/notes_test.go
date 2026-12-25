package handoff_test

import (
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/handoff"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	words        = "Lights low. Sister Ana is in the room."
	notesOf      = "SELECT count(*) FROM engagement_handoff_notes"
	accrued      = "accrued"
	notesIn      = "/handoff-notes"
	refusedByRLS = "row-level security"
	insertAs     = `INSERT INTO engagement_handoff_notes (practice_id, engagement_id, author_staff_id, body, created_at) VALUES ($1, $2, $3, 'x', now())`
)

var noon = time.Date(2026, time.October, 1, 16, 0, 0, 0, time.UTC)

type env struct{ *fixture.Scene }

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	return &env{fixture.NewScene(t, fixture.Routes(handoff.Mount), append([]fixture.SceneOption{fixture.WithEngagement(), fixture.At(noon)}, opts...)...)}
}

func (e *env) url(engagementID string) string {
	return e.PracticeURL("/engagements/" + engagementID + notesIn)
}

func (e *env) add(who fixture.StaffRecord, text string) handoff.Note {
	e.T.Helper()
	return reqtest.Expect[handoff.Note](e.T, http.MethodPost, e.url(e.Engagement.ID), http.StatusCreated, e.As(who), reqtest.JSON(handoff.CreateRequest{Body: text}))
}

func (e *env) list(who fixture.StaffRecord, query string) handoff.ListResponse {
	e.T.Helper()
	return reqtest.Expect[handoff.ListResponse](e.T, http.MethodGet, e.url(e.Engagement.ID)+query, http.StatusOK, e.As(who))
}

func TestNotes_WhoeverReachesTheEngagementReadsAndWritesAndNobodyElseDoes(t *testing.T) {
	e := newEnv(t)
	e.add(e.Staff, words)

	contractor := func(origin string, ended bool) fixture.StaffRecord {
		s := e.Colleague(fixture.Doula(), fixture.Contractor())
		if origin != "" {
			testdb.SeedAttachment(t, e.DB, e.Engagement.ID, s.ID, origin, ended)
		}
		return s
	}
	for _, tc := range []struct {
		name    string
		who     fixture.StaffRecord
		reaches bool
	}{
		{"an employed Doula who is not on the Engagement", e.Colleague(), true},
		{"an office Admin", e.Colleague(fixture.Admin()), true},
		{"an Owner", e.Colleague(fixture.Owner()), true},
		{"a contractor with a granted Attachment", contractor("granted", false), true},
		{"a contractor with no Attachment", contractor("", false), false},
		{"a contractor with only an accrued Attachment", contractor(accrued, false), false},
		{"a contractor whose granted Attachment ended", contractor("granted", true), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			before := testdb.Scalar[int](t, e.DB.Admin, notesOf)
			read := reqtest.Get(t, e.url(e.Engagement.ID), e.As(tc.who))
			defer read.Body.Close()
			got := string(reqtest.ReadBody(t, read))
			wrote := reqtest.Post(t, e.url(e.Engagement.ID), e.As(tc.who), reqtest.JSON(handoff.CreateRequest{Body: "Mine"}))
			defer wrote.Body.Close()
			after := testdb.Scalar[int](t, e.DB.Admin, notesOf)

			wantRead, wantWrite, wantAdded := http.StatusOK, http.StatusCreated, 1
			if !tc.reaches {
				wantRead, wantWrite, wantAdded = http.StatusNotFound, http.StatusNotFound, 0
			}
			if read.StatusCode != wantRead || wrote.StatusCode != wantWrite || after-before != wantAdded {
				t.Fatalf("read %d, wrote %d, added %d; want %d, %d, %d", read.StatusCode, wrote.StatusCode, after-before, wantRead, wantWrite, wantAdded)
			}
			if strings.Contains(got, words) != tc.reaches {
				t.Fatalf("read answered %s", got)
			}
		})
	}
}

func TestNotes_RefuseAnEngagementTheyCannotReach(t *testing.T) {
	e := newEnv(t)
	fixture.RefusesEngagementsItCannotReach(t, e.DB, http.MethodGet, e.url, e.SignedIn)
	fixture.RefusesEngagementsItCannotReach(t, e.DB, http.MethodPost, e.url, e.SignedIn, reqtest.JSON(handoff.CreateRequest{Body: words}))
}

func TestCreate_NamesItsAuthorAndTimeAndActivityHoldsNoWords(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.StaffName("Priya Raman")))

	note := e.add(e.Staff, "  "+words+"\n")

	if note.ID == "" || note.Body != words || note.AuthorName != "Priya Raman" || note.AuthorID != e.Staff.ID || !note.CreatedAt.Equal(noon) {
		t.Fatalf("created %+v", note)
	}
	if page := e.list(e.Staff, ""); len(page.Items) != 1 || page.Items[0].Body != words || page.Items[0].AuthorName != "Priya Raman" || !page.Items[0].CreatedAt.Equal(noon) || page.HasMore {
		t.Fatalf("listed %+v", page)
	}
	diff := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT diff::text FROM activity WHERE subject_kind = 'engagement' AND subject_id = $1 AND action = $2 AND actor_staff_id = $3 AND created_at = $4`,
		e.Engagement.ID, string(activity.ActionHandoffNoteAdded), e.Staff.ID, noon)
	if diff != "{}" {
		t.Fatalf("activity diff = %s, want nothing of the note", diff)
	}
}

func TestCreate_ReplaysOneNoteForOneKey(t *testing.T) {
	e := newEnv(t)
	key := reqtest.Header("Idempotency-Key", "key-1")
	body := reqtest.JSON(handoff.CreateRequest{Body: words})
	first := reqtest.Expect[handoff.Note](t, http.MethodPost, e.url(e.Engagement.ID), http.StatusCreated, e.SignedIn, key, body)
	again := reqtest.Expect[handoff.Note](t, http.MethodPost, e.url(e.Engagement.ID), http.StatusCreated, e.SignedIn, key, body)
	if n := testdb.Scalar[int](t, e.DB.Admin, notesOf); n != 1 || first.ID != again.ID {
		t.Fatalf("%d notes, ids %s and %s", n, first.ID, again.ID)
	}
}

func TestCreate_RefusesAnEmptyOrOverlongNote(t *testing.T) {
	e := newEnv(t)
	for _, tc := range []struct {
		name string
		send reqtest.Option
		want string
	}{
		{"only spaces", reqtest.JSON(handoff.CreateRequest{Body: " \n "}), "Write something in the note before you save it."},
		{"three over", reqtest.JSON(handoff.CreateRequest{Body: strings.Repeat("é", 2003)}), "Yours is 3 over"},
		{"not JSON", reqtest.RawJSON([]byte("{")), "We couldn't read this request"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := reqtest.ExpectBody(t, http.MethodPost, e.url(e.Engagement.ID), http.StatusBadRequest, e.SignedIn, tc.send)
			if !strings.Contains(string(got), tc.want) {
				t.Fatalf("answered %s", got)
			}
		})
	}
	e.add(e.Staff, strings.Repeat("é", 2000))
}

func TestNotes_StayReadableOnAnErasedClientAndTakeNoNewOne(t *testing.T) {
	e := newEnv(t)
	e.add(e.Staff, words)
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)

	got := reqtest.ExpectBody(t, http.MethodPost, e.url(e.Engagement.ID), http.StatusConflict, e.SignedIn, reqtest.JSON(handoff.CreateRequest{Body: "More"}))
	if !strings.Contains(string(got), "so you can't add a handoff note.") {
		t.Fatalf("answered %s", got)
	}
	if page := e.list(e.Staff, ""); len(page.Items) != 1 || page.Items[0].Body != words {
		t.Fatalf("listed %+v", page)
	}
}

func TestList_PagesNewestFirst(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO engagement_handoff_notes (practice_id, engagement_id, author_staff_id, body, created_at)
	        SELECT $1, $2, $3, 'note ' || g, $4::timestamptz + g * interval '1 minute' FROM generate_series(1, 31) g`,
		e.Practice.ID, e.Engagement.ID, e.Staff.ID, noon)

	first := e.list(e.Staff, "")
	reqtest.RequirePage(t, "first", len(first.Items), first.HasMore, first.NextCursor, 30, true)
	if first.Items[0].Body != "note 31" {
		t.Fatalf("first is %q", first.Items[0].Body)
	}
	pagecursortest.RequireTimeAndID(t, first.NextCursor, first.Items[29].CreatedAt, first.Items[29].ID)
	last := e.list(e.Staff, "?cursor="+url.QueryEscape(*first.NextCursor))
	reqtest.RequirePage(t, "last", len(last.Items), last.HasMore, last.NextCursor, 1, false)
	if last.Items[0].Body != "note 1" {
		t.Fatalf("last is %q", last.Items[0].Body)
	}
	for _, bad := range []string{"nonsense", pagecursor.Encode(noon, "not-a-uuid")} {
		reqtest.ExpectStatus(t, http.MethodGet, e.url(e.Engagement.ID)+"?cursor="+url.QueryEscape(bad), http.StatusBadRequest, e.SignedIn)
	}
}

func TestRLS_NotesFailClosedAndNoClientSessionReadsOne(t *testing.T) {
	e := newEnv(t)
	e.add(e.Staff, words)
	testdb.RequireFailsClosed(t, e.DB, "engagement_handoff_notes")

	practice := testdb.Practice(e.Practice.ID)
	contractor := e.Colleague(fixture.Doula(), fixture.Contractor())
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Another"))
	for _, tc := range []struct {
		name string
		as   []testdb.SessionVar
		want int
	}{
		{"the author", []testdb.SessionVar{practice, testdb.Staff(e.Staff.ID)}, 1},
		{"the Client", []testdb.SessionVar{testdb.Client(e.Engagement.Client.ID)}, 0},
		{"the Client with the Practice set", []testdb.SessionVar{practice, testdb.Client(e.Engagement.Client.ID)}, 0},
		{"a contractor with no Attachment", []testdb.SessionVar{practice, testdb.Staff(contractor.ID)}, 0},
		{"another Practice", []testdb.SessionVar{testdb.Practice(other.ID), testdb.Staff(fixture.Staff(t, e.DB, other).ID)}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if n := testdb.Scalar[int](t, e.DB.BeginAs(t, tc.as...), notesOf); n != tc.want {
				t.Fatalf("reads %d notes, want %d", n, tc.want)
			}
		})
	}
}

func TestRLS_NotesAreWrittenInOnesOwnNameAndNeverChanged(t *testing.T) {
	e := newEnv(t)
	e.add(e.Staff, words)
	other := fixture.Engagement(t, e.DB, fixture.Practice(t, e.DB, fixture.PracticeName("Another")))
	contractor := e.Colleague(fixture.Doula(), fixture.Contractor())
	practice := testdb.Practice(e.Practice.ID)
	for _, tc := range []struct {
		name  string
		as    string
		query string
		args  []any
		want  string
	}{
		{"in a colleague's name", e.Staff.ID, insertAs, []any{e.Practice.ID, e.Engagement.ID, contractor.ID}, refusedByRLS},
		{"by a contractor with no Attachment", contractor.ID, insertAs, []any{e.Practice.ID, e.Engagement.ID, contractor.ID}, refusedByRLS},
		{"on another Practice's Engagement", e.Staff.ID, insertAs, []any{e.Practice.ID, other.ID, e.Staff.ID}, refusedByRLS},
		{"a change", e.Staff.ID, `UPDATE engagement_handoff_notes SET body = 'x'`, nil, "permission denied"},
		{"a removal", e.Staff.ID, `DELETE FROM engagement_handoff_notes`, nil, "permission denied"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := e.DB.BeginAs(t, practice, testdb.Staff(tc.as)).ExecContext(t.Context(), tc.query, tc.args...)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("err = %v, want %s", err, tc.want)
			}
		})
	}
}
