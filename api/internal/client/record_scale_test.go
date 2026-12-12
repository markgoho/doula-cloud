package client_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestEraseEligibility_IsTheOwnersAlone(t *testing.T) {
	c := newCast(t)
	id := testdb.SeedNamedClient(t, c.DB, c.PracticeID, "Camille", "camille@example.com")
	for name, tc := range map[string]struct {
		uid  string
		want int
	}{
		"owner":        {c.OwnerUID, http.StatusOK},
		"admin":        {c.AdminUID, http.StatusForbidden},
		castEmployee:   {c.EmployeeUID, http.StatusForbidden},
		castAttached:   {c.AttachedUID, http.StatusForbidden},
		castUnattached: {c.StrangerUID, http.StatusForbidden},
	} {
		t.Run(name, func(t *testing.T) {
			srv, session := c.serve(t, tc.uid)
			defer srv.Close()
			resp := authedGet(t, session, c.url(srv, "/clients/"+id+"/erasure"))
			defer resp.Body.Close()
			reqtest.RequireStatus(t, resp, tc.want)
		})
	}
}

const searchAtScaleCeiling = 2 * time.Second

func TestSearchHandler_AnswersWithinTheCeilingAtAFourteenDoulaBook(t *testing.T) {
	c := newCast(t)
	const book = 5000
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO clients (practice_id, given_name, family_name, email)
		 SELECT $1, 'Perf', 'Client ' || n, 'perf' || n || '@example.com' FROM generate_series(1, $2) AS n`,
		c.PracticeID, book); err != nil {
		t.Fatalf("seed: %v", err)
	}
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()

	start := time.Now()
	got := c.search(t, srv.URL, session, client.SearchRequest{Name: "perf client"})
	if took := time.Since(start); took > searchAtScaleCeiling {
		t.Fatalf("search of %d Clients took %v, want under %v", book, took, searchAtScaleCeiling)
	}
	if len(got.Matches) != 20 || got.MoreCount != book-20 {
		t.Fatalf("got %d matches and %d more, want 20 and %d", len(got.Matches), got.MoreCount, book-20)
	}
}
