package client_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
)

func TestPhone_IsStoredInOneShapeOnCreateAndEdit(t *testing.T) {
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

	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenEdie})
	resp := authedJSON(t, session, http.MethodPut, srv.URL+"/api/practices/"+c.PracticeID+"/clients/"+id, client.EditRequest{GivenName: givenEdie, Phone: "(716) 555-0100"})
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

func TestContact_AnUnreadableEmailOrPhoneIsRefusedOnCreateAndEditWithTheFieldNamed(t *testing.T) {
	c := newCast(t)
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	clients := srv.URL + "/api/practices/" + c.PracticeID + "/clients"
	edie := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenEdie})

	cases := map[string]struct {
		rec   client.Record
		field string
		want  string
	}{
		"phone too short":  {client.Record{GivenName: givenAda, Phone: phoneTail0100}, factPhone, client.MsgPhoneMalformed},
		"phone with words": {client.Record{GivenName: givenAda, Phone: "585-555-0142 x12"}, factPhone, client.MsgPhoneMalformed},
		"phone plus short": {client.Record{GivenName: givenAda, Phone: "+123"}, factPhone, client.MsgPhoneMalformed},
		"email no domain":  {client.Record{GivenName: givenAda, Email: "sarah@"}, factEmail, client.MsgEmailMalformed},
		"email no dot":     {client.Record{GivenName: givenAda, Email: "sarah@example"}, factEmail, client.MsgEmailMalformed},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			created := apierrtest.Expect(t, http.MethodPost, clients, http.StatusBadRequest,
				reqtest.Session(session), reqtest.JSON(client.CreateRequest{Record: tc.rec, Override: true}))
			if created.Details[tc.field] != tc.want {
				t.Errorf("create details = %v, want %s: %q", created.Details, tc.field, tc.want)
			}
			edited := tc.rec
			edited.GivenName = givenEdie
			saved := apierrtest.Expect(t, http.MethodPut, clients+"/"+edie, http.StatusBadRequest,
				reqtest.Session(session), reqtest.JSON(client.EditRequest{Record: edited}))
			if saved.Details[tc.field] != tc.want {
				t.Errorf("edit details = %v, want %s: %q", saved.Details, tc.field, tc.want)
			}
		})
	}

	both := apierrtest.Expect(t, http.MethodPost, clients, http.StatusBadRequest, reqtest.Session(session),
		reqtest.JSON(client.CreateRequest{Email: "sarah@", Phone: "call me"}))
	if len(both.Details) != 3 {
		t.Errorf("details = %v, want givenName, email and phone named together", both.Details)
	}
}

func TestPhone_CollisionIsFoundWhateverShapeIsTyped(t *testing.T) {
	c := newCast(t)
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenDana, Phone: phone0142})

	resp := authedJSON(t, session, http.MethodPost, srv.URL+"/api/practices/"+c.PracticeID+"/clients", client.CreateRequest{GivenName: "Someone Else", Phone: "(585) 555 0142"})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusConflict)
}
