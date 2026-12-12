package client_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
)

func TestPhone_IsStoredInOneShapeOnCreateAndEditAndKeptAsTypedWhenItCannotBeRead(t *testing.T) {
	c := newCast(t)
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()

	cases := map[string]string{
		"(585) 555-0142":    "+15855550142",
		"585.555.0142":      "+15855550142",
		"5855550142":        "+15855550142",
		"1-585-555-0142":    "+15855550142",
		"+1 585 555 0142":   "+15855550142",
		"+44 20 7946 0958":  "+442079460958",
		phoneTail0100:       phoneTail0100,
		"585-555-0142 x12":  "585-555-0142 x12",
		"call after 5":      "call after 5",
		"+123":              "+123",
		"  ":                "",
		"":                  "",
		"(585) 555-0142 ":   "+15855550142",
		"+1 (585) 555-0142": "+15855550142",
	}
	n := 0
	for typed, want := range cases {
		n++
		name := "Dana" + string(rune('A'+n))
		id := c.createVia(t, srv.URL, session, client.CreateRequest{Override: true, GivenName: name, Phone: typed})
		var stored *string
		if err := c.DB.Admin.QueryRowContext(t.Context(), `SELECT phone FROM clients WHERE id = $1`, id).Scan(&stored); err != nil {
			t.Fatalf("read phone: %v", err)
		}
		got := ""
		if stored != nil {
			got = *stored
		}
		if got != want {
			t.Errorf("create %q stored %q, want %q", typed, got, want)
		}
	}

	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: "Edie"})
	resp := authedJSON(t, session, http.MethodPut, srv.URL+"/api/practices/"+c.PracticeID+"/clients/"+id, client.EditRequest{GivenName: "Edie", Phone: "(716) 555-0100"})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	var stored string
	if err := c.DB.Admin.QueryRowContext(t.Context(), `SELECT phone FROM clients WHERE id = $1`, id).Scan(&stored); err != nil {
		t.Fatalf("read phone: %v", err)
	}
	if stored != "+17165550100" {
		t.Fatalf("edit stored %q, want +17165550100", stored)
	}
}

func TestPhone_CollisionIsFoundWhateverShapeIsTyped(t *testing.T) {
	c := newCast(t)
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenDana, Phone: "585-555-0142"})

	resp := authedJSON(t, session, http.MethodPost, srv.URL+"/api/practices/"+c.PracticeID+"/clients", client.CreateRequest{GivenName: "Someone Else", Phone: "(585) 555 0142"})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusConflict)
}
