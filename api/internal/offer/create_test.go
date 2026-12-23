package offer_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/mailsuppress"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

// fixture is the cast every Offer test needs: an Owner who sends, a
// contractor Doula who receives, and an Engagement the work is on.
type fixture struct {
	db           *testdb.DB
	srv          string
	ownerSession string
	practiceID   string
	engagementID string
	ownerID      string
	doulaID      string
	doulaSession string
	enq          *tasknudge.FakeEnqueuer
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Test Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "uid-owner", []string{ownerRole}, employeeType)
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, "uid-doula", []string{doulaRole}, contractorType)
	enq := &tasknudge.FakeEnqueuer{}
	srv, ownerSession := newServer(t, db, "uid-owner", enq)
	t.Cleanup(srv.Close)
	_, engagementID := testdb.SeedEngagement(t, db, practiceID)
	return fixture{
		db:           db,
		srv:          srv.URL,
		ownerSession: ownerSession,
		practiceID:   practiceID,
		engagementID: engagementID,
		ownerID:      ownerID,
		doulaID:      doulaID,
		doulaSession: seedSessionFor(t, db, "uid-doula"),
		enq:          enq,
	}
}

// offersURL is the create/list URL for the fixture's Engagement.
func (f fixture) offersURL() string {
	return f.srv + "/api/practices/" + f.practiceID + "/engagements/" + f.engagementID + "/offers"
}

// offerURL is one Offer's decision URL, for action.
func (f fixture) offerURL(offerID, action string) string {
	return f.srv + "/api/practices/" + f.practiceID + "/offers/" + offerID + "/" + action
}

// makeOffer sends body as the Owner and returns the Offer id it created.
func (f fixture) makeOffer(t *testing.T, body offer.CreateRequest) string {
	t.Helper()
	var created offer.CreateResponse
	decode(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession, body), http.StatusCreated, &created)
	return created.OfferID
}

func TestCreateHandler_ToStaffTarget(t *testing.T) {
	f := newFixture(t)

	var created offer.CreateResponse
	decode(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession, offerBody(f.doulaID, 45000)),
		http.StatusCreated, &created)

	if created.OfferID == "" {
		t.Fatal("offerId is empty")
	}
	expiresAt, err := time.Parse(time.RFC3339, created.ExpiresAt)
	if err != nil {
		t.Fatalf("parse expiresAt: %v", err)
	}
	if !expiresAt.After(time.Now().Add(6 * 24 * time.Hour)) {
		t.Fatalf("expiresAt = %v, want about seven days out", expiresAt)
	}

	// The employment type is snapshotted off her Membership, not off the
	// request -- and no Invitation is minted for a Staff target.
	var employmentType string
	var invitationID, codeDigest *string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT employment_type::text, invitation_id::text, access_code_digest FROM engagement_offers WHERE id = $1`,
		created.OfferID,
	).Scan(&employmentType, &invitationID, &codeDigest); err != nil {
		t.Fatalf("read offer: %v", err)
	}
	if employmentType != contractorType {
		t.Fatalf("employment_type = %q, want contractor", employmentType)
	}
	if invitationID != nil || codeDigest != nil {
		t.Fatalf("staff-target offer minted an invitation (%v) or a code (%v)", invitationID, codeDigest)
	}
	if calls := f.enq.Calls(); len(calls) != 1 || calls[0] != tasknudge.StaffNotice {
		t.Fatalf("nudges = %v, want one staff-notice nudge", calls)
	}

	// #2267: she is told through the Staff-notice outbox, and the row
	// names who sent it.
	var recipient, kind, triggeredBy, status string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT recipient_staff_id::text, kind::text, triggered_by_staff_id::text, status::text
		   FROM staff_notice_outbox WHERE subject_id = $1 AND practice_id = $2`,
		created.OfferID, f.practiceID,
	).Scan(&recipient, &kind, &triggeredBy, &status); err != nil {
		t.Fatalf("read staff_notice_outbox: %v", err)
	}
	if recipient != f.doulaID || kind != "offer_received" || triggeredBy != f.ownerID || status != outboxPending {
		t.Fatalf("staff notice = (%s, %s, %s, %s), want (%s, offer_received, %s, pending)",
			recipient, kind, triggeredBy, status, f.doulaID, f.ownerID)
	}

	// #3105: the ledger entry names the Doula, so six Offers can be told apart.
	if attached := f.offerSentAttached(t); attached == nil || *attached != f.doulaID {
		t.Fatalf("offer_sent attachedStaffId = %v, want %s", attached, f.doulaID)
	}
}

// offerSentAttached is the Doula id the Engagement's offer_sent entry names, nil when it names none.
func (f fixture) offerSentAttached(t *testing.T) *string {
	t.Helper()
	var attached *string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT diff ->> 'attachedStaffId' FROM activity WHERE subject_id = $1 AND action = 'offer_sent'`,
		f.engagementID,
	).Scan(&attached); err != nil {
		t.Fatalf("read the offer_sent entry: %v", err)
	}
	return attached
}

func TestCreateHandler_EmailTargetOfferSentNamesNoOne(t *testing.T) {
	f := newFixture(t)
	fee := int64(52000)

	f.makeOffer(t, emailOfferBody("renata@example.com", &fee))

	if attached := f.offerSentAttached(t); attached != nil {
		t.Fatalf("offer_sent attachedStaffId = %q, want none for someone not yet Staff", *attached)
	}
}

// TestCreateHandler_ClientAreaPrefillsFromAddressLocality proves
// ADR-0017's ride-along: leaving clientArea blank prefills it from the
// Engagement's Client's address_locality, so an Admin isn't forced to
// retype it on every send.
func TestCreateHandler_ClientAreaPrefillsFromAddressLocality(t *testing.T) {
	f := newFixture(t)
	if _, err := f.db.Admin.ExecContext(t.Context(),
		`UPDATE clients SET address_locality = 'Brooklyn' WHERE id = (SELECT client_id FROM engagements WHERE id = $1)`,
		f.engagementID,
	); err != nil {
		t.Fatalf("set address_locality: %v", err)
	}

	body := offerBody(f.doulaID, 45000)
	body.ClientArea = ""
	offerID := f.makeOffer(t, body)

	var clientArea string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT client_area FROM engagement_offers WHERE id = $1`, offerID,
	).Scan(&clientArea); err != nil {
		t.Fatalf("read offer: %v", err)
	}
	if clientArea != "Brooklyn" {
		t.Fatalf("client_area = %q, want %q (prefilled from address_locality)", clientArea, "Brooklyn")
	}
}

// TestCreateHandler_BlankClientAreaWithNoAddressRefuses proves the
// prefill has a floor: with nothing typed and nothing to derive, the
// endpoint still requires clientArea rather than storing an empty string.
func TestCreateHandler_BlankClientAreaWithNoAddressRefuses(t *testing.T) {
	f := newFixture(t)
	body := offerBody(f.doulaID, 45000)
	body.ClientArea = ""

	resp := do(t, http.MethodPost, f.offersURL(), f.ownerSession, body)
	if resp.status != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", resp.status, http.StatusBadRequest)
	}
}

func TestCreateHandler_ToEmailTargetMintsInvitationAndOutbox(t *testing.T) {
	f := newFixture(t)
	fee := int64(52000)

	offerID := f.makeOffer(t, emailOfferBody("Renata@Example.com", &fee))

	var address, status, rolesCSV, employmentType string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT pi.address, pi.status::text, array_to_string(pi.roles, ','), pi.employment_type::text
		   FROM practice_invitations pi
		   JOIN engagement_offers o ON o.invitation_id = pi.id
		  WHERE o.id = $1`, offerID,
	).Scan(&address, &status, &rolesCSV, &employmentType); err != nil {
		t.Fatalf("read invitation: %v", err)
	}
	if address != "renata@example.com" {
		t.Fatalf("address = %q, want the normalized form", address)
	}
	if status != "pending" || rolesCSV != doulaRole || employmentType != contractorType {
		t.Fatalf("invitation = %s/%s/%s, want pending/doula/contractor", status, rolesCSV, employmentType)
	}

	token, code := outboxCredentials(t, f.db, offerID)
	if token == "" || len(code) != 6 {
		t.Fatalf("outbox credentials = %q/%q, want a token and a six-digit code", token, code)
	}
	if calls := f.enq.Calls(); len(calls) != 1 || calls[0] != tasknudge.EngagementOffer {
		t.Fatalf("nudges = %v, want one engagement-offer nudge", calls)
	}
}

// The code is mailed, never returned: an Owner must not be able to hand
// herself the credentials that open a mailbox she does not control.
func TestCreateHandler_EmailTargetResponseCarriesNoCredentials(t *testing.T) {
	f := newFixture(t)
	fee := int64(52000)

	resp := do(t, http.MethodPost, f.offersURL(), f.ownerSession, emailOfferBody("renata@example.com", &fee))
	var created map[string]any
	decode(t, resp, http.StatusCreated, &created)

	for _, key := range []string{"token", "inviteToken", "code", "accessCode"} {
		if _, present := created[key]; present {
			t.Fatalf("create response carries %q", key)
		}
	}
}

func TestCreateHandler_RefusesSecondOpenOfferToSameTarget(t *testing.T) {
	f := newFixture(t)
	f.makeOffer(t, offerBody(f.doulaID, 45000))
	fee := int64(45000)
	f.makeOffer(t, emailOfferBody(testAddress, &fee))

	for field, body := range map[string]offer.CreateRequest{
		"staffId": offerBody(f.doulaID, 45000),
		"email":   emailOfferBody(testAddress, &fee),
	} {
		var refused apierr.APIError
		decode(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession, body), http.StatusConflict, &refused)
		if refused.Details[field] == "" || refused.Details[field] != refused.Message {
			t.Errorf("%s: refusal = %+v, want the reason against that field", field, refused)
		}
	}
}

// An Offer that has quietly run out is not a duplicate: the expiry flips
// on the way past and the fresh Offer lands.
func TestCreateHandler_ReoffersAfterTheFirstExpires(t *testing.T) {
	f := newFixture(t)
	first := f.makeOffer(t, offerBody(f.doulaID, 45000))
	expireOffer(t, f.db, first)

	f.makeOffer(t, offerBody(f.doulaID, 45000))

	if state, _ := offerState(t, f.db, first); state != stateExpired {
		t.Fatalf("first offer state = %q, want expired", state)
	}
}

func TestCreateHandler_Validation(t *testing.T) {
	f := newFixture(t)
	employeeID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-employee-doula", []string{doulaRole}, employeeType)
	adminOnlyID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin-only", []string{"admin"}, employeeType)
	fee := int64(45000)

	cases := []struct {
		name string
		body offer.CreateRequest
		want int
	}{
		{"no target", offer.CreateRequest{ClientFirstInitial: "R", ClientArea: "N", DueDate: testDueDate}, http.StatusBadRequest},
		{"both targets", offer.CreateRequest{StaffID: f.doulaID, Email: "a@b.test", ClientFirstInitial: "R", ClientArea: "N", DueDate: testDueDate}, http.StatusBadRequest},
		{"no initial", offer.CreateRequest{StaffID: f.doulaID, ClientArea: "N", DueDate: testDueDate}, http.StatusBadRequest},
		{"no area", offer.CreateRequest{StaffID: f.doulaID, ClientFirstInitial: "R", DueDate: testDueDate}, http.StatusBadRequest},
		{"no due date", offer.CreateRequest{StaffID: f.doulaID, ClientFirstInitial: "R", ClientArea: "N"}, http.StatusBadRequest},
		{"contractor with no fee", offer.CreateRequest{StaffID: f.doulaID, ClientFirstInitial: "R", ClientArea: "N", DueDate: testDueDate}, http.StatusBadRequest},
		{"employee with a fee", offer.CreateRequest{StaffID: employeeID, AmountCents: &fee, ClientFirstInitial: "R", ClientArea: "N", DueDate: testDueDate}, http.StatusBadRequest},
		{"target is not a doula", offerBody(adminOnlyID, 45000), http.StatusBadRequest},
		{"target is not at this practice", offerBody("11111111-1111-1111-1111-111111111111", 45000), http.StatusBadRequest},
		{"target is not a uuid", offerBody("not-a-uuid", 45000), http.StatusBadRequest},
		{"email target with no fee", emailOfferBody("new@example.test", nil), http.StatusBadRequest},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tc.body.GetsWork = offer.GetsWorkFirstYes
			expectStatus(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession, tc.body), tc.want)
		})
	}
}

// An employee target takes no fee and is accepted without one -- the
// Offer settles her claim on the work, not her price for it.
func TestCreateHandler_EmployeeTargetNeedsNoFee(t *testing.T) {
	f := newFixture(t)
	employeeID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-employee-doula", []string{doulaRole}, employeeType)

	body := offerBody(employeeID, 0)
	body.AmountCents = nil
	f.makeOffer(t, body)
}

func TestCreateHandler_RefusesEmailTargetWhoAlreadyHoldsMembership(t *testing.T) {
	f := newFixture(t)
	fee := int64(45000)

	expectStatus(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession,
		emailOfferBody("uid-doula@example.com", &fee)), http.StatusConflict)
}

func TestCreateHandler_RefusesCompletedOrMissingEngagement(t *testing.T) {
	f := newFixture(t)
	expectStatus(t, do(t, http.MethodPost,
		f.srv+"/api/practices/"+f.practiceID+"/engagements/11111111-1111-1111-1111-111111111111/offers",
		f.ownerSession, offerBody(f.doulaID, 45000)), http.StatusNotFound)
	expectStatus(t, do(t, http.MethodPost,
		f.srv+"/api/practices/"+f.practiceID+"/engagements/not-a-uuid/offers",
		f.ownerSession, offerBody(f.doulaID, 45000)), http.StatusBadRequest)
	noArea := offerBody(f.doulaID, 45000)
	noArea.ClientArea = ""
	expectStatus(t, do(t, http.MethodPost,
		f.srv+"/api/practices/"+f.practiceID+"/engagements/11111111-1111-1111-1111-111111111111/offers",
		f.ownerSession, noArea), http.StatusNotFound)

	completeEngagement(t, f)
	expectStatus(t, do(t, http.MethodPost, f.offersURL(), f.ownerSession, offerBody(f.doulaID, 45000)),
		http.StatusConflict)
}

func TestCreateHandler_RefusesInvalidBodyAndNonPrivilegedCaller(t *testing.T) {
	f := newFixture(t)

	req := do(t, http.MethodPost, f.offersURL(), f.ownerSession, "not an object")
	expectStatus(t, req, http.StatusBadRequest)

	expectStatus(t, do(t, http.MethodPost, f.offersURL(), f.doulaSession, offerBody(f.doulaID, 45000)),
		http.StatusForbidden)
}

// TestCreateHandler_RefusesAnOfferToTheSender is #1598: nobody offers
// herself work (ADR-0008's amendment on #1515). The Owner here also holds
// the Doula role, so every other check on a Staff target would admit her
// -- the refusal is the comparison with the actor and nothing else. It
// names the field and the reason (docs/api-design.md section 7 rule 4),
// and it writes nothing: no Offer, and no offer_sent entry on the
// Engagement's ledger.
func TestCreateHandler_RefusesAnOfferToTheSender(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Solo Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "uid-owner", []string{ownerRole, doulaRole}, employeeType)
	srv, session := newServer(t, db, "uid-owner", &tasknudge.FakeEnqueuer{})
	t.Cleanup(srv.Close)
	_, engagementID := testdb.SeedEngagement(t, db, practiceID)
	url := srv.URL + "/api/practices/" + practiceID + "/engagements/" + engagementID + "/offers"
	fee := int64(45000)
	byStaffID := offerBody(ownerID, 0)
	byStaffID.AmountCents = nil

	cases := []struct {
		name  string
		body  offer.CreateRequest
		field string
		want  string
	}{
		{"by staff id", byStaffID, "staffId", offer.MsgTargetIsSender},
		// Her own address, in another case: the email path compares the
		// normalized address, so it is the same refusal and not the
		// "already holds a membership" 409, which would tell her to offer
		// the work to that Staff member -- herself.
		{"by her own email address", emailOfferBody("UID-Owner@example.com", &fee), "email", offer.MsgTargetAddressIsSender},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resp := do(t, http.MethodPost, url, session, tc.body)
			expectStatus(t, resp, http.StatusBadRequest)
			refusal := decodeRefusal(t, resp)
			if refusal.Code != apierr.CodeInvalidArgument {
				t.Fatalf("code = %q, want %q", refusal.Code, apierr.CodeInvalidArgument)
			}
			if got := refusal.Details[tc.field]; got != tc.want {
				t.Fatalf("details[%q] = %q, want %q", tc.field, got, tc.want)
			}

			offers, invitations, outbox := offerRowCounts(t, db, engagementID, "uid-owner@example.com")
			if offers != 0 || invitations != 0 || outbox != 0 {
				t.Fatalf("a refused offer wrote rows: offers=%d invitations=%d outbox=%d", offers, invitations, outbox)
			}
			var entries int
			if err := db.Admin.QueryRowContext(t.Context(),
				`SELECT count(*) FROM activity WHERE subject_id = $1 AND action = 'offer_sent' AND diff ? 'offerId'`, engagementID,
			).Scan(&entries); err != nil {
				t.Fatalf("count offer_sent entries: %v", err)
			}
			if entries != 0 {
				t.Fatalf("offer_sent entries = %d, want 0", entries)
			}
		})
	}
}

// offerRowCounts reads back the three things #862's AC says a refused
// Offer must never write: the engagement_offers row, a
// practice_invitations row for address (email-target path only), and the
// engagement_offer_outbox row that would carry it to Mailgun.
func offerRowCounts(t *testing.T, db *testdb.DB, engagementID, address string) (offers, invitations, outbox int) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM engagement_offers WHERE engagement_id = $1`, engagementID,
	).Scan(&offers); err != nil {
		t.Fatalf("count engagement_offers: %v", err)
	}
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM practice_invitations WHERE lower(address) = $1`, mailsuppress.Normalize(address),
	).Scan(&invitations); err != nil {
		t.Fatalf("count practice_invitations: %v", err)
	}
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM engagement_offer_outbox eoo JOIN engagement_offers eo ON eo.id = eoo.offer_id WHERE eo.engagement_id = $1`,
		engagementID,
	).Scan(&outbox); err != nil {
		t.Fatalf("count engagement_offer_outbox: %v", err)
	}
	return offers, invitations, outbox
}

// TestCreateHandler_RefusesSuppressedStaffTarget is #862's AC for the
// on-file Staff address: closer to #789's stored-record case than
// #861's, so this is a 409 FAILED_PRECONDITION rather than a 400 field
// error, but it shares #861's wording (staffauth.MsgAddressBlocked) and
// its "nothing written" proof.
func TestCreateHandler_RefusesSuppressedStaffTarget(t *testing.T) {
	f := newFixture(t)
	const doulaAddress = "uid-doula@example.com"
	if err := mailsuppress.Record(t.Context(), f.db.Admin, doulaAddress, mailsuppress.CauseBounce, "evt-862-staff"); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}

	resp := do(t, http.MethodPost, f.offersURL(), f.ownerSession, offerBody(f.doulaID, 45000))
	if resp.status != http.StatusConflict {
		t.Fatalf("status = %d, want %d: %s", resp.status, http.StatusConflict, resp.body)
	}
	refusal := decodeRefusal(t, resp)
	if refusal.Code != apierr.CodeFailedPrecondition {
		t.Fatalf("code = %q, want FAILED_PRECONDITION", refusal.Code)
	}
	if refusal.Details["email"] != staffauth.MsgAddressBlocked {
		t.Fatalf("details = %v, want an email entry naming Blocked email addresses", refusal.Details)
	}

	offers, _, outbox := offerRowCounts(t, f.db, f.engagementID, doulaAddress)
	if offers != 0 {
		t.Fatalf("engagement_offers rows = %d, want 0 for a refused offer", offers)
	}
	if outbox != 0 {
		t.Fatalf("engagement_offer_outbox rows = %d, want 0 for a refused offer", outbox)
	}
	if len(f.enq.Calls()) != 0 {
		t.Fatalf("nudges fired = %v, want none for a refused offer", f.enq.Calls())
	}
}

// TestCreateHandler_RefusesSuppressedEmailTarget is #862's AC for the
// fresh request-body address: closer to #861's own shape, a 400 field
// error naming the same wording. No practice_invitations row is minted
// for it -- MintInvitation must never run for a suppressed address.
func TestCreateHandler_RefusesSuppressedEmailTarget(t *testing.T) {
	f := newFixture(t)
	const address = "suppressed-offer@example.test"
	if err := mailsuppress.Record(t.Context(), f.db.Admin, address, mailsuppress.CauseBounce, "evt-862-email"); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}
	fee := int64(52000)

	resp := do(t, http.MethodPost, f.offersURL(), f.ownerSession, emailOfferBody(address, &fee))
	if resp.status != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d: %s", resp.status, http.StatusBadRequest, resp.body)
	}
	refusal := decodeRefusal(t, resp)
	if refusal.Code != apierr.CodeInvalidArgument {
		t.Fatalf("code = %q, want INVALID_ARGUMENT", refusal.Code)
	}
	if refusal.Details["email"] != staffauth.MsgAddressBlocked {
		t.Fatalf("details = %v, want an email entry naming Blocked email addresses", refusal.Details)
	}

	offers, invitations, outbox := offerRowCounts(t, f.db, f.engagementID, address)
	if offers != 0 {
		t.Fatalf("engagement_offers rows = %d, want 0 for a refused offer", offers)
	}
	if invitations != 0 {
		t.Fatalf("practice_invitations rows = %d, want 0 -- MintInvitation must not run for a suppressed address", invitations)
	}
	if outbox != 0 {
		t.Fatalf("engagement_offer_outbox rows = %d, want 0 for a refused offer", outbox)
	}
	if len(f.enq.Calls()) != 0 {
		t.Fatalf("nudges fired = %v, want none for a refused offer", f.enq.Calls())
	}
}

// TestCreateHandler_ClearedSuppressionAllowsStaffTargetOffer is #862's
// other AC: a suppression cleared under #744 lets the same Offer through
// unchanged.
func TestCreateHandler_ClearedSuppressionAllowsStaffTargetOffer(t *testing.T) {
	f := newFixture(t)
	const doulaAddress = "uid-doula@example.com"
	if err := mailsuppress.Record(t.Context(), f.db.Admin, doulaAddress, mailsuppress.CauseBounce, "evt-862-staff-cleared"); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}
	if _, err := f.db.Admin.ExecContext(t.Context(),
		`UPDATE email_suppressions SET cleared_at = now() WHERE address = $1`, mailsuppress.Normalize(doulaAddress),
	); err != nil {
		t.Fatalf("clear suppression: %v", err)
	}

	f.makeOffer(t, offerBody(f.doulaID, 45000))
}

// TestCreateHandler_ClearedSuppressionAllowsEmailTargetOffer is the same
// claim for the email-target path.
func TestCreateHandler_ClearedSuppressionAllowsEmailTargetOffer(t *testing.T) {
	f := newFixture(t)
	const address = "cleared-offer@example.test"
	if err := mailsuppress.Record(t.Context(), f.db.Admin, address, mailsuppress.CauseBounce, "evt-862-email-cleared"); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}
	if _, err := f.db.Admin.ExecContext(t.Context(),
		`UPDATE email_suppressions SET cleared_at = now() WHERE address = $1`, mailsuppress.Normalize(address),
	); err != nil {
		t.Fatalf("clear suppression: %v", err)
	}
	fee := int64(52000)

	f.makeOffer(t, emailOfferBody(address, &fee))
}

// TestCreateHandler_AdminLeavesAnOwnersInvitationAlone is #4250: an emailed
// Offer rotates the address's pending Invitation to a Doula's, so an Admin
// must not send one to somebody an Owner has invited as an Owner.
func TestCreateHandler_AdminLeavesAnOwnersInvitationAlone(t *testing.T) {
	f := newFixture(t)
	testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin", []string{adminRole}, employeeType)
	if _, err := f.db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_invitations (practice_id, address, roles, employment_type, token_digest, invited_by, expires_at)
		 VALUES ($1, $2, '{owner}', 'employee', 'mailed', $3, now() + interval '1 day')`, f.practiceID, testAddress, f.ownerID); err != nil {
		t.Fatalf("seed the Owner's invitation: %v", err)
	}
	fee := int64(52000)

	refused := do(t, http.MethodPost, f.offersURL(), seedSessionFor(t, f.db, "uid-admin"), emailOfferBody(testAddress, &fee))

	expectStatus(t, refused, http.StatusForbidden)
	if got := decodeRefusal(t, refused); got.Code != apierr.CodeForbidden || got.Details["email"] != staffauth.MsgInvitedAsOwner {
		t.Fatalf("refusal = %+v, want FORBIDDEN on the email", got)
	}
	left := testdb.Scalar[string](t, f.db.Admin,
		`SELECT array_to_string(roles, ',') || '/' || token_digest FROM practice_invitations WHERE address = $1`, testAddress)
	if left != "owner/mailed" {
		t.Fatalf("invitation = %s, want it left as the Owner sent it", left)
	}

	f.makeOffer(t, emailOfferBody(testAddress, &fee))
}
