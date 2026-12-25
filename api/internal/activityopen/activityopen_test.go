package activityopen_test

import (
	"encoding/json/v2"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityopen"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	ownerRole    = "owner"
	adminRole    = "admin"
	doulaRole    = "doula"
	employee     = "employee"
	contractor   = "contractor"
	unknownID    = "00000000-0000-4000-8000-000000000000"
	departedName = activity.DepartedStaffName
	keyAmount    = "amountCents"
	keyAfter     = "after"
	none         = `null`

	anAdmin     = "an Admin"
	anEmployee  = "an employed Doula"
	aContractor = "a contractor Doula"
)

type book struct {
	db                                 *testdb.DB
	practiceID, ownerID, memberID      string
	clientID, engagementID             string
	oldContract, contract, invoice     string
	visit, superbill, claim, requestID string
}

func newBook(t *testing.T) book {
	t.Helper()
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	b := book{db: db, practiceID: p.ID}
	b.ownerID = fixture.Staff(t, db, p, fixture.Owner()).ID
	b.memberID = fixture.Staff(t, db, p, fixture.StaffName("Priya Raman")).ID
	e := fixture.Engagement(t, db, p)
	b.clientID, b.engagementID = e.Client.ID, e.ID
	b.oldContract = testdb.Scalar[string](t, db.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, voided_at, created_at) VALUES ($1, 'voided', 'Old', 50000, now(), now(), now() - interval '1 day') RETURNING id`, b.engagementID)
	b.contract = testdb.Scalar[string](t, db.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents) VALUES ($1, 'draft', 'Current', 75000) RETURNING id`, b.engagementID)
	b.invoice = testdb.Scalar[string](t, db.Admin,
		`INSERT INTO invoices (practice_id, contract_id, stripe_payment_intent_id, status, amount_cents, reference, due_at, billing_mode)
		 VALUES ($1, $2, gen_random_uuid()::text, 'open', 75000, 'INV-1', now(), 'stripe') RETURNING id`, b.practiceID, b.contract)
	b.visit = testdb.Scalar[string](t, db.Admin, `INSERT INTO visits (engagement_id, staff_id) VALUES ($1, $2) RETURNING id`, b.engagementID, b.memberID)
	b.superbill = testdb.Scalar[string](t, db.Admin, `INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, b.practiceID, b.engagementID)
	b.claim = testdb.SeedClaim(t, db, b.practiceID, b.engagementID)
	for _, plan := range []string{"care_plan", "birth_plan"} {
		testdb.Scalar[string](t, db.Admin,
			`INSERT INTO plan_instances (engagement_id, plan_type, fields, changed_at) VALUES ($1, $2::plan_type, '[]'::jsonb, now()) RETURNING id`, b.engagementID, plan)
	}
	b.requestID = testdb.Scalar[string](t, db.Admin,
		`INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at) VALUES ($1, 'Ada', 'ada@example.com', repeat('a', 64), now()) RETURNING id`, b.practiceID)
	return b
}

func (b book) resolve(t *testing.T, reader staffauth.Reader, entries ...activityopen.Entry) []activityopen.Said {
	t.Helper()
	tx := b.db.BeginAs(t, testdb.Practice(b.practiceID))
	defer func() { _ = tx.Rollback() }()
	said, err := activityopen.Resolve(t.Context(), tx, reader, entries)
	if err != nil {
		t.Fatal(err)
	}
	return said
}

func (b book) on(action string, diff map[string]any) activityopen.Entry {
	raw, _ := json.Marshal(diff, json.Deterministic(true))
	return activityopen.Entry{SubjectKind: activity.SubjectEngagement, SubjectID: b.engagementID, Action: action, Diff: raw}
}

func requireDetail(t *testing.T, said activityopen.Said, want string) {
	t.Helper()
	got, err := json.Marshal(said.Detail, json.Deterministic(true))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != want {
		t.Errorf("detail = %s, want %s", got, want)
	}
}

func owner(b book) staffauth.Reader {
	return staffauth.NewReader(b.ownerID, []string{ownerRole}, employee)
}

func TestResolve_OpensWhatIsStillThereForTheOwner(t *testing.T) {
	b := newBook(t)
	cases := []struct {
		entry activityopen.Entry
		want  *activityopen.Opens
	}{
		{b.on(string(activity.ActionDueDateChanged), nil), &activityopen.Opens{Kind: activity.TargetEngagement, EngagementID: b.engagementID}},
		{b.on(string(activity.ActionContractSent), map[string]any{"contractId": b.contract}), &activityopen.Opens{Kind: activity.TargetContract, EngagementID: b.engagementID, ContractID: b.contract}},
		{b.on(string(activity.ActionContractSent), map[string]any{"contractId": b.oldContract}), nil},
		{b.on(string(activity.ActionContractSent), nil), nil},
		{b.on(string(activity.ActionInvoiceRaised), map[string]any{activity.DiffKeyInvoiceID: b.invoice}), &activityopen.Opens{Kind: activity.TargetInvoice, EngagementID: b.engagementID, InvoiceID: b.invoice}},
		{b.on(string(activity.ActionInvoiceRaised), map[string]any{activity.DiffKeyInvoiceID: unknownID}), nil},
		{b.on(string(activity.ActionVisitLogged), map[string]any{activity.DiffKeyVisitID: b.visit}), &activityopen.Opens{Kind: activity.TargetVisit, EngagementID: b.engagementID, VisitID: b.visit}},
		{b.on(string(activity.ActionCarePhaseChanged), map[string]any{activity.DiffKeyVisitID: b.visit}), &activityopen.Opens{Kind: activity.TargetVisit, EngagementID: b.engagementID, VisitID: b.visit}},
		{b.on(string(activity.ActionCarePhaseChanged), nil), &activityopen.Opens{Kind: activity.TargetEngagement, EngagementID: b.engagementID}},
		{b.on(string(activity.ActionOfferSent), map[string]any{"offerId": unknownID}), &activityopen.Opens{Kind: activity.TargetOffers, EngagementID: b.engagementID, OfferID: unknownID}},
		{b.on(string(activity.ActionContractorFeePaid), nil), &activityopen.Opens{Kind: activity.TargetDoulaFees, EngagementID: b.engagementID}},
		{b.on(string(activity.ActionSuperbillIssued), map[string]any{activity.DiffKeySuperbillID: b.superbill}), &activityopen.Opens{Kind: activity.TargetSuperbill, EngagementID: b.engagementID, SuperbillID: b.superbill}},
		{b.sealedClaim(t, activity.ActionClaimSubmitted), &activityopen.Opens{Kind: activity.TargetClaim, EngagementID: b.engagementID, ClaimID: b.claim}},
		{b.sealedPayer(t), &activityopen.Opens{Kind: activity.TargetEngagement, EngagementID: b.engagementID}},
		{b.on(string(activity.ActionCarePlanStarted), nil), &activityopen.Opens{Kind: activity.TargetCarePlan, EngagementID: b.engagementID}},
		{b.on(string(activity.ActionBirthPlanStarted), nil), &activityopen.Opens{Kind: activity.TargetBirthPlan, EngagementID: b.engagementID}},
		{b.on(string(activity.ActionInvoiceMedicaidOverride), nil), nil},
		{b.on("no_such_action", nil), nil},
		{activityopen.Entry{SubjectKind: activity.SubjectClient, SubjectID: b.clientID, Action: "note_added"}, &activityopen.Opens{Kind: activity.TargetClient, ClientID: b.clientID}},
		{activityopen.Entry{SubjectKind: activity.SubjectConsultationRequest, SubjectID: b.requestID, Action: string(activity.ActionConsultationRequestReceived)}, &activityopen.Opens{Kind: activity.TargetConsultationRequest, RequestID: b.requestID}},
		{activityopen.Entry{SubjectKind: activity.SubjectConsultationRequest, SubjectID: unknownID, Action: string(activity.ActionConsultationRequestExpired)}, nil},
		{activityopen.Entry{SubjectKind: activity.SubjectMembership, SubjectID: b.memberID, Action: string(activity.ActionRolesChanged)}, &activityopen.Opens{Kind: activity.TargetStaff, StaffID: b.memberID}},
		{activityopen.Entry{SubjectKind: activity.SubjectMembership, SubjectID: unknownID, Action: string(activity.ActionMembershipRemoved)}, nil},
		{activityopen.Entry{SubjectKind: activity.SubjectPractice, SubjectID: b.practiceID, Action: string(activity.ActionPracticeDeletionRequested)}, &activityopen.Opens{Kind: activity.TargetSettings, Section: activity.SectionDeletion}},
		{activityopen.Entry{SubjectKind: activity.SubjectPractice, SubjectID: b.practiceID, Action: string(activity.ActionClientsExported)}, nil},
	}
	entries := make([]activityopen.Entry, len(cases))
	for i, c := range cases {
		entries[i] = c.entry
	}
	said := b.resolve(t, owner(b), entries...)
	for i, c := range cases {
		got := said[i].Opens
		if (got == nil) != (c.want == nil) || (got != nil && *got != *c.want) {
			t.Errorf("%s: opens %+v, want %+v", c.entry.Action, got, c.want)
		}
	}
}

func TestResolve_OpensOnlyWhatTheReadersOwnReadWouldServe(t *testing.T) {
	b := newBook(t)
	entries := []activityopen.Entry{
		b.on(string(activity.ActionInvoiceRaised), map[string]any{activity.DiffKeyInvoiceID: b.invoice}),
		b.on(string(activity.ActionOfferSent), nil),
		b.on(string(activity.ActionClaimSubmitted), map[string]any{"claimId": b.claim}),
		{SubjectKind: activity.SubjectPractice, SubjectID: b.practiceID, Action: string(activity.ActionMFARequiredEnabled)},
		b.on(string(activity.ActionVisitLogged), map[string]any{activity.DiffKeyVisitID: b.visit}),
	}
	for name, tc := range map[string]struct {
		reader staffauth.Reader
		opens  []bool
	}{
		aContractor:              {staffauth.NewReader(b.memberID, []string{doulaRole}, contractor), []bool{false, false, true, false, true}},
		anEmployee:               {staffauth.NewReader(b.memberID, []string{doulaRole}, employee), []bool{true, false, true, false, true}},
		anAdmin:                  {staffauth.NewReader(b.memberID, []string{adminRole}, employee), []bool{true, true, true, false, true}},
		"Staff holding no role":  {staffauth.NewReader(b.memberID, nil, employee), []bool{true, false, false, false, true}},
		"the Owner, for the MFA": {owner(b), []bool{true, true, true, true, true}},
	} {
		said := b.resolve(t, tc.reader, entries...)
		for i, want := range tc.opens {
			if got := said[i].Opens != nil; got != want {
				t.Errorf("%s, %s: opens = %v, want %v", name, entries[i].Action, got, want)
			}
		}
	}
}

func TestResolve_ABirthPlanAfterALossOpensNothing(t *testing.T) {
	b := newBook(t)
	if _, err := b.db.Admin.ExecContext(t.Context(), `UPDATE engagements SET birth_outcome = 'loss', pregnancy_ended_on = current_date WHERE id = $1`, b.engagementID); err != nil {
		t.Fatal(err)
	}
	said := b.resolve(t, owner(b), b.on(string(activity.ActionBirthPlanEdited), nil), b.on(string(activity.ActionCarePlanEdited), nil))
	if said[0].Opens != nil || said[1].Opens == nil {
		t.Errorf("birth plan %+v, care plan %+v: want only the Care Plan", said[0].Opens, said[1].Opens)
	}
}

func TestResolve_AnErasedClientsEntriesOpenAndSayNothing(t *testing.T) {
	b := newBook(t)
	fixture.EraseClient(t, b.db, b.clientID)
	said := b.resolve(t, owner(b),
		b.on(string(activity.ActionInvoiceRaised), map[string]any{activity.DiffKeyInvoiceID: b.invoice, keyAmount: 75000}),
		activityopen.Entry{SubjectKind: activity.SubjectClient, SubjectID: b.clientID, Action: "note_added"},
		activityopen.Entry{SubjectKind: activity.SubjectEngagement, SubjectID: unknownID, Action: string(activity.ActionDueDateChanged)},
	)
	for i, s := range said {
		if s.Opens != nil || s.Detail != nil {
			t.Errorf("entry %d: %+v, want nothing", i, s)
		}
	}
}

const (
	keyBefore  = "before"
	keyAwayID  = "staffId"
	keyCoverID = "coveringStaffId"
)

func TestResolve_DetailCarriesTheDecidedValuesAndNamesTheDoula(t *testing.T) {
	b := newBook(t)
	sealed, _ := json.Marshal(map[string]any{"v": 1, "enc": "abc"})
	said := b.resolve(t, owner(b),
		b.on(string(activity.ActionInvoiceRaised), map[string]any{keyAmount: 75000, "dueOn": "2027-01-14", "secret": "x"}),
		b.on(string(activity.ActionVisitReassigned), map[string]any{"assignedStaffIdBefore": b.memberID, "assignedStaffIdAfter": unknownID, activity.DiffKeyOverlapAllowed: true}),
		b.on(string(activity.ActionDueDateChanged), map[string]any{"dueDateBefore": nil, "dueDateAfter": "2027-02-01"}),
		activityopen.Entry{SubjectKind: activity.SubjectPractice, SubjectID: b.practiceID, Action: string(activity.ActionClientsExported), Diff: []byte(`{"rows":16,"needs":true}`)},
		activityopen.Entry{SubjectKind: activity.SubjectEngagement, SubjectID: b.engagementID, Action: string(activity.ActionInvoicePaid), Diff: sealed},
		b.on(string(activity.ActionDoulaAttached), nil),
		b.on(string(activity.ActionContractSent), nil),
		activityopen.Entry{SubjectKind: activity.SubjectEngagement, SubjectID: b.engagementID, Action: string(activity.ActionInvoicePaid), Diff: []byte(`not json`)},
		b.on(string(activity.ActionVisitLogged), map[string]any{activity.DiffKeyVisitID: b.visit, "assignedStaffId": b.memberID, "visitScheduledAt": "2027-01-05T15:00:00Z"}),
		b.on(string(activity.ActionCarePhaseChanged), map[string]any{"statusBefore": "intake", "statusAfter": "active", activity.DiffKeyCausedBy: activity.ActionVisitLogged, activity.DiffKeyVisitID: b.visit, activity.DiffKeyVisitScheduledAt: "2027-03-07T15:00:00Z"}),
		b.on(string(activity.ActionCarePhaseChanged), map[string]any{"statusBefore": "intake", "statusAfter": "active"}),
		activityopen.Entry{SubjectKind: activity.SubjectEngagement, SubjectID: b.engagementID, Action: string(activity.ActionPayerRecorded), Diff: sealed},
		b.on(string(activity.ActionPayerRecorded), map[string]any{keyAfter: map[string]any{keyKind: "tricare", keyMemberID: "AB12345C"}}),
		b.on(string(activity.ActionOnCallRuleChanged), map[string]any{keyBefore: map[string]any{"startRule": nil, "startWeek": nil}, keyAfter: map[string]any{"startRule": "gestational_week", "startWeek": 39}}),
		b.on(string(activity.ActionCoverageGapUpdated), map[string]any{
			keyBefore: map[string]any{keyAwayID: b.memberID, keyCoverID: nil, "startsAt": "2027-01-05T15:00:00Z"},
			keyAfter:  map[string]any{keyAwayID: b.memberID, keyCoverID: unknownID, "startsAt": "2027-01-05T16:00:00Z"}}),
		b.on(string(activity.ActionCoverageGapCreated), map[string]any{keyAfter: "not a gap"}),
	)
	want := []string{
		`{"kind":"amount","values":{"amountCents":75000,"dueOn":"2027-01-14"}}`,
		`{"kind":"doula","values":{"assignedStaffIdAfter":"` + unknownID + `","assignedStaffIdBefore":"` + b.memberID + `","assignedStaffNameAfter":"` + departedName + `","assignedStaffNameBefore":"Priya Raman","overlapAllowed":true}}`,
		`{"kind":"change","values":{"dueDateAfter":"2027-02-01"}}`,
		`{"kind":"export","values":{"needs":true,"rows":16}}`,
		none, none, none, none,
		`{"kind":"doula","values":{"assignedStaffId":"` + b.memberID + `","assignedStaffName":"Priya Raman","visitScheduledAt":"2027-01-05T15:00:00Z"}}`,
		`{"kind":"change","values":{"causedBy":"visit_logged","statusAfter":"active","statusBefore":"intake","visitScheduledAt":"2027-03-07T15:00:00Z"}}`,
		`{"kind":"change","values":{"statusAfter":"active","statusBefore":"intake"}}`,
		none, none,
		`{"kind":"change","values":{"after":{"startRule":"gestational_week","startWeek":39},"before":{"startRule":null,"startWeek":null}}}`,
		`{"kind":"gap","values":{"after":{"coveringStaffId":"` + unknownID + `","coveringStaffName":"` + departedName + `","staffId":"` + b.memberID + `","staffName":"Priya Raman","startsAt":"2027-01-05T16:00:00Z"},` +
			`"before":{"coveringStaffId":null,"staffId":"` + b.memberID + `","staffName":"Priya Raman","startsAt":"2027-01-05T15:00:00Z"}}}`,
		`{"kind":"gap","values":{"after":{}}}`,
	}
	for i, s := range said {
		got, err := json.Marshal(s.Detail, json.Deterministic(true))
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != want[i] {
			t.Errorf("entry %d detail = %s, want %s", i, got, want[i])
		}
	}
}

func TestResolve_ASealedPayerEntrySaysWhoPaysAndNeverTheMemberID(t *testing.T) {
	b := newBook(t)
	tx := b.db.BeginAs(t, testdb.Practice(b.practiceID))
	defer func() { _ = tx.Rollback() }()
	if err := clientkey.Ensure(t.Context(), tx, b.practiceID, b.clientID); err != nil {
		t.Fatal(err)
	}
	seal := func(plain string) activityopen.Entry {
		sealed, err := clientkey.Seal(t.Context(), tx, b.clientID, []byte(plain))
		if err != nil {
			t.Fatal(err)
		}
		return activityopen.Entry{SubjectKind: activity.SubjectEngagement, SubjectID: b.engagementID, Action: string(activity.ActionPayerRecorded), Diff: sealed}
	}
	said, err := activityopen.Resolve(t.Context(), tx, owner(b), []activityopen.Entry{
		seal(`{"after":{"kind":"tricare","memberId":"AB12345C","sex":"F","effectiveFrom":"2027-01-01"}}`),
		seal(`{"after":{"memberId":"AB12345C"}}`),
	})
	if err != nil {
		t.Fatal(err)
	}
	requireDetail(t, said[0], `{"kind":"payer","values":{"effectiveFrom":"2027-01-01","payer":"TRICARE"}}`)
	if said[1].Detail != nil {
		t.Errorf("an entry that names no Payer says %+v, want nothing", said[1].Detail)
	}
}

// TestResolve_ASupportPersonIsNamedFromTheirRow holds the name to the row, so
// an Erasure that redacts it redacts every entry at once (ADR-0083).
func TestResolve_ASupportPersonIsNamedFromTheirRow(t *testing.T) {
	b := newBook(t)
	testdb.SeedPortalAccount(t, b.db, "pa_open-support", "open-support@example.com")
	id := testdb.SeedSupportPerson(t, b.db, b.engagementID, "pa_open-support", "Alex Rivera", true)
	about := map[string]any{activity.DiffKeySupportPersonID: id}
	said := b.resolve(t, owner(b),
		b.on(string(activity.ActionSupportPersonInvited), map[string]any{activity.DiffKeySupportPersonID: id, activity.DiffKeySeesMessages: true}),
		b.on(string(activity.ActionSupportPersonRemoved), about),
		b.on(string(activity.ActionSupportPersonRemoved), nil),
	)
	requireDetail(t, said[0], `{"kind":"support_person","values":{"seesMessages":true,"supportPersonName":"Alex Rivera"}}`)
	requireDetail(t, said[1], `{"kind":"support_person","values":{"supportPersonName":"Alex Rivera"}}`)
	requireDetail(t, said[2], none)

	if _, err := b.db.Admin.ExecContext(t.Context(), `UPDATE support_people SET name = 'Erased person'`); err != nil {
		t.Fatal(err)
	}
	requireDetail(t, b.resolve(t, owner(b), b.on(string(activity.ActionSupportPersonRemoved), about))[0],
		`{"kind":"support_person","values":{"supportPersonName":"Erased person"}}`)
}

func TestResolve_AVoidedSuperbillsReasonIsReadFromTheSuperbill(t *testing.T) {
	b := newBook(t)
	entry := b.on(string(activity.ActionSuperbillVoided), map[string]any{activity.DiffKeySuperbillID: b.superbill})
	if _, err := b.db.Admin.ExecContext(t.Context(), `UPDATE superbills SET status = 'voided', voided_at = now(), void_reason = 'Wrong dates' WHERE id = $1`, b.superbill); err != nil {
		t.Fatal(err)
	}
	detailFor := func(reader staffauth.Reader) string {
		got, err := json.Marshal(b.resolve(t, reader, entry)[0].Detail, json.Deterministic(true))
		if err != nil {
			t.Fatal(err)
		}
		return string(got)
	}
	const held = `{"kind":"reason","values":{"voidReason":"Wrong dates"}}`
	for name, tc := range map[string]struct {
		reader staffauth.Reader
		want   string
	}{
		"the Owner": {owner(b), held},
		anAdmin:     {staffauth.NewReader(b.memberID, []string{adminRole}, employee), held},
		anEmployee:  {staffauth.NewReader(b.memberID, []string{doulaRole}, employee), none},
		aContractor: {staffauth.NewReader(b.memberID, []string{doulaRole}, contractor), none},
	} {
		if got := detailFor(tc.reader); got != tc.want {
			t.Errorf("%s: detail = %s, want %s", name, got, tc.want)
		}
	}
	if _, err := b.db.Admin.ExecContext(t.Context(), `UPDATE superbills SET void_reason = NULL WHERE id = $1`, b.superbill); err != nil {
		t.Fatal(err)
	}
	if got := detailFor(owner(b)); got != none {
		t.Errorf("after the reason is blanked, detail = %s, want none", got)
	}
}

func TestResolve_AnErasedClientsVoidedSuperbillSaysNothing(t *testing.T) {
	b := newBook(t)
	if _, err := b.db.Admin.ExecContext(t.Context(), `UPDATE superbills SET status = 'voided', voided_at = now(), void_reason = 'Wrong dates' WHERE id = $1`, b.superbill); err != nil {
		t.Fatal(err)
	}
	fixture.EraseClient(t, b.db, b.clientID)
	if got := b.resolve(t, owner(b), b.on(string(activity.ActionSuperbillVoided), map[string]any{activity.DiffKeySuperbillID: b.superbill}))[0].Detail; got != nil {
		t.Errorf("an erased Client's entry carries %+v, want nothing", got)
	}
}

func TestResolve_CarriesTheValuesTheDetailSentenceHeld(t *testing.T) {
	b := newBook(t)
	contractorDoula := staffauth.NewReader(b.memberID, []string{doulaRole}, contractor)
	entries := []activityopen.Entry{
		b.on(string(activity.ActionPaymentRefunded), map[string]any{keyAmount: -5000, "origin": activity.OriginStripeDashboard}),
		b.on(string(activity.ActionOnCallNarrowingChanged), map[string]any{activity.DiffKeyAttachedStaffID: b.memberID, "before": nil, keyAfter: map[string]any{"from": "2027-01-02", "to": nil}}),
		b.on(string(activity.ActionContractorFeePaid), map[string]any{activity.DiffKeyAttachedStaffID: b.memberID}),
		b.on(string(activity.ActionContractorFeePaymentReversed), map[string]any{activity.DiffKeyAttachedStaffID: b.memberID}),
		b.on(string(activity.ActionInvoiceMedicaidOverride), map[string]any{"service": "Overnight care", "from": "written"}),
		b.on(string(activity.ActionInvoiceNoticeSent), map[string]any{"notice": "payment_received"}),
	}
	fee := `{"kind":"doula","values":{"attachedStaffId":"` + b.memberID + `","attachedStaffName":"Priya Raman"}}`
	want := []string{
		`{"kind":"amount","values":{"amountCents":-5000,"origin":"stripe_dashboard"}}`,
		`{"kind":"change","values":{"after":{"from":"2027-01-02","to":null},"attachedStaffId":"` + b.memberID + `","attachedStaffName":"Priya Raman"}}`,
		fee, fee,
		`{"kind":"change","values":{"service":"Overnight care"}}`,
		`{"kind":"change","values":{"notice":"payment_received"}}`,
	}
	for i, s := range b.resolve(t, owner(b), entries...) {
		got, err := json.Marshal(s.Detail, json.Deterministic(true))
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != want[i] {
			t.Errorf("%s detail = %s, want %s", entries[i].Action, got, want[i])
		}
	}
	if got := b.resolve(t, contractorDoula, entries[5])[0].Detail; got != nil {
		t.Errorf("a contractor is told which mail: %+v", got)
	}
	fixture.EraseClient(t, b.db, b.clientID)
	for i, s := range b.resolve(t, owner(b), entries...) {
		if s.Detail != nil {
			t.Errorf("%s: an erased Client's entry carries %+v", entries[i].Action, s.Detail)
		}
	}
}

func TestResolve_APageOfPracticeEntriesReadsNoEngagement(t *testing.T) {
	b := newBook(t)
	said := b.resolve(t, owner(b), activityopen.Entry{SubjectKind: activity.SubjectPractice, SubjectID: b.practiceID, Action: string(activity.ActionPracticeRateChanged)})
	if said[0].Opens == nil || said[0].Opens.Section != activity.SectionRates {
		t.Errorf("opens %+v, want the rates page", said[0].Opens)
	}
}

func TestRoutes_NamesEveryTargetAndSection(t *testing.T) {
	if got := len(activityopen.Routes()); got != 32 {
		t.Errorf("routes = %d, want one per target that opens and one per settings page", got)
	}
}

func TestResolve_ADeclinedOffersReasonIsSaidToWhoeverMayReadTheOffer(t *testing.T) {
	b := newBook(t)
	declined := func(reason any) string {
		return testdb.Scalar[string](t, b.db.Admin,
			`INSERT INTO engagement_offers
			     (engagement_id, staff_id, employment_type, client_first_initial, client_area, due_date, state,
			      offered_by, expires_at, decided_at, decided_by, decided_by_kind, decline_reason)
			 VALUES ($1, $2, 'employee', 'A', 'North side', '2027-02-14', 'declined', $3, now() + interval '7 days', now(), $2, 'staff', $4)
			 RETURNING id`, b.engagementID, b.memberID, b.ownerID, reason)
	}
	entries := []activityopen.Entry{
		b.on(string(activity.ActionOfferDeclined), map[string]any{activity.DiffKeyOfferID: declined("I am away that week")}),
		b.on(string(activity.ActionOfferDeclined), map[string]any{activity.DiffKeyOfferID: declined(nil)}),
		b.on(string(activity.ActionOfferDeclined), nil),
	}
	for name, tc := range map[string]struct {
		reader staffauth.Reader
		reads  bool
	}{
		"the Owner":             {owner(b), true},
		anAdmin:                 {staffauth.NewReader(b.memberID, []string{adminRole}, employee), true},
		anEmployee:              {staffauth.NewReader(b.memberID, []string{doulaRole}, employee), false},
		aContractor:             {staffauth.NewReader(b.memberID, []string{doulaRole}, contractor), false},
		"Staff holding no role": {staffauth.NewReader(b.memberID, nil, employee), false},
	} {
		said := b.resolve(t, tc.reader, entries...)
		got, err := json.Marshal(said[0].Detail, json.Deterministic(true))
		if err != nil {
			t.Fatal(err)
		}
		want := none
		if tc.reads {
			want = `{"kind":"decline","values":{"reason":"I am away that week"}}`
		}
		if string(got) != want {
			t.Errorf("%s: detail = %s, want %s", name, got, want)
		}
		if said[1].Detail != nil || said[2].Detail != nil {
			t.Errorf("%s: %+v and %+v, want nothing where no reason was given", name, said[1].Detail, said[2].Detail)
		}
	}
}
