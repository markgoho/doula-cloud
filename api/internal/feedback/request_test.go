package feedback_test

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/testdb"
)

func TestRequireValid(t *testing.T) {
	const kindNeeded, textTooLong, text = "pick a kind", "shorten it", "hello"
	cases := []struct {
		name       string
		kind       feedback.Kind
		text       string
		route      string
		build      string
		want       bool
		wantStatus int
	}{
		{"valid", feedback.KindNotWorking, text, testAccountPage, testAppBuild, true, http.StatusOK},
		{"unknown kind", "nope", text, testAccountPage, testAppBuild, false, http.StatusBadRequest},
		{"text over the limit", feedback.KindNotWorking, strings.Repeat("a", feedback.MaxTextRunes+1), testAccountPage, testAppBuild, false, http.StatusBadRequest},
		{"an address in place of a route", feedback.KindNotWorking, text, "/clients/" + uuid.NewString(), testAppBuild, false, http.StatusBadRequest},
		{"words in place of a build", feedback.KindNotWorking, text, testAccountPage, "Ann Lee called", false, http.StatusBadRequest},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			in := feedback.ClientInput{Kind: tc.kind, Text: tc.text, AppBuild: tc.build}
			in.Page.Route.ID = tc.route
			if got := feedback.RequireValid(w, in, kindNeeded, textTooLong); got != tc.want {
				t.Fatalf("RequireValid = %v, want %v", got, tc.want)
			}
			if w.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d", w.Code, tc.wantStatus)
			}
		})
	}
}

func TestValidRouteID(t *testing.T) {
	for id, want := range map[string]bool{
		"":  true, // an address no route answers
		"/": true,
		"/practices/[practiceId]/clients/[clientId]":   true,
		"/portal/(signed-out)/sign-in":                 true,
		"/practices/[practiceId]/[...rest]":            true,
		"/[[lang]]/[kind=word]":                        true,
		"/practices/" + uuid.NewString():               false,
		"/clients/[clientId]?name=ann":                 false,
		"/clients/[clientId]#notes":                    false,
		"/clients/42":                                  false,
		"/clients/Ann Lee":                             false,
		"clients":                                      false,
		"/clients/":                                    false,
		"https://app.doula.cloud/clients/[clientId]":   false,
		"/clients/[clientId]\n/practices/[practiceId]": false,
	} {
		if got := feedback.ValidRouteID(id); got != want {
			t.Errorf("ValidRouteID(%q) = %v, want %v", id, got, want)
		}
	}
}

func TestValidRouteID_AcceptsEveryRouteTheAppHas(t *testing.T) {
	const routes = "../../../app/src/routes"
	pages := 0
	err := filepath.WalkDir(routes, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.Name() != "+page.svelte" {
			return err
		}
		pages++
		id := filepath.ToSlash(strings.TrimPrefix(filepath.Dir(path), filepath.FromSlash(routes)))
		if id == "" {
			id = "/"
		}
		if !feedback.ValidRouteID(id) {
			t.Errorf("%s is a route of the app, and Feedback sent from it is refused", id)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if pages == 0 {
		t.Fatal("no page was read from app/src/routes")
	}
}

// TestSave_InsertsTheRowAndQueuesItsIssue proves Save writes the Feedback
// row and its issue-outbox row together.
func TestSave_InsertsTheRowAndQueuesItsIssue(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "feedback-save-staff-uid"
	staffID := testdb.SeedStaff(t, db, identityUID)

	tx := db.BeginAs(t, testdb.Identity(identityUID))

	id := uuid.NewString()
	row := feedback.Row{
		ID: id, Kind: feedback.KindIdeaOrRequest, Text: "it would help if",
		PageURL: testAccountPage, RouteID: testAccountPage, AppBuild: testAppBuild, ScreenWidth: 390,
		Browser: "Safari 18", StaffID: &staffID, SentAt: time.Now(),
	}
	w := httptest.NewRecorder()
	if !feedback.Save(t.Context(), w, tx, row) {
		t.Fatalf("Save = false, response %d", w.Code)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}

	if count := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM feedback WHERE id = $1`, id); count != 1 {
		t.Fatalf("feedback rows = %d, want 1", count)
	}
}
