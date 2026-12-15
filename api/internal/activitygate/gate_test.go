package activitygate_test

import (
	"database/sql"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitygate"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	ownerRole            = "owner"
	adminRole            = "admin"
	doulaRole            = "doula"
	employeeType         = "employee"
	contractorType       = "contractor"
	contractSignedAction = "contract_signed"
	contractPricedAction = "contract_priced"
	invoicePaidAction    = "invoice_paid"

	// ownerReachesCase is the subtest name three access tables share --
	// an Owner reaches every registered subject kind, which is the one
	// row every one of those tables has in common.
	ownerReachesCase      = "owner reaches"
	adminReachesCase      = "admin reaches"
	employeeRefusedCase   = "employee doula refused"
	contractorRefusedCase = "contractor doula refused"
)

// buildReader scopes a tx to practiceID (the same set_config
// staffauth.Middleware performs per request) and builds a Reader for
// staffID/roles/employmentType directly via staffauth.NewReader -- no
// practice_memberships query, since Middleware already owns that
// resolution in production. The tx stays open for the rest of the test
// (a gate call needs the same app.current_practice_id scoping
// CanAccessEngagement/CanAccessClient's own RLS-bound queries rely on).
func buildReader(t *testing.T, db *testdb.DB, practiceID, staffID string, roles []string, employmentType string) (staffauth.Reader, *sql.Tx) {
	t.Helper()
	return staffauth.NewReader(staffID, roles, employmentType), db.BeginAs(t, testdb.Practice(practiceID))
}

// accessCase is one reader and whether the gate lets her reach a subject.
type accessCase struct {
	name           string
	staffID        string
	roles          []string
	employmentType string
	want           bool
}

// requireOwnerAndAdminOnly asserts a subject is read by an Owner and an
// Admin and by no Doula, employee or contractor.
func requireOwnerAndAdminOnly(t *testing.T, db *testdb.DB, practiceID, kind, subjectID, ownerID string) {
	t.Helper()
	requireAccess(t, db, practiceID, kind, subjectID, []accessCase{
		{ownerReachesCase, ownerID, []string{ownerRole}, employeeType, true},
		{adminReachesCase, ownerID, []string{adminRole}, employeeType, true},
		{employeeRefusedCase, ownerID, []string{doulaRole}, employeeType, false},
		{contractorRefusedCase, ownerID, []string{doulaRole}, contractorType, false},
	})
}

// requireAccess runs each case as a subtest asking whether her reader
// reaches the subject of kind and subjectID.
func requireAccess(t *testing.T, db *testdb.DB, practiceID, kind, subjectID string, cases []accessCase) {
	t.Helper()
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			reader, tx := buildReader(t, db, practiceID, tc.staffID, tc.roles, tc.employmentType)
			got, err := activitygate.CanAccessSubject(t.Context(), tx, reader, kind, subjectID)
			if err != nil {
				t.Fatalf("CanAccessSubject: %v", err)
			}
			if got != tc.want {
				t.Fatalf("CanAccessSubject(%s) = %v, want %v", kind, got, tc.want)
			}
		})
	}
}

// TestCanAccessSubject_UnregisteredKindRefused proves AC6: a subject kind
// with no registered Rule is refused, never silently allowed -- even for
// an Owner reader, who passes every registered Rule's access check. Only
// a registry miss can explain a false here.
func TestCanAccessSubject_UnregisteredKindRefused(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate Unregistered Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-unregistered-owner", []string{ownerRole}, employeeType)
	reader, tx := buildReader(t, db, practiceID, ownerID, []string{ownerRole}, employeeType)

	got, err := activitygate.CanAccessSubject(t.Context(), tx, reader, "bogus", "00000000-0000-0000-0000-000000000000")
	if err != nil {
		t.Fatalf("CanAccessSubject: %v", err)
	}
	if got {
		t.Fatal("CanAccessSubject(bogus) = true, want false for an unregistered subject kind")
	}
}

// TestCanSeeAction_UnregisteredKindRefused is TestCanAccessSubject_UnregisteredKindRefused's
// row-level counterpart.
func TestCanSeeAction_UnregisteredKindRefused(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate Unregistered Action Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-unregistered-action-owner", []string{ownerRole}, employeeType)
	reader := staffauth.NewReader(ownerID, []string{ownerRole}, employeeType)

	if activitygate.CanSeeAction(reader, "bogus", "anything_happened") {
		t.Fatal("CanSeeAction(bogus) = true, want false for an unregistered subject kind")
	}
}

// requireOwnerAndContractorAccess seeds an Engagement and its Client at a
// new Practice, with an Owner and two contractors, one granted an
// Attachment to the Engagement, and requires the gate to let the Owner
// and the attached contractor reach the subject of kind and the
// unattached contractor not.
func requireOwnerAndContractorAccess(t *testing.T, practiceName, kind string) {
	t.Helper()
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, practiceName)
	clientID, engagementID := testdb.SeedEngagement(t, db, practiceID)
	subjectID := map[string]string{activity.SubjectEngagement: engagementID, activity.SubjectClient: clientID}[kind]

	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, kind+"-gate-owner", []string{ownerRole}, employeeType)
	unattachedContractorID := testdb.SeedStaffAtPractice(t, db, practiceID, kind+"-gate-contractor-unattached", []string{doulaRole}, contractorType)
	attachedContractorID := testdb.SeedStaffAtPractice(t, db, practiceID, kind+"-gate-contractor-attached", []string{doulaRole}, contractorType)
	testdb.SeedAttachment(t, db, engagementID, attachedContractorID, "granted", false)

	requireAccess(t, db, practiceID, kind, subjectID, []accessCase{
		{ownerReachesCase, ownerID, []string{ownerRole}, employeeType, true},
		{"unattached contractor refused", unattachedContractorID, []string{doulaRole}, contractorType, false},
		{"attached contractor reaches", attachedContractorID, []string{doulaRole}, contractorType, true},
	})
}

// TestCanAccessSubject_Engagement proves the shared gate's engagement Rule
// reproduces the ADR-0008 read table engagement.ListActivityHandler used
// to check inline: Owner reaches; a contractor with no granted attachment
// does not; a contractor with one does. Mirrors
// staffauth_test.TestReader_CanAccessEngagement's own cases, one layer up.
func TestCanAccessSubject_Engagement(t *testing.T) {
	requireOwnerAndContractorAccess(t, "Gate Engagement Access Practice", activity.SubjectEngagement)
}

// TestRestrictedActions_Engagement pins the exact literal action strings
// engagement.ListActivityHandler's SQL exclusion clause is built from --
// mirrors activity_test.TestMoneyActions_ContainsExactlyTheADR0008MoneySet
// one layer up, against literals rather than recomputing from
// activity.MoneyActions() (which would just restate the production code).
func TestRestrictedActions_Engagement(t *testing.T) {
	want := []string{
		contractPricedAction, "contract_amount_overridden", "contract_amount_repriced",
		"invoice_raised", invoicePaidAction, "invoice_payment_failed", "invoice_payment_processing", "payment_recorded", "invoice_voided", "invoice_written_off",
		"superbill_draft_started", "superbill_draft_deleted", "superbill_issued", "superbill_downloaded", "superbill_voided", "payment_reversed", "payment_refunded", "contractor_fee_paid", "contractor_fee_payment_reversed",
		"invoice_medicaid_override",
	}
	got := activitygate.RestrictedActions(activity.SubjectEngagement)
	if len(got) != len(want) {
		t.Fatalf("RestrictedActions(engagement) = %v, want exactly %v", got, want)
	}
	gotSet := map[string]bool{}
	for _, a := range got {
		gotSet[a] = true
	}
	for _, a := range want {
		if !gotSet[a] {
			t.Errorf("RestrictedActions(engagement) missing %q", a)
		}
	}
}

// TestRestrictedActions_UnregisteredKindIsNil proves an unregistered
// subject kind has nothing to build a SQL exclusion clause from -- it
// must be refused at CanAccessSubject before RestrictedActions is ever
// consulted, never treated as unrestricted.
func TestRestrictedActions_UnregisteredKindIsNil(t *testing.T) {
	if got := activitygate.RestrictedActions("bogus"); got != nil {
		t.Fatalf("RestrictedActions(bogus) = %v, want nil", got)
	}
}

// TestCanSeeAction_Engagement proves the row-level decision an Owner, an
// Admin, and an employed Doula bypass ADR-0008's money tier as amended
// by #282, and only a plain contractor does not -- matching
// engagement_test.TestListActivityHandler_EmployeeDoulaSeesMoneyEntries
// and its contractor counterpart one layer up.
func TestCanSeeAction_Engagement(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate CanSeeAction Engagement Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-canseeaction-owner", []string{ownerRole}, employeeType)
	employeeID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-canseeaction-employee", []string{doulaRole}, employeeType)
	contractorID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-canseeaction-contractor", []string{doulaRole}, contractorType)

	cases := []struct {
		name           string
		staffID        string
		roles          []string
		employmentType string
		action         string
		want           bool
	}{
		{"owner sees invoice_paid", ownerID, []string{ownerRole}, employeeType, invoicePaidAction, true},
		{"owner sees contract_priced", ownerID, []string{ownerRole}, employeeType, contractPricedAction, true},
		{"employee sees invoice_paid", employeeID, []string{doulaRole}, employeeType, invoicePaidAction, true},
		{"employee sees contract_priced", employeeID, []string{doulaRole}, employeeType, contractPricedAction, true},
		{"employee sees visit_logged", employeeID, []string{doulaRole}, employeeType, "visit_logged", true},
		{"contractor denied invoice_paid", contractorID, []string{doulaRole}, contractorType, invoicePaidAction, false},
		{"contractor denied contract_priced", contractorID, []string{doulaRole}, contractorType, contractPricedAction, false},
		{"contractor sees offer_accepted", contractorID, []string{doulaRole}, contractorType, "offer_accepted", true},
		// #972: the Contract entity's own lifecycle actions leave the
		// money set -- a contractor now reads contract_signed same as
		// anyone else, since it carries no price.
		{"contractor sees contract_signed", contractorID, []string{doulaRole}, contractorType, contractSignedAction, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			reader := staffauth.NewReader(tc.staffID, tc.roles, tc.employmentType)
			if got := activitygate.CanSeeAction(reader, activity.SubjectEngagement, tc.action); got != tc.want {
				t.Fatalf("CanSeeAction(engagement, %q) = %v, want %v", tc.action, got, tc.want)
			}
		})
	}
}

// TestCanAccessSubject_Client proves the shared gate's client Rule
// reproduces client.DetailHandler's own reader.CanAccessClient check
// (client/detail.go): attachment reaches through any of the Client's
// Engagements, per ADR-0017. Mirrors
// staffauth_test.TestReader_CanAccessClient one layer up.
func TestCanAccessSubject_Client(t *testing.T) {
	requireOwnerAndContractorAccess(t, "Gate Client Access Practice", activity.SubjectClient)
}

// TestCanAccessSubject_ClientFieldTemplateUnregistered pins #485's AC5
// choice for client_field_template specifically, rather than relying only
// on the generic "bogus kind" pin: clientfieldtemplate.Save writes
// activity rows (template.go), but no handler reads them back, so there
// is no access rule to reuse yet -- it is deliberately absent from the
// registry, refused like any other unregistered kind, until a reader
// exists to register one.
func TestCanAccessSubject_ClientFieldTemplateUnregistered(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate Client Field Template Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-cft-owner", []string{ownerRole}, employeeType)
	reader, tx := buildReader(t, db, practiceID, ownerID, []string{ownerRole}, employeeType)

	got, err := activitygate.CanAccessSubject(t.Context(), tx, reader, "client_field_template", practiceID)
	if err != nil {
		t.Fatalf("CanAccessSubject: %v", err)
	}
	if got {
		t.Fatal("CanAccessSubject(client_field_template) = true, want false: no reader exists yet to justify registering it")
	}
}

// TestBypasses proves Bypasses (the SQL-parameter form
// engagement.ListActivityHandler passes as its query's moneyGate
// placeholder) agrees with CanSeeAction's own check: an Owner and an
// employed Doula both bypass; a contractor does not.
func TestBypasses(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate Bypasses Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-bypasses-owner", []string{ownerRole}, employeeType)
	employeeID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-bypasses-employee", []string{doulaRole}, employeeType)
	contractorID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-bypasses-contractor", []string{doulaRole}, contractorType)

	ownerReader := staffauth.NewReader(ownerID, []string{ownerRole}, employeeType)
	if !activitygate.Bypasses(ownerReader) {
		t.Fatal("Bypasses(owner) = false, want true")
	}
	employeeReader := staffauth.NewReader(employeeID, []string{doulaRole}, employeeType)
	if !activitygate.Bypasses(employeeReader) {
		t.Fatal("Bypasses(employee doula) = false, want true")
	}
	contractorReader := staffauth.NewReader(contractorID, []string{doulaRole}, contractorType)
	if activitygate.Bypasses(contractorReader) {
		t.Fatal("Bypasses(contractor doula) = true, want false")
	}
}

// TestCanAccessSubject_Membership pins the membership Rule to the roster
// it describes (#1148): staffauth's ListStaffHandler and
// ListMembershipHistoryHandler are both mounted OwnerAndAdmin, so an
// Owner and an Admin reach a Membership row in the feed and nobody else
// does -- including an employed Doula, who holds ambient reach over every
// Engagement and Client at the Practice and still does not read the
// roster's history.
func TestCanAccessSubject_Membership(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate Membership Access Practice")
	subjectID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-membership-subject", []string{doulaRole}, employeeType)

	requireAccess(t, db, practiceID, activity.SubjectMembership, subjectID, []accessCase{
		{ownerReachesCase, subjectID, []string{ownerRole}, employeeType, true},
		{adminReachesCase, subjectID, []string{adminRole}, employeeType, true},
		{employeeRefusedCase, subjectID, []string{doulaRole}, employeeType, false},
		{contractorRefusedCase, subjectID, []string{doulaRole}, contractorType, false},
	})
}

// TestCanAccessSubject_ConsultationRequest is #3177's Rule: an Owner and an
// Admin read a Consultation Request's acts, as they read the inbox it
// belongs to, and no Doula does.
func TestCanAccessSubject_ConsultationRequest(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate Consultation Request Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-request-owner", []string{ownerRole}, employeeType)

	requireOwnerAndAdminOnly(t, db, practiceID, activity.SubjectConsultationRequest, ownerID, ownerID)
	requireRestrictsNothing(t, activity.SubjectConsultationRequest,
		[]string{string(activity.ActionConsultationRequestAdded), string(activity.ActionConsultationRequestDismissed)})
}

// TestCanSeeAction_MembershipRestrictsNothing pins the other half of the
// membership Rule: RestrictedActions is nil, so no Membership action is
// held back from a reader who reaches the subject at all. Every reader
// who reaches one is already inside ADR-0008's money tier, and no
// Membership action carries what the Practice charges.
func TestCanSeeAction_MembershipRestrictsNothing(t *testing.T) {
	// The write side's own vocabulary, not a copy of it: a sixth
	// Membership action is one this test covers the moment it is named.
	var actions []string
	for _, action := range activity.MembershipActions() {
		actions = append(actions, string(action))
	}
	requireRestrictsNothing(t, activity.SubjectMembership, actions)
}

// TestCanAccessSubject_Practice proves #1255's Rule: an Owner and an
// Admin reach a Practice-scoped row (the MFA-required switch, a
// whole-Practice export, and the several other write sites gate.go's own
// comment names) and nobody else does -- the same population, and the
// same reasoning, as the roster's own Membership Rule above. An employed
// Doula's ambient reach over every Engagement and Client still does not
// extend to the Practice's own settings history, any more than it does
// to the roster's.
func TestCanAccessSubject_Practice(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Gate Practice Access Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "gate-practice-owner", []string{ownerRole}, employeeType)

	requireOwnerAndAdminOnly(t, db, practiceID, activity.SubjectPractice, practiceID, ownerID)
}

// TestCanSeeAction_PracticeRestrictsNothing is TestCanSeeAction_MembershipRestrictsNothing's
// counterpart: RestrictedActions is nil for practice too, because the
// base gate above is already narrower (Owner+Admin only) than ADR-0008's
// money tier (Owner+Admin+employed Doula) it would otherwise apply --
// nobody who reaches the subject at all needs a further per-action
// exclusion.
//
// Iterates a literal list rather than activity.MembershipActions()'s own
// shape deliberately: that vocabulary exists because every Membership
// action is written by one package (staffauth) behind one typed
// MembershipAction. A Practice-scoped action has no such home -- eight
// packages each write their own private action constant against this
// kind (activity/actions.go's own SubjectPractice comment names them) --
// so building the equivalent aggregator would mean exporting every one
// of those constants first, which is a bigger change than this ticket
// makes. The two actions below are copied from their write sites'
// literal strings (staffauth/mfarequired.go, export/entities.go) rather
// than invented.
func TestCanSeeAction_PracticeRestrictsNothing(t *testing.T) {
	requireRestrictsNothing(t, activity.SubjectPractice, []string{"mfa_required_enabled", "mfa_required_disabled", "practice_data_exported"})
}

// requireRestrictsNothing fails if kind holds back any of actions from an
// Owner who reaches the subject, or names a restricted set at all.
func requireRestrictsNothing(t *testing.T, kind string, actions []string) {
	t.Helper()
	if got := activitygate.RestrictedActions(kind); got != nil {
		t.Fatalf("RestrictedActions(%s) = %v, want nil", kind, got)
	}
	owner := staffauth.NewReader("owner-id", []string{ownerRole}, employeeType)
	for _, action := range actions {
		if !activitygate.CanSeeAction(owner, kind, action) {
			t.Errorf("CanSeeAction(owner, %s, %q) = false, want true", kind, action)
		}
	}
}
