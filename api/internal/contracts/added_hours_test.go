package contracts_test

import (
	"crypto/rand"
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/carelength"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visithours"
)

const (
	minutesKey        = "minutes"
	overnightKey      = "overnightMinutes"
	hoursPriceDollars = "$1,520.00"
	neverInvited      = "never invited"
)

const (
	addedAction     = "contract_hours_added"
	withdrawnAction = "contract_hours_withdrawn"
	agreedAction    = "contract_hours_agreed"
	noHours         = "00000000-0000-4000-8000-000000000000"
	holdAddedHours  = `SELECT 1 FROM contract_added_hours WHERE engagement_id = $1 FOR UPDATE`
)

// newHoursEnv is postpartum care whose Contract is signed at terms.
func newHoursEnv(t *testing.T, terms *contracts.ContractTerms) *raceEnv {
	t.Helper()
	e := newRaceEnv(t, postpartumCare(), viaScene(fixture.AlsoMounting(func(g *staffauth.GatedRouter, ir *idempotency.Router, _ *sql.DB) {
		engagement.Mount(g, ir)
	})))
	e.sellsAllWays()
	e.draftsAt(terms)
	e.Exec(`UPDATE contracts SET status = 'sent', sent_at = now() WHERE engagement_id = $1`, e.Engagement.ID)
	requireWon(t, e.firstSigns()(), http.StatusOK)
	return e
}

func (e *raceEnv) priceNow() int64 {
	e.T.Helper()
	return testdb.Scalar[int64](e.T, e.DB.Admin, `SELECT amount_cents FROM contracts WHERE engagement_id = $1 ORDER BY created_at DESC LIMIT 1`, e.Engagement.ID)
}

func (e *raceEnv) addsAt(as reqtest.Option, minutes, overnight, price int64) act {
	return e.act(http.MethodPost, e.contractURL("/added-hours"), as, reqtest.Header("Idempotency-Key", rand.Text()),
		reqtest.JSON(contracts.PostAddedHoursRequest{Minutes: &minutes, OvernightMinutes: &overnight, ContractAmountCents: price}))
}

func (e *raceEnv) adds(as reqtest.Option, minutes, overnight int64) act {
	return e.addsAt(as, minutes, overnight, e.priceNow())
}

func (e *raceEnv) withdraws(id string) act {
	return e.act(http.MethodPost, e.contractURL("/added-hours/"+id+"/withdraw"), e.as)
}

func (e *raceEnv) agrees(name, ip, id string) act {
	return e.act(http.MethodPost, e.portalURL("/added-hours/sign"), e.AsClient,
		reqtest.JSON(contracts.SignAddedHoursRequest{FullLegalName: name, Attestation: true, AddedHoursID: id}),
		reqtest.Header("Idempotency-Key", "hours key of "+name), reqtest.Header("X-Forwarded-For", ip+", 74.125.210.71"))
}

func (e *raceEnv) completes() act {
	return e.act(http.MethodPatch, e.PracticeURL("/engagements/"+e.Engagement.ID+"/status"), e.SignedIn,
		reqtest.JSON(map[string]any{"status": "completed", "endingReason": "care_complete"}))
}

func (e *raceEnv) seedAdded(minutes, overnight int64) contracts.AddedHours {
	e.T.Helper()
	added := contractIn(e.T, e.adds(e.SignedIn, minutes, overnight)(), http.StatusCreated).AddedHours
	return added[len(added)-1]
}

func contractIn(t *testing.T, got raceAnswer, want int) contracts.ContractResponse {
	t.Helper()
	requireWon(t, got, want)
	var out contracts.ContractResponse
	if err := json.Unmarshal(got.body, &out); err != nil {
		t.Fatalf("read %s: %v", got, err)
	}
	return out
}

func (e *raceEnv) requireHoursChanged(got raceAnswer) contracts.ContractResponse {
	e.T.Helper()
	return e.requireRefusal(got, contracts.MsgHoursChanged)
}

func (e *raceEnv) requireBought(minutes, overnight, price int64) {
	e.T.Helper()
	tx := e.DB.BeginAs(e.T, testdb.Practice(e.Practice.ID))
	defer func() { _ = tx.Rollback() }()
	var gotMinutes, gotOvernight int64
	if err := tx.QueryRowContext(e.T.Context(), `SELECT minutes, overnight_minutes FROM engagement_hours_bought($1)`, e.Engagement.ID).Scan(&gotMinutes, &gotOvernight); err != nil {
		e.T.Fatalf("read hours bought: %v", err)
	}
	if gotMinutes != minutes || gotOvernight != overnight || e.priceNow() != price {
		e.T.Errorf("bought %d and %d minutes for %d cents, want %d and %d for %d", gotMinutes, gotOvernight, e.priceNow(), minutes, overnight, price)
	}
}

func TestAddedHours_FromAddingToAgreeing(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	e.Exec(`UPDATE practice_postpartum_hours SET hourly_cents = 9900, overnight_hourly_cents = 9900`)
	original := testdb.Scalar[string](t, e.DB.Admin, `SELECT signed_pdf_object_path FROM contracts WHERE engagement_id = $1`, e.Engagement.ID)
	originalBytes := string(e.docs.puts[0])

	out := contractIn(t, e.adds(e.SignedIn, 600, 120)(), http.StatusCreated)

	added := out.AddedHours[0]
	if len(out.AddedHours) != 1 || added.State != contracts.AddedHoursWaiting || added.Added.By != e.Staff.Name || added.Agreed != nil || added.Withdrawn != nil ||
		*added.HourlyCents != hourlyCents || *added.OvernightHourlyCents != overnightCents ||
		*added.AmountCents != 56000 || *added.ContractAmountBeforeCents != 152000 || *added.ContractAmountAfterCents != 208000 {
		t.Errorf("added hours = %+v, want them priced at the Contract's own rates", added)
	}
	e.requireBought(1440, 480, 152000)
	e.requireDiff(addedAction, map[string]int64{minutesKey: 600, overnightKey: 120})
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM contract_notice_outbox WHERE kind = 'hours_added' AND triggered_by_staff_id = $1`, e.Staff.ID); n != 1 {
		t.Errorf("mails queued = %d, want 1", n)
	}

	read := reqtest.Expect[contracts.ContractResponse](t, http.MethodGet, e.portalURL(""), http.StatusOK, e.AsClient)
	want := []carehours.Term{
		{Label: "Hours, daytime", Value: "10 hours at $45.00 an hour"},
		{Label: "Hours, overnight", Value: "2 hours at $55.00 an hour"},
		{Label: "Price of these hours", Value: "$560.00"},
		{Label: "Your contract price before", Value: hoursPriceDollars},
		{Label: "Your new contract price", Value: "$2,080.00"},
	}
	if len(read.AddedHours) != 1 || !slices.Equal(read.AddedHours[0].Terms, want) || read.AddedHours[0].Added.By != "" {
		t.Errorf("the Client reads %+v, want %v and no name", read.AddedHours, want)
	}

	glance := func() *contracts.AddedHours {
		tx := e.DB.BeginAs(t, testdb.Client(e.Engagement.Client.ID))
		defer func() { _ = tx.Rollback() }()
		glance, _, err := contracts.ClientContractGlance(t.Context(), tx, e.Engagement.ID)
		if err != nil {
			t.Fatalf("read the glance: %v", err)
		}
		return glance.WaitingHours
	}
	if got := glance(); got == nil || got.ID != added.ID || *got.AmountCents != 56000 {
		t.Errorf("glance = %+v, want the hours that wait", got)
	}

	signed := contractIn(t, e.agrees(secondSigner, secondIP, added.ID)(), http.StatusOK)

	if a := signed.AddedHours[0]; a.State != contracts.AddedHoursAgreed || a.Agreed == nil || a.Agreed.By != secondSigner || *signed.AmountCents != 208000 {
		t.Errorf("after agreeing = %+v", signed)
	}
	if signed.Values[priceKey] != hoursPriceDollars || signed.PostpartumHours.Minutes != 1440 || signed.AmountChangedAt == nil {
		t.Errorf("the signed words now state %q and %d minutes, want what was signed", signed.Values[priceKey], signed.PostpartumHours.Minutes)
	}
	if got := glance(); got != nil {
		t.Errorf("glance = %+v, want none waiting", got)
	}
	e.requireBought(2040, 600, 208000)
	e.requireDiff(agreedAction, map[string]int64{minutesKey: 600, overnightKey: 120})
	if n := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE action = $1 AND actor_client_id = $2`, agreedAction, e.Engagement.Client.ID); n != 1 {
		t.Errorf("agreements by the Client = %d, want 1", n)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM contract_added_hours h JOIN contracts c ON c.id = h.contract_id
		  WHERE h.signer_full_name = $1 AND h.signer_attestation AND h.signer_ip = $2 AND h.signed_at = c.amount_changed_at AND c.signer_full_name = $3 AND c.signed_pdf_object_path = $4`,
		secondSigner, secondIP, firstSigner, original); n != 1 {
		t.Error("the signature is not stored on the hours alone")
	}

	if len(e.docs.puts) != 2 {
		t.Fatalf("documents = %d, want the Contract's and one for the hours", len(e.docs.puts))
	}
	text := pdftext.Text(e.docs.puts[1])
	for _, line := range []string{
		"Hours added to a contract", "Practice: " + e.Practice.Name, "Contract signed on: ", "Hours, daytime: 10 hours at $45.00 an hour", "Price of these hours: $560.00",
		"Your new contract price: $2,080.00", "Contract version: 1", "Signed electronically by: " + secondSigner, "Signed on: ",
		"Confirmed: I agree to these hours and this price, and I am signing electronically",
	} {
		if !strings.Contains(text, line) {
			t.Errorf("signed record = %q, want %q", text, line)
		}
	}
	e.sweeps()
	requirePDF(t, e.portalURL("/pdf"), e.AsClient, originalBytes)
	requirePDF(t, e.contractURL("/added-hours/"+added.ID+"/pdf"), e.SignedIn, string(e.docs.puts[1]))
	requirePDF(t, e.portalURL("/added-hours/"+added.ID+"/pdf"), e.AsClient, string(e.docs.puts[1]))
}

// 45.01 an hour is not whole cents for a quarter of an hour, so two quarters
// each rounded alone would come to a cent less than half an hour.
func TestAddedHours_InTwoPartsCostWhatOneDoes(t *testing.T) {
	atOddRate := &contracts.ContractTerms{SoldBy: contracts.SoldByHour, Minutes: new(int64(60)), HourlyCents: new(int64(4501))}
	price := map[string]int64{}
	for name, parts := range map[string][]int64{"two parts": {15, 15}, "at once": {30}} {
		e := newHoursEnv(t, atOddRate)
		for i, minutes := range parts {
			added := e.seedAdded(minutes, 0)
			if added.OvernightMinutes != nil || len(added.Terms) != 4 || added.Terms[0].Label != "Hours" {
				t.Errorf("added hours = %+v, want no overnight", added)
			}
			requireWon(t, e.agrees(string(rune('A'+i))+" Signer", firstIP, added.ID)(), http.StatusOK)
		}
		price[name] = e.priceNow()
		e.requireBought(90, 0, 6752)
	}
	if price["two parts"] != price["at once"] {
		t.Errorf("prices = %v, want one", price)
	}
}

// Left to bill is the Contract's price less what is billed, so the amount
// agreed can be billed at once and no more than it.
func TestAddedHours_AreLeftToBill(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	bill := func(cents int64) act {
		return e.raises("/invoices", payments.CreateInvoiceRequest{AmountCents: &cents, BillingMode: new(string(payments.BillingModeByHand))})
	}
	requireWon(t, bill(152000)(), http.StatusCreated)
	added := e.seedAdded(600, 0)
	if got := bill(45000)(); got.status != http.StatusConflict {
		t.Errorf("bill before the Client agrees = %s, want 409", got)
	}
	requireWon(t, e.agrees(firstSigner, firstIP, added.ID)(), http.StatusOK)

	if got := bill(45001)(); got.status == http.StatusCreated {
		t.Error("billed a cent more than was agreed")
	}
	requireWon(t, bill(45000)(), http.StatusCreated)
}

func TestAddedHours_OnlyAnOwnerOrAnAdmin(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	added := e.seedAdded(600, 0)
	for _, tc := range []struct {
		name      string
		as        reqtest.Option
		seesMoney bool
	}{
		{caseEmployedDoula, e.As(e.Colleague(fixture.Doula())), true},
		{"contractor", e.As(e.attachedContractor()), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			reqtest.ExpectStatus(t, http.MethodPost, e.contractURL("/added-hours"), http.StatusForbidden, tc.as, reqtest.Header("Idempotency-Key", "key-1"),
				reqtest.JSON(contracts.PostAddedHoursRequest{Minutes: new(int64(60)), ContractAmountCents: 152000}))
			reqtest.ExpectStatus(t, http.MethodPost, e.contractURL("/added-hours/"+added.ID+"/withdraw"), http.StatusForbidden, tc.as)
			out := reqtest.Expect[contracts.ContractResponse](t, http.MethodGet, e.contractURL(""), http.StatusOK, tc.as)
			got := out.AddedHours[0]
			if *got.Minutes != 600 || (got.AmountCents != nil) != tc.seesMoney || (got.HourlyCents != nil) != tc.seesMoney ||
				(got.ContractAmountAfterCents != nil) != tc.seesMoney || (len(got.Terms) == 4) != tc.seesMoney {
				t.Errorf("reads %+v, want the hours, and the money %v", got, tc.seesMoney)
			}
			if !tc.seesMoney && got.Terms[0].Value != "10 hours" {
				t.Errorf("Terms = %v, want no rate", got.Terms)
			}
			requireWon(t, e.act(http.MethodGet, e.contractURL("/added-hours/"+added.ID+"/pdf"), tc.as)(), map[bool]int{true: http.StatusNotFound, false: http.StatusForbidden}[tc.seesMoney])
		})
	}
	e.requireActivity(addedAction, 1)
	e.requireActivity(withdrawnAction, 0)
}

func (e *raceEnv) attachedContractor() fixture.StaffRecord {
	e.T.Helper()
	contractor := e.Colleague(fixture.Doula(), fixture.Contractor())
	testdb.SeedAttachment(e.T, e.DB, e.Engagement.ID, contractor.ID, "granted", false)
	return contractor
}

func TestPostAddedHours_Refusals(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	for _, tc := range []struct {
		name    string
		setup   string
		undo    string
		request act
		status  int
		want    string
	}{
		{name: "no hours", request: e.adds(e.SignedIn, 0, 0), status: http.StatusBadRequest, want: carehours.MsgHours},
		{name: "seven minutes", request: e.adds(e.SignedIn, 7, 0), status: http.StatusBadRequest, want: carehours.MsgHours},
		{name: caseBodyNotJSON, request: e.act(http.MethodPost, e.contractURL("/added-hours"), e.SignedIn, reqtest.Header("Idempotency-Key", "key-2"), reqtest.RawJSON([]byte(`{`))), status: http.StatusBadRequest},
		{name: "the price moved", request: e.addsAt(e.SignedIn, 60, 0, 99), status: http.StatusConflict, want: `"amountCents":152000`},
		{
			name: "care has ended", request: e.adds(e.SignedIn, 60, 0), status: http.StatusConflict, want: "This care has ended",
			setup: `UPDATE engagements SET status = 'completed', ending_reason = 'care_complete', birth_outcome = 'unknown' WHERE id = $1`,
			undo:  `UPDATE engagements SET status = 'active', ending_reason = NULL WHERE id = $1`,
		},
		{
			name: statusVoided, request: e.adds(e.SignedIn, 60, 0), status: http.StatusConflict, want: "This Contract is voided, so you can't add care to it.",
			setup: `UPDATE contracts SET status = 'voided', voided_at = now() WHERE engagement_id = $1`,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if tc.setup != "" {
				e.Exec(tc.setup, e.Engagement.ID)
			}
			if got := tc.request(); got.status != tc.status || !strings.Contains(string(got.body), tc.want) {
				t.Errorf("answer = %s, want %d %q", got, tc.status, tc.want)
			}
			if tc.undo != "" {
				e.Exec(tc.undo, e.Engagement.ID)
			}
		})
	}
	e.requireActivity(addedAction, 0)
}

// A Client who cannot open the portal could never agree.
func TestPostAddedHours_NeedsAWayIntoThePortal(t *testing.T) {
	for _, tc := range []struct{ name, set, want string }{
		{neverInvited, `DELETE FROM client_portal_users WHERE client_id = $1`, "hasn't been invited to the portal yet"},
		{"access removed", `UPDATE client_portal_users SET identity_uid = NULL WHERE client_id = $1`, "can't open the portal"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newHoursEnv(t, byTheHour(1440, 480))
			e.Exec(tc.set, e.Engagement.Client.ID)
			if got := e.adds(e.SignedIn, 60, 0)(); got.status != http.StatusConflict || !strings.Contains(string(got.body), tc.want) {
				t.Errorf("answer = %s, want 409 %q", got, tc.want)
			}
		})
	}
}

// newBirthEnv is birth care at one price, whose Contract is signed with
// includedMinutes of postpartum care in it, or none where that is 0.
func newBirthEnv(t *testing.T, includedMinutes int64) *raceEnv {
	t.Helper()
	e := newRaceEnv(t, viaScene(fixture.AlsoMounting(func(g *staffauth.GatedRouter, _ *idempotency.Router, _ *sql.DB) { visithours.Mount(g) })))
	e.sellsAllWays()
	testdb.SeedPracticeRate(t, e.DB, e.Practice.ID, fixture.KindBirth, 240000)
	e.draftsAt(&contracts.ContractTerms{SoldBy: contracts.SoldByPrice, Minutes: &includedMinutes})
	e.Exec(`UPDATE contracts SET status = 'sent', sent_at = now() WHERE engagement_id = $1`, e.Engagement.ID)
	requireWon(t, e.firstSigns()(), http.StatusOK)
	return e
}

func (e *raceEnv) addsCare(req contracts.PostAddedHoursRequest) act {
	return e.act(http.MethodPost, e.contractURL("/added-hours"), e.SignedIn, reqtest.Header("Idempotency-Key", rand.Text()), reqtest.JSON(req))
}

const (
	packagePrice = 90000
	packageSays  = "Postpartum package, 5 visits"
)

func aPackage() contracts.PostAddedHoursRequest {
	return contracts.PostAddedHoursRequest{Description: "  " + packageSays + " ", AmountCents: new(int64(packagePrice)), ContractAmountCents: 240000}
}

// A package bought after the birth is more care for the one birth: it joins
// the Contract that is there and takes no Credit (ADR-0090).
func TestAddedCare_AtOnePrice(t *testing.T) {
	e := newBirthEnv(t, 0)
	e.Exec(`UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = current_date - 60, due_date = current_date - 60 WHERE id = $1`, e.Engagement.ID)
	const entries = `SELECT count(*) FROM credit_ledger WHERE practice_id = $1`
	credits := testdb.Scalar[int](t, e.DB.Admin, entries, e.Practice.ID)
	const careWeeks = `SELECT ` + carelength.WeeksExpr + ` FROM engagements e JOIN practices p ON p.id = e.practice_id WHERE e.id = $1`

	out := contractIn(t, e.addsCare(aPackage())(), http.StatusCreated)

	added := out.AddedHours[0]
	want := []carehours.Term{
		{Label: "What's added", Value: packageSays},
		{Label: "Price of this care", Value: "$900.00"},
		{Label: "Your contract price before", Value: "$2,400.00"},
		{Label: "Your new contract price", Value: "$3,300.00"},
	}
	if added.Description != packageSays || added.Minutes != nil || added.HourlyCents != nil || *added.AmountCents != packagePrice || !slices.Equal(added.Terms, want) {
		t.Errorf("added = %+v, want the package at its price", added)
	}
	contractor := reqtest.Expect[contracts.ContractResponse](t, http.MethodGet, e.contractURL(""), http.StatusOK, e.As(e.attachedContractor()))
	if got := contractor.AddedHours[0]; got.AmountCents != nil || !slices.Equal(got.Terms, want[:1]) {
		t.Errorf("a contractor reads %+v, want what is added and no price", got)
	}
	e.requireDiff(addedAction, map[string]int64{})
	if got := testdb.Scalar[int](t, e.DB.Admin, careWeeks, e.Engagement.ID); got != 6 {
		t.Errorf("weeks of care while the package waits = %d, want birth care's 6", got)
	}

	signed := contractIn(t, e.agrees(secondSigner, secondIP, added.ID)(), http.StatusOK)

	if got := testdb.Scalar[int](t, e.DB.Admin, careWeeks, e.Engagement.ID); got != 12 {
		t.Errorf("weeks of care once agreed = %d, want postpartum care's 12", got)
	}

	if signed.AddedHours[0].State != contracts.AddedHoursAgreed || *signed.AmountCents != 330000 {
		t.Errorf("after agreeing = %+v, want the new price", signed)
	}
	text := pdftext.Text(e.docs.puts[1])
	for _, line := range []string{
		"Care added to a contract", "What's added: " + packageSays, "Price of this care: $900.00", "Your new contract price: $3,300.00",
		"Confirmed: I agree to this care and this price, and I am signing electronically",
	} {
		if !strings.Contains(text, line) {
			t.Errorf("signed record = %q, want %q", text, line)
		}
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, entries, e.Practice.ID); got != credits {
		t.Errorf("credit entries = %d, want %d: the birth's Credit covers it", got, credits)
	}
	again := aPackage()
	again.ContractAmountCents = 330000
	requireWon(t, e.addsCare(again)(), http.StatusCreated)
}

func TestAddedCare_Refusals(t *testing.T) {
	e := newBirthEnv(t, 0)
	with := func(change func(*contracts.PostAddedHoursRequest)) act {
		req := aPackage()
		change(&req)
		return e.addsCare(req)
	}
	byTheHour := func(minutes int64, rate, overnight *int64) act {
		return e.addsCare(contracts.PostAddedHoursRequest{Minutes: &minutes, OvernightMinutes: new(int64(0)), HourlyCents: rate, OvernightHourlyCents: overnight, ContractAmountCents: 240000})
	}
	for name, tc := range map[string]struct {
		request act
		field   string
		want    string
	}{
		"nothing said":      {with(func(r *contracts.PostAddedHoursRequest) { r.Description = " " }), "description", "Say what you're adding"},
		"too long":          {with(func(r *contracts.PostAddedHoursRequest) { r.Description = strings.Repeat("é", 201) }), "description", "200 characters"},
		"no price":          {with(func(r *contracts.PostAddedHoursRequest) { r.AmountCents = new(int64(0)) }), "amountCents", ""},
		"no rate":           {byTheHour(60, nil, nil), "hourlyCents", carehours.MsgRate},
		"no overnight rate": {byTheHour(60, new(int64(hourlyCents)), new(int64(0))), "overnightHourlyCents", carehours.MsgRate},
		"no hours":          {byTheHour(0, new(int64(hourlyCents)), nil), "minutes", carehours.MsgHours},
	} {
		t.Run(name, func(t *testing.T) {
			if got := tc.request(); got.status != http.StatusBadRequest || !strings.Contains(string(got.body), `"details":{"`+tc.field+`"`) || !strings.Contains(string(got.body), tc.want) {
				t.Errorf("answer = %s, want 400 at %s saying %q", got, tc.field, tc.want)
			}
		})
	}
	e.Exec(`UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = (now() AT TIME ZONE 'UTC')::date - 368 WHERE id = $1`, e.Engagement.ID)
	if got := e.addsCare(aPackage())(); got.status != http.StatusConflict || !strings.Contains(string(got.body), "more than a year since the birth") {
		t.Errorf("past the year = %s, want 409", got)
	}
	e.requireActivity(addedAction, 0)

	reqtest.ExpectStatus(t, http.MethodPost, e.contractURLOf(noHours, "/added-hours"), http.StatusNotFound, e.SignedIn, reqtest.Header("Idempotency-Key", "key-1"),
		reqtest.JSON(contracts.PostAddedHoursRequest{}))
}

// Hours sold by the hour on top of a Contract at one price take the rates the
// form gave, and are counted with any that came with the birth.
func TestAddedCare_ByTheHourOnAContractAtOnePrice(t *testing.T) {
	for _, tc := range []struct {
		name                          string
		included                      int64
		overnight                     *int64
		overnightRate                 *int64
		bought, boughtOvernight, cost int64
	}{
		{"no hours before", 0, new(int64(120)), new(int64(overnightCents)), 600, 120, 56000},
		{"hours included with the birth are one count with these", 720, new(int64(120)), new(int64(overnightCents)), 1440, 0, 56000},
		{"one rate", 720, nil, nil, 1320, 0, 45000},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newBirthEnv(t, tc.included)
			out := contractIn(t, e.addsCare(contracts.PostAddedHoursRequest{
				Minutes: new(int64(600)), OvernightMinutes: tc.overnight, HourlyCents: new(int64(hourlyCents)), OvernightHourlyCents: tc.overnightRate, ContractAmountCents: 240000,
			})(), http.StatusCreated)
			if got := *out.AddedHours[0].AmountCents; got != tc.cost {
				t.Errorf("price = %d, want %d", got, tc.cost)
			}
			requireWon(t, e.agrees(firstSigner, firstIP, out.AddedHours[0].ID)(), http.StatusOK)
			e.requireBought(tc.bought, tc.boughtOvernight, 240000+tc.cost)
		})
	}
}

// A Visit before the first hours were bought came with the Contract's price.
func TestAddedCare_HoursCountFromTheDayTheyWereAdded(t *testing.T) {
	e := newBirthEnv(t, 0)
	e.Exec(`UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = current_date - 30 WHERE id = $1`, e.Engagement.ID)
	out := contractIn(t, e.addsCare(contracts.PostAddedHoursRequest{Minutes: new(int64(600)), HourlyCents: new(int64(hourlyCents)), ContractAmountCents: 240000})(), http.StatusCreated)
	requireWon(t, e.agrees(firstSigner, firstIP, out.AddedHours[0].ID)(), http.StatusOK)
	for _, start := range []string{"now() - interval '10 days'", "now() - interval '1 minute'"} {
		e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at, duration_minutes) VALUES ($1, $2, `+start+`, 60)`, e.Engagement.ID, e.Staff.ID)
	}

	got := reqtest.Expect[visithours.Response](t, http.MethodGet, e.PracticeURL("/engagements/"+e.Engagement.ID+"/hours"), http.StatusOK, e.SignedIn)

	if len(got.Balances) != 1 || got.Balances[0].UsedMinutes != 60 {
		t.Errorf("balances = %+v, want only the later Visit's hour used", got.Balances)
	}
}

func TestPostAddedHours_ToNoContractAndAnErasedClient(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	add := e.addsAt(e.SignedIn, 60, 0, 0)
	if got := add(); got.status != http.StatusNotFound {
		t.Errorf("no Contract: %s, want 404", got)
	}
	e.Exec(`UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, e.Engagement.Client.ID)
	if got := e.addsAt(e.SignedIn, 60, 0, 0)(); got.status != http.StatusConflict || !strings.Contains(string(got.body), "so you can't add care to the Contract.") {
		t.Errorf("erased Client: %s, want 409", got)
	}
}

func TestAddedHours_TwoPeopleAddAtOnce(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))

	got := e.race(holdContract, e.adds(e.SignedIn, 600, 0), e.adds(e.as, 300, 0))

	requireWon(t, got[0], http.StatusCreated)
	if got[1].status != http.StatusConflict || !strings.Contains(string(got[1].body), "already waiting for the Client") {
		t.Errorf("second = %s, want 409", got[1])
	}
	e.requireActivity(addedAction, 1)
	if out := e.contract(); len(out.AddedHours) != 1 || out.AddedHours[0].Minutes == nil || *out.AddedHours[0].Minutes != 600 {
		t.Errorf("added hours = %+v, want the first person's", out.AddedHours)
	}
}

func TestAddedHours_WithdrawAgainstAgree(t *testing.T) {
	t.Run("withdrawn first", func(t *testing.T) {
		e := newHoursEnv(t, byTheHour(1440, 480))
		added := e.seedAdded(600, 0)

		got := e.race(holdContract, e.withdraws(added.ID), e.agrees(secondSigner, secondIP, added.ID))

		out := contractIn(t, got[0], http.StatusOK)
		if a := out.AddedHours[0]; a.State != contracts.AddedHoursWithdrawn || a.Withdrawn == nil || a.Withdrawn.By != e.admin.Name {
			t.Errorf("withdrawn = %+v, want who and when", a)
		}
		if current := e.requireHoursChanged(got[1]); len(current.AddedHours) != 0 || *current.AmountCents != 152000 {
			t.Errorf("the Client is shown %+v, want no hours", current)
		}
		e.requireBought(1440, 480, 152000)
		e.requireActivity(withdrawnAction, 1)
		e.requireActivity(agreedAction, 0)
		if len(e.docs.puts) != 1 {
			t.Errorf("documents = %d, want only the Contract's", len(e.docs.puts))
		}
		t.Run("and others can be added", func(t *testing.T) {
			again := e.seedAdded(300, 0)
			e.requireHoursChanged(e.agrees("Late Signer", firstIP, added.ID)())
			requireWon(t, e.agrees(firstSigner, firstIP, again.ID)(), http.StatusOK)
			e.requireBought(1740, 480, 174500)
		})
	})
	t.Run("agreed first", func(t *testing.T) {
		e := newHoursEnv(t, byTheHour(1440, 480))
		added := e.seedAdded(600, 0)

		got := e.race(holdContract, e.agrees(secondSigner, secondIP, added.ID), e.withdraws(added.ID))

		requireWon(t, got[0], http.StatusOK)
		if got[1].status != http.StatusConflict {
			t.Errorf("withdraw = %s, want 409", got[1])
		}
		e.requireBought(2040, 480, 197000)
		e.requireActivity(withdrawnAction, 0)
	})
}

func TestAddedHours_AgreedTwice(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	added := e.seedAdded(600, 0)

	got := e.race(holdContract, e.agrees(firstSigner, firstIP, added.ID), e.agrees(secondSigner, secondIP, added.ID))

	requireWon(t, got[0], http.StatusOK)
	if current := e.requireHoursChanged(got[1]); current.AddedHours[0].State != contracts.AddedHoursAgreed {
		t.Errorf("the second is shown %+v, want them agreed", current.AddedHours)
	}
	if again := e.agrees(firstSigner, firstIP, added.ID)(); again.status != http.StatusOK || string(again.body) != string(got[0].body) {
		t.Errorf("the first press again = %s, want the first answer", again)
	}
	e.requireBought(2040, 480, 197000)
	e.requireActivity(agreedAction, 1)
	if len(e.docs.puts) != 2 {
		t.Errorf("documents = %d, want 2", len(e.docs.puts))
	}
}

func TestAddedHours_AgainstAVoid(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	added := e.seedAdded(600, 0)

	got := e.race(holdContract, e.voids(e.SignedIn), e.agrees(secondSigner, secondIP, added.ID))

	requireWon(t, got[0], http.StatusOK)
	e.requireHoursChanged(got[1])
	e.requireActivity(withdrawnAction, 1)
	e.requireActivity(agreedAction, 0)
	if price := e.priceNow(); price != 152000 {
		t.Errorf("price = %d, want it unchanged", price)
	}
}

func TestAddedHours_AgainstTheEndOfCare(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	e.Exec(`UPDATE engagements SET status = 'active', birth_outcome = 'unknown' WHERE id = $1`, e.Engagement.ID)
	added := e.seedAdded(600, 0)

	got := e.race(holdAddedHours, e.completes(), e.agrees(secondSigner, secondIP, added.ID))

	requireWon(t, got[0], http.StatusOK)
	e.requireHoursChanged(got[1])
	e.requireActivity(withdrawnAction, 1)
	e.requireBought(1440, 480, 152000)
}

func TestAddedHours_AgainstAnErasure(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	e.seedAdded(600, 120)

	requireWon(t, e.erases()(), http.StatusOK)

	e.requireDiff(withdrawnAction, map[string]int64{minutesKey: 600, overnightKey: 120})
	if out := e.contract(); out.AddedHours[0].State != contracts.AddedHoursWithdrawn || !out.AddedHours[0].WithdrawnByErasure || out.AddedHours[0].Withdrawn.By != "" {
		t.Errorf("added hours = %+v, want them withdrawn by the Erasure", out.AddedHours)
	}
}

func TestSignAddedHours_Refusals(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	added := e.seedAdded(600, 0)
	sign := func(req contracts.SignAddedHoursRequest) act {
		return e.act(http.MethodPost, e.portalURL("/added-hours/sign"), e.AsClient, reqtest.JSON(req), reqtest.Header("Idempotency-Key", rand.Text()))
	}
	for name, tc := range map[string]struct {
		request act
		want    int
	}{
		"no name":            {sign(contracts.SignAddedHoursRequest{FullLegalName: "  ", Attestation: true, AddedHoursID: added.ID}), http.StatusBadRequest},
		"no consent":         {sign(contracts.SignAddedHoursRequest{FullLegalName: firstSigner, AddedHoursID: added.ID}), http.StatusBadRequest},
		"no hours named":     {sign(contracts.SignAddedHoursRequest{FullLegalName: firstSigner, Attestation: true}), http.StatusBadRequest},
		"hours of no one":    {sign(contracts.SignAddedHoursRequest{FullLegalName: firstSigner, Attestation: true, AddedHoursID: noHours}), http.StatusConflict},
		caseBodyNotJSON:      {e.act(http.MethodPost, e.portalURL("/added-hours/sign"), e.AsClient, reqtest.RawJSON([]byte(`{`)), reqtest.Header("Idempotency-Key", "key-1")), http.StatusBadRequest},
		"withdraw a bad id":  {e.withdraws("x"), http.StatusBadRequest},
		"withdraw no hours":  {e.withdraws(noHours), http.StatusConflict},
		"read a bad id":      {e.act(http.MethodGet, e.portalURL("/added-hours/x/pdf"), e.AsClient), http.StatusBadRequest},
		"read before it is":  {e.act(http.MethodGet, e.portalURL("/added-hours/"+added.ID+"/pdf"), e.AsClient), http.StatusNotFound},
		"read as no Client":  {e.act(http.MethodGet, e.portalURL("/added-hours/"+added.ID+"/pdf")), http.StatusUnauthorized},
		"sign as a stranger": {e.act(http.MethodPost, e.portalURL("/added-hours/sign"), reqtest.JSON(contracts.SignAddedHoursRequest{})), http.StatusUnauthorized},
	} {
		if got := tc.request(); got.status != tc.want {
			t.Errorf("%s = %s, want %d", name, got, tc.want)
		}
	}
	e.requireActivity(agreedAction, 0)
	e.requireActivity(withdrawnAction, 0)

	bare := newRaceEnv(t)
	if got := bare.agrees(firstSigner, firstIP, noHours)(); got.status != http.StatusNotFound {
		t.Errorf("no Contract = %s, want 404", got)
	}
}

func TestSignAddedHours_AFailureChangesNothing(t *testing.T) {
	t.Run("the hours are not saved", func(t *testing.T) {
		e := newHoursEnv(t, byTheHour(1440, 480))
		added := e.seedAdded(600, 0)
		e.Exec(`ALTER TABLE contract_added_hours ADD CONSTRAINT refused_by_test CHECK (state <> 'agreed')`)

		if got := e.agrees(firstSigner, firstIP, added.ID)(); got.status != http.StatusInternalServerError {
			t.Errorf("answer = %s, want 500", got)
		}

		e.requireBought(1440, 480, 152000)
		requireStored(t, e.docs, testdb.Scalar[string](t, e.DB.Admin, `SELECT signed_pdf_object_path FROM contracts`))
	})
	t.Run("the document is not stored", func(t *testing.T) {
		e := newHoursEnv(t, byTheHour(1440, 480))
		added := e.seedAdded(600, 0)
		e.docs.ObjectStore = failingStore{}

		if got := e.agrees(firstSigner, firstIP, added.ID)(); got.status != http.StatusInternalServerError {
			t.Errorf("answer = %s, want 500", got)
		}

		e.docs.ObjectStore = objectstore.NewMemoryStore()
		e.requireBought(1440, 480, 152000)
	})
}

// No session, whatever a handler does, agrees for the Client, raises a price
// or changes hours once they are added.
func TestAddedHours_WhatTheDatabaseRefuses(t *testing.T) {
	e := newHoursEnv(t, byTheHour(1440, 480))
	added := e.seedAdded(600, 0)
	other := fixture.Engagement(t, e.DB, e.Practice, fixture.NewClient(fixture.WithPortalLogin()))
	testdb.SeedPortalAccount(t, e.DB, "pa_support-hours", "support-hours@example.com")
	supportID := testdb.SeedSupportPerson(t, e.DB, e.Engagement.ID, "pa_support-hours", "Alex", false)
	const agree = `SELECT client_agree_added_hours($1, 'Someone', true, now(), '', 'contracts/x')`
	const makeAgreed = `UPDATE contract_added_hours SET state = 'agreed', signer_full_name = 'x', signer_attestation = true, signed_at = now(), signed_pdf_object_path = 'x' WHERE id = $1`
	client, practice := testdb.Client(e.Engagement.Client.ID), testdb.Practice(e.Practice.ID)

	refuses := func(name, query string, vars ...testdb.SessionVar) {
		t.Helper()
		tx := e.DB.BeginAs(t, vars...)
		defer func() { _ = tx.Rollback() }()
		res, err := tx.ExecContext(t.Context(), query, added.ID)
		if err != nil {
			return
		}
		if n, _ := res.RowsAffected(); n != 0 {
			t.Errorf("%s: %d rows, want a refusal", name, n)
		}
	}
	refuses("another Client agrees", agree, testdb.Client(other.Client.ID))
	refuses("a Support Person agrees", agree, client, testdb.SupportPerson(supportID))
	refuses("Staff agree", agree, practice)
	refuses("Staff mark it agreed", makeAgreed, practice)
	refuses("the Client marks it agreed", makeAgreed, client)
	refuses("Staff change the hours", `UPDATE contract_added_hours SET state = 'withdrawn', withdrawn_at = now(), withdrawn_by_erasure = true, minutes = 1 WHERE id = $1`, practice)
	refuses("Staff add at another rate", `INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, minutes, overnight_minutes, hourly_cents, overnight_hourly_cents, amount_cents,
		contract_amount_before_cents, contract_amount_after_cents, added_by, added_at)
		SELECT practice_id, engagement_id, contract_id, 60, 0, 100, 100, 100, 152000, 152100, added_by, now() FROM contract_added_hours WHERE id = $1`, practice)

	for name, vars := range map[string][]testdb.SessionVar{"another Client": {testdb.Client(other.Client.ID)}, "a Support Person": {client, testdb.SupportPerson(supportID)}, "nobody": nil} {
		tx := e.DB.BeginAs(t, vars...)
		if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM contract_added_hours`); n != 0 {
			t.Errorf("%s reads %d rows, want none", name, n)
		}
		_ = tx.Rollback()
	}
	e.requireBought(1440, 480, 152000)

	requireWon(t, e.agrees(firstSigner, firstIP, added.ID)(), http.StatusOK)
	refuses("Staff take back what was agreed", `UPDATE contract_added_hours SET state = 'withdrawn' WHERE id = $1`, practice)
	refuses("the Client agrees again", agree, client)
}

func TestDraftTerms_IncludedHoursOfOneClient(t *testing.T) {
	included := func(minutes int64) *contracts.ContractTerms {
		return &contracts.ContractTerms{SoldBy: contracts.SoldByPrice, Minutes: &minutes}
	}
	newBirth := func(t *testing.T) *raceEnv {
		t.Helper()
		e := newRaceEnv(t)
		e.sellsAllWays()
		testdb.SeedPracticeRate(t, e.DB, e.Practice.ID, fixture.KindBirth, 240000)
		requireWon(t, e.act(http.MethodPost, e.contractURL(""), e.SignedIn)(), http.StatusCreated)
		return e
	}
	setsCard := func(e *raceEnv, minutes int64) {
		requireWon(e.T, e.changesHourlyRates(carehours.Card{IncludedMinutes: &minutes})(), http.StatusOK)
	}

	t.Run("set for one Client, it no longer follows the rate card", func(t *testing.T) {
		e := newBirth(t)
		requireWon(t, e.saves(e.as, included(1200), e.contract().Revision)(), http.StatusOK)
		e.requireDiff(hoursAction, map[string]int64{"minutesBefore": 720, "minutesAfter": 1200})

		setsCard(e, 900)

		if out := e.contract(); out.PostpartumHours.Minutes != 1200 || !out.PostpartumHours.Included || *out.AmountCents != 240000 {
			t.Errorf("Draft = %+v, want 1200 minutes at the same price", out.PostpartumHours)
		}
		requireWon(t, e.saves(e.as, included(900), e.contract().Revision)(), http.StatusOK)
		setsCard(e, 600)
		if out := e.contract(); out.PostpartumHours.Minutes != 600 {
			t.Errorf("minutes = %d, want them to follow the rate card again", out.PostpartumHours.Minutes)
		}
	})
	t.Run("none", func(t *testing.T) {
		e := newBirth(t)
		requireWon(t, e.saves(e.as, included(0), e.contract().Revision)(), http.StatusOK)
		setsCard(e, 900)
		if out := e.contract(); out.PostpartumHours != nil {
			t.Errorf("hours = %+v, want none", out.PostpartumHours)
		}
	})
	t.Run("refused", func(t *testing.T) {
		e := newBirth(t)
		revision := e.contract().Revision
		if got := e.saves(e.as, included(7), revision)(); got.status != http.StatusBadRequest {
			t.Errorf("seven minutes = %s, want 400", got)
		}
		doula := e.As(e.Colleague(fixture.Doula()))
		if got := e.saves(doula, included(1200), revision)(); got.status != http.StatusForbidden || !strings.Contains(string(got.body), "hours included with a birth") {
			t.Errorf("a Doula = %s, want 403", got)
		}
	})
}

func TestDraftTerms_AnOvernightRateIsAddedToOneRate(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	e.sellsAllWays()
	oneRate := &contracts.ContractTerms{SoldBy: contracts.SoldByHour, Minutes: new(int64(600)), HourlyCents: new(int64(4000))}
	e.draftsAt(oneRate)

	requireWon(t, e.saves(e.as, &contracts.ContractTerms{SoldBy: contracts.SoldByHour, Minutes: new(int64(600)), OvernightMinutes: new(int64(120)),
		HourlyCents: new(int64(4000)), OvernightHourlyCents: new(int64(5000))}, e.contract().Revision)(), http.StatusOK)

	if out := e.contract(); *out.AmountCents != 50000 || *out.PostpartumHours.OvernightHourlyCents != 5000 || *out.PostpartumHours.HourlyCents != 4000 {
		t.Errorf("Draft = %+v, want both rates", out.PostpartumHours)
	}
}
