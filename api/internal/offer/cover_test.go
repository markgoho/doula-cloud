package offer_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/testdb"
)

const (
	coverFirst = "2999-10-12"
	coverLast  = "2999-10-15"
)

func coverBody(staffID, from, to string) offer.CreateRequest {
	body := offerBody(staffID, 45000)
	body.CoverFrom, body.CoverTo = from, to
	return body
}

// #4717: a yes to cover some days puts the Doula on call for those only.
func TestAcceptHandler_ACoverOfferHoldsItsDays(t *testing.T) {
	f := newFixture(t)
	f.exec(t, `INSERT INTO engagement_coverage_gaps (engagement_id, staff_id, starts_at, ends_at, created_by)
	           VALUES ($1, $2, '2999-10-12T18:00:00Z', '2999-10-14T18:00:00Z', $2)`, f.engagementID, f.ownerID)
	offerID := f.makeOffer(t, coverBody(f.doulaID, coverFirst, coverLast))

	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil), http.StatusOK)

	got := testdb.Column[string](t, f.db.Admin,
		`SELECT first_day::text || ' ' || last_day::text FROM on_call_stretches s
		   JOIN engagement_attachments ea ON ea.id = s.attachment_id WHERE ea.staff_id = $1`, f.doulaID)
	if len(got) != 1 || got[0] != coverFirst+" "+coverLast {
		t.Fatalf("days = %v, want %s to %s", got, coverFirst, coverLast)
	}
	if by := testdb.Scalar[string](t, f.db.Admin, `SELECT COALESCE(covering_staff_id::text, '') FROM engagement_coverage_gaps`); by != f.doulaID {
		t.Fatalf("covered by %q, want the Doula who said yes", by)
	}
}

func TestAcceptHandler_AnOfferForTheWholeBirthSetsNoDays(t *testing.T) {
	f := newFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))

	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil), http.StatusOK)

	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM on_call_stretches`); n != 0 {
		t.Fatalf("stretches = %d, want none", n)
	}
}

func TestCreateHandler_RefusesDaysToCoverThatMakeNoRun(t *testing.T) {
	f := newFixture(t)
	for _, tc := range []struct{ name, from, to, want string }{
		{"no last day", coverFirst, "", offer.MsgCoverDaysMalformed},
		{"no first day", "", coverLast, offer.MsgCoverDaysMalformed},
		{"not a day", "2999-10-41", coverLast, offer.MsgCoverDaysMalformed},
		{"backward", coverLast, coverFirst, offer.MsgCoverDaysOrder},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resp := do(t, http.MethodPost, f.offersURL(), f.ownerSession, coverBody(f.doulaID, tc.from, tc.to))
			expectStatus(t, resp, http.StatusBadRequest)
			if got := decodeRefusal(t, resp).Message; got != tc.want {
				t.Fatalf("message = %q, want %q", got, tc.want)
			}
		})
	}
}
