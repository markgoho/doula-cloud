package client_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func seedInvoiceDue(t *testing.T, db *testdb.DB, practiceID, contractID, status string, amountCents int64, dueIn string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO invoices (practice_id, contract_id, stripe_payment_intent_id, status, amount_cents, reference, due_at, paid_at, billing_mode)
		 VALUES ($1, $2, gen_random_uuid()::text, $3::invoice_status, $4, gen_random_uuid()::text, now() + $5::interval,
		         CASE WHEN $3::invoice_status = 'paid' THEN now() END, 'stripe')`,
		practiceID, contractID, status, amountCents, dueIn,
	); err != nil {
		t.Fatalf("seed invoice: %v", err)
	}
}

type standingFixture struct {
	ClientID, Open, Finished string
}

func (c *cast) seedStanding(t *testing.T) standingFixture {
	t.Helper()
	clientID, open := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille, "camille@example.com", stateActive)
	finished := seedEngagementForClient(t, c.DB, clientID, c.PracticeID, stateCompleted, kindPostpartum)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`UPDATE engagements SET due_date = '2027-03-14', birth_outcome = 'live_birth', pregnancy_ended_on = '2027-03-10', babies = 2, babies_born_alive = 1 WHERE id = $1`, open,
	); err != nil {
		t.Fatalf("set standing: %v", err)
	}
	testdb.SeedGrantedAttachment(t, c.DB, open, c.EmployeeID)
	testdb.SeedGrantedAttachment(t, c.DB, open, c.AttachedID)
	seedInvoiceDue(t, c.DB, c.PracticeID, seedClientContract(t, c.DB, open, "sent"), openInvoiceStatus, 30000, "30 days")
	signed := seedClientContract(t, c.DB, finished, contractSigned)
	seedInvoiceDue(t, c.DB, c.PracticeID, signed, openInvoiceStatus, 20000, "-10 days")
	seedInvoiceDue(t, c.DB, c.PracticeID, signed, "paid", 99900, "-40 days")
	return standingFixture{ClientID: clientID, Open: open, Finished: finished}
}

func TestDetailHandler_ServesCreatedAtAndEveryEngagementsStandingWithMoneyToWhoMayRead(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)

	for _, reader := range []struct{ Name, UID string }{{ownerRole, c.OwnerUID}, {adminRole, c.AdminUID}, {castEmployee, c.EmployeeUID}} {
		t.Run(reader.Name, func(t *testing.T) {
			out := c.detailOf(t, reader.UID, f.ClientID)

			if out.CreatedAt.IsZero() {
				t.Fatalf("createdAt = %v, want the record's own", out.CreatedAt)
			}
			if len(out.Engagements) != 2 || out.Engagements[0].EngagementID != f.Open || out.Engagements[1].EngagementID != f.Finished {
				t.Fatalf("engagements = %+v, want the open one then the finished one", out.Engagements)
			}
			open, finished := out.Engagements[0], out.Engagements[1]
			if open.DueDate == nil || *open.DueDate != "2027-03-14" || open.PregnancyEndedOn == nil || *open.PregnancyEndedOn != "2027-03-10" || open.BirthOutcome == nil || *open.BirthOutcome != testLiveBirth ||
				open.Babies == nil || *open.Babies != 2 || open.BabiesBornAlive == nil || *open.BabiesBornAlive != 1 {
				t.Fatalf("open standing = %+v", open)
			}
			if len(open.Doulas) != 2 || open.Doulas[0].Name == "" {
				t.Fatalf("doulas = %+v, want both Doulas by name", open.Doulas)
			}
			if open.Contract == nil || open.Contract.State != contractSent || open.Contract.SentAt == nil || open.Contract.SignedAt != nil {
				t.Fatalf("open contract = %+v, want sent with the day it was sent", open.Contract)
			}
			if finished.Contract == nil || finished.Contract.State != contractSigned || finished.Contract.SignedAt == nil || finished.Contract.SentAt != nil {
				t.Fatalf("finished contract = %+v, want signed with the day it was signed and no other day (#3214)", finished.Contract)
			}
			if finished.EndedAt != nil || len(finished.Doulas) != 0 {
				t.Fatalf("finished = %+v, want no ended day on the ledger and no Doula", finished)
			}
			if open.OwedCents == nil || *open.OwedCents != 30000 || open.OverdueCents == nil || *open.OverdueCents != 0 || open.OldestOverdueDays != nil {
				t.Fatalf("open money = %v/%v/%v, want 30000 owed and none late", open.OwedCents, open.OverdueCents, open.OldestOverdueDays)
			}
			if finished.OwedCents == nil || *finished.OwedCents != 20000 || finished.OverdueCents == nil || *finished.OverdueCents != 20000 {
				t.Fatalf("finished money = %v/%v, want 20000 owed and late", finished.OwedCents, finished.OverdueCents)
			}
			if finished.OldestOverdueDays == nil || *finished.OldestOverdueDays != 10 {
				t.Fatalf("finished oldest overdue = %v, want 10 days", finished.OldestOverdueDays)
			}
			if out.Owed == nil || out.Owed.Cents != 50000 || out.Owed.OldestOverdueDays != 10 {
				t.Fatalf("owed = %+v, want every Engagement's, the finished one included", out.Owed)
			}
		})
	}
}

func TestDetailHandler_ServesEachOpenEngagementsNextVisitAndItsNewMessages(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	soon := time.Now().UTC().Add(48 * time.Hour).Truncate(time.Second)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $3, $4), ($1, $3, $5), ($1, $3, $6), ($2, $3, $4)`,
		f.Open, f.Finished, c.EmployeeID, soon.Add(72*time.Hour), soon, time.Now().UTC().Add(-48*time.Hour)); err != nil {
		t.Fatalf("seed visits: %v", err)
	}
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO messages (engagement_id, sender_type, sender_id, body, created_at) VALUES
		   ($1, 'client', $2, 'Before', now() - interval '3 hours'),
		   ($1, 'staff', $3, 'Reply', now() - interval '2 hours'),
		   ($1, 'client', $2, 'One', now() - interval '1 hour'),
		   ($1, 'client', $2, 'Two', now())`,
		f.Open, f.ClientID, c.EmployeeID); err != nil {
		t.Fatalf("seed messages: %v", err)
	}

	out := c.detailOf(t, c.OwnerUID, f.ClientID)

	open, finished := out.Engagements[0], out.Engagements[1]
	if open.NextVisitAt == nil || !open.NextVisitAt.Equal(soon) {
		t.Fatalf("open nextVisitAt = %v, want the soonest Visit to come, %v", open.NextVisitAt, soon)
	}
	if open.NewMessages != 2 {
		t.Fatalf("open newMessages = %d, want the two since the Staff reply", open.NewMessages)
	}
	if finished.NextVisitAt != nil || finished.NewMessages != 0 {
		t.Fatalf("finished = %v/%d, want no next Visit on ended care and no Messages", finished.NextVisitAt, finished.NewMessages)
	}
}

// A Visit still going on (#3935) is the next one.
func TestNextVisit_IsTheOneStillGoingOn(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	began := time.Now().UTC().Add(-4 * time.Hour).Truncate(time.Second)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, scheduled_end_at) VALUES ($1, $2, $3, $4), ($1, $2, $5, NULL)`,
		f.Open, c.EmployeeID, began, began.Add(8*time.Hour), began.Add(48*time.Hour)); err != nil {
		t.Fatalf("seed visits: %v", err)
	}

	open := c.detailOf(t, c.OwnerUID, f.ClientID).Engagements[0]

	if open.NextVisitAt == nil || !open.NextVisitAt.Equal(began) {
		t.Fatalf("nextVisitAt = %v, want %v, the one going on", open.NextVisitAt, began)
	}
}

func TestDetailHandler_ContractorReadsOnlyAttachedEngagementsAndNoMoney(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)

	raw := c.rawDetail(t, c.AttachedUID, f.ClientID)
	if _, ok := raw[orderOwed]; ok {
		t.Fatal("owed is present for a contractor Doula; ADR-0008 refuses her money")
	}
	engagements, _ := raw["engagements"].([]any)
	if len(engagements) != 1 {
		t.Fatalf("engagements = %v, want only the one she is attached to", engagements)
	}
	line, _ := engagements[0].(map[string]any)
	if line["engagementId"] != f.Open {
		t.Fatalf("engagement = %v, want %s", line["engagementId"], f.Open)
	}
	for _, key := range []string{"owedCents", "overdueCents", "oldestOverdueDays", "owedDueAt"} {
		if _, ok := line[key]; ok {
			t.Fatalf("%s is present for a contractor Doula", key)
		}
	}
	if line["contract"] == nil || line["dueDate"] == nil {
		t.Fatalf("line = %v, want the standing that is not money", line)
	}
}

func TestDetailHandler_ServesTheDateOfBirthAsADateString(t *testing.T) {
	c := newCast(t)
	id := c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd, DOB: "1992-06-18"})
	blank := c.seedPerson(t, person{Given: "Mira"})

	if got := c.detailOf(t, c.OwnerUID, id).DateOfBirth; got != "1992-06-18" {
		t.Fatalf("dateOfBirth = %q, want 1992-06-18", got)
	}
	if got := c.detailOf(t, c.OwnerUID, blank).DateOfBirth; got != "" {
		t.Fatalf("dateOfBirth = %q, want blank for a Client with none", got)
	}
}

func TestDetailHandler_ContractorWithNoAttachmentIsRefused(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)

	srv, session := c.serve(t, c.StrangerUID)
	defer srv.Close()
	resp := authedGet(t, session, c.url(srv, "/clients/"+f.ClientID))
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

func TestDetailHandler_AnAttachedContractorReadsHerClientAndIsRefusedAnother(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	other, _ := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Mira", "mira@example.com", stateActive)

	if got := c.detailOf(t, c.AttachedUID, f.ClientID).GivenName; got != givenCamille {
		t.Fatalf("givenName = %q, want %q", got, givenCamille)
	}
	srv, session := c.serve(t, c.AttachedUID)
	defer srv.Close()
	resp := authedGet(t, session, c.url(srv, "/clients/"+other))
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

func TestDetailHandler_ServesAVoidedByErasureContractAndABareEngagement(t *testing.T) {
	c := newCast(t)
	clientID, engagementID := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille, "camille@example.com", stateActive)
	bare := seedEngagementForClient(t, c.DB, clientID, c.PracticeID, stateActive, kindPostpartum)
	contractID := seedClientContract(t, c.DB, engagementID, "draft")
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`UPDATE contracts SET status = 'voided', voided_at = now(), voided_by_erasure = true WHERE id = $1`, contractID,
	); err != nil {
		t.Fatalf("void by erasure: %v", err)
	}

	out := c.detailOf(t, c.OwnerUID, clientID)
	byID := map[string]client.RecordEngagement{}
	for _, e := range out.Engagements {
		byID[e.EngagementID] = e
	}
	voided := byID[engagementID].Contract
	if voided == nil || voided.State != contractVoided || !voided.VoidedByErasure || voided.SentAt != nil || voided.SignedAt != nil {
		t.Fatalf("contract = %+v, want voided by erasure", voided)
	}
	if byID[bare].Contract != nil || byID[bare].OwedCents == nil || *byID[bare].OwedCents != 0 {
		t.Fatalf("bare engagement = %+v, want no Contract and nothing owed", byID[bare])
	}
}

func TestDetailHandler_OwedLeavesOutAnInvoiceWithAPaymentOnItsWay(t *testing.T) {
	c := newCast(t)
	clientID, engagementID := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille, "camille@example.com", stateActive)
	contractID := seedClientContract(t, c.DB, engagementID, contractSigned)
	seedInvoiceDue(t, c.DB, c.PracticeID, contractID, openInvoiceStatus, 10000, "-3 days")
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`UPDATE invoices SET payment_processing_since = now() WHERE contract_id = $1`, contractID,
	); err != nil {
		t.Fatalf("mark processing: %v", err)
	}

	out := c.detailOf(t, c.OwnerUID, clientID)
	if out.Owed == nil || out.Owed.Cents != 0 || out.Owed.OldestOverdueDays != 0 {
		t.Fatalf("owed = %+v, want nothing: the payment is on its way", out.Owed)
	}
}

func TestDetailHandler_RequestsSetWaitingAndStandingRefusalsApart(t *testing.T) {
	c := newCast(t)
	clientID := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	seedPendingRequest(t, c.DB, c.PracticeID, clientID, c.OwnerID, kindBirth)
	seedRefusedRequest(t, c.DB, c.PracticeID, clientID, c.OwnerID, kindPostpartum)

	supersededID := testdb.SeedNamedClient(t, c.DB, c.PracticeID, "Mira", "mira@example.com")
	seedRefusedRequest(t, c.DB, c.PracticeID, supersededID, c.OwnerID, kindBirth)
	seedPendingRequest(t, c.DB, c.PracticeID, supersededID, c.OwnerID, kindBirth)

	engagedID := testdb.SeedNamedClient(t, c.DB, c.PracticeID, "Alma", "alma@example.com")
	seedRefusedRequest(t, c.DB, c.PracticeID, engagedID, c.OwnerID, kindBirth)
	seedEngagementForClient(t, c.DB, engagedID, c.PracticeID, stateActive, kindBirth)

	read := func(id string) client.RecordRequests {
		out := c.detailOf(t, c.OwnerUID, id)
		return out.Requests
	}

	got := read(clientID)
	if len(got.Waiting) != 1 || got.Waiting[0].Kind != kindBirth || got.Waiting[0].RequestedByName == "" || got.Waiting[0].DecidedAt != nil {
		t.Fatalf("waiting = %+v, want the one birth request with who asked", got.Waiting)
	}
	if len(got.Refused) != 1 || got.Refused[0].Kind != kindPostpartum || got.Refused[0].DecidedByName == nil || got.Refused[0].DecidedAt == nil || got.Refused[0].Reason == nil || *got.Refused[0].Reason != "not now" {
		t.Fatalf("refused = %+v, want the postpartum refusal with who, when and why", got.Refused)
	}
	if again := read(supersededID); len(again.Refused) != 0 || len(again.Waiting) != 1 {
		t.Fatalf("superseded = %+v, want the refusal dropped once a newer request of its kind exists", again)
	}
	if engaged := read(engagedID); len(engaged.Refused) != 0 {
		t.Fatalf("engaged = %+v, want the refusal dropped once care of its kind exists", engaged)
	}
}

func TestDetailHandler_ContractorReadsNoWaitingOrRefusedRequests(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	seedPendingRequest(t, c.DB, c.PracticeID, f.ClientID, c.OwnerID, kindBirth)
	seedRefusedRequest(t, c.DB, c.PracticeID, f.ClientID, c.OwnerID, kindPostpartum)

	out := c.detailOf(t, c.AttachedUID, f.ClientID)
	if len(out.Requests.Waiting) != 0 || len(out.Requests.Refused) != 0 {
		t.Fatalf("requests = %+v, want both empty: they have no Engagement for her to be attached to", out.Requests)
	}
	if out.Requests.Waiting == nil || out.Requests.Refused == nil {
		t.Fatal("requests lists must be [], never null")
	}
}

func TestDetailHandler_MergedRecordRedirectGainsNothing(t *testing.T) {
	c := newCast(t)
	absorbed := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	survivor := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "other@example.com")
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`UPDATE clients SET merged_into = $2, merged_at = $3 WHERE id = $1`, absorbed, survivor, time.Now(),
	); err != nil {
		t.Fatalf("tombstone: %v", err)
	}
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	resp := authedGet(t, session, c.url(srv, "/clients/"+absorbed))
	defer resp.Body.Close()
	raw := map[string]any{}
	if err := json.Unmarshal(reqtest.ReadBody(t, resp), &raw); err != nil {
		t.Fatalf("decode: %v", err)
	}
	for _, key := range []string{"createdAt", orderOwed, "requests"} {
		if _, ok := raw[key]; ok {
			t.Fatalf("%s is present on a merged record's redirect", key)
		}
	}
}
