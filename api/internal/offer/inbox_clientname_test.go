package offer_test

import (
	"net/http"
	"testing"
)

// The tests in this file are #4503: her own inbox names the Client on an
// accepted Offer while her Attachment is granted, and to nobody else.

func TestInboxHandler_NamesTheClientOnlyWhileTheAcceptedWorkIsHers(t *testing.T) {
	f := newFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	if got := inbox(t, f, f.doulaSession); got.ClientName != "" {
		t.Fatalf("open offer clientName = %q, want none", got.ClientName)
	}

	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil), http.StatusOK)
	var want string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT concat_ws(' ', COALESCE(c.preferred_name, c.given_name), c.family_name)
		   FROM engagements e JOIN clients c ON c.id = e.client_id WHERE e.id = $1`, f.engagementID,
	).Scan(&want); err != nil {
		t.Fatalf("read the Client: %v", err)
	}
	if got := inbox(t, f, f.doulaSession); got.ClientName != want {
		t.Fatalf("accepted offer clientName = %q, want %q", got.ClientName, want)
	}
	if work := f.group(t, "work", "").Items; len(work) != 1 || work[0].ClientName != want {
		t.Fatalf("work = %+v, want the Client named", work)
	}

	completeEngagement(t, f)
	if got := inbox(t, f, f.doulaSession); got.ClientName != "" {
		t.Fatalf("clientName after her Attachment ended = %q, want none", got.ClientName)
	}
}

func TestInboxHandler_NeverNamesTheClientOnAClosedOffer(t *testing.T) {
	for name, close := range map[string]func(t *testing.T, f fixture, offerID string){
		"declined": func(t *testing.T, f fixture, offerID string) {
			expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "decline"), f.doulaSession, nil), http.StatusOK)
		},
		"withdrawn": func(t *testing.T, f fixture, offerID string) {
			expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "withdraw"), f.ownerSession, nil), http.StatusOK)
		},
		"expired": func(t *testing.T, f fixture, offerID string) { expireOffer(t, f.db, offerID) },
	} {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t)
			offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
			close(t, f, offerID)
			// Put on the work another way, she holds a granted Attachment,
			// and this Offer still names nobody.
			if _, err := f.db.Admin.ExecContext(t.Context(),
				`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by)
				 VALUES ($1, $2, 'granted', $2)`, f.engagementID, f.doulaID,
			); err != nil {
				t.Fatalf("attach her: %v", err)
			}
			if got := inbox(t, f, f.doulaSession); got.ClientName != "" {
				t.Fatalf("%s offer clientName = %q, want none", name, got.ClientName)
			}
		})
	}
}

func TestInboxHandler_NamesAnErasedClientToNobody(t *testing.T) {
	f := acceptedByContractor(t)
	if _, err := f.db.Admin.ExecContext(t.Context(),
		`UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = (SELECT client_id FROM engagements WHERE id = $1)`, f.engagementID,
	); err != nil {
		t.Fatalf("erase: %v", err)
	}
	if got := inbox(t, f, f.doulaSession); got.ClientName != "" {
		t.Fatalf("clientName = %q, want none once the Client is erased", got.ClientName)
	}
}

func acceptedByContractor(t *testing.T) fixture {
	t.Helper()
	f := newFixture(t)
	expectStatus(t, do(t, http.MethodPost, f.offerURL(f.makeOffer(t, offerBody(f.doulaID, 45000)), "accept"), f.doulaSession, nil), http.StatusOK)
	return f
}
