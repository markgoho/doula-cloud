package activity_test

import (
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/devicetime"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func TestRecord_StaffActor(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)

	diff, _ := json.Marshal(map[string]string{"note": "hello"})
	mustRecord(t, db.Admin, activity.Entry{
		PracticeID:  p.ID,
		SubjectKind: "membership",
		SubjectID:   staff.ID,
		Action:      "joined",
		Diff:        diff,
		Actor:       activity.StaffActor(staff.ID),
	})

	r := readRow(t, db, p.ID)
	if r.ActorKind != "staff" || r.ActorStaffID == nil || *r.ActorStaffID != staff.ID || r.ActorClientID != nil {
		t.Fatalf("row = %+v, want a staff actor naming %q", r, staff.ID)
	}
	if r.SubjectKind != "membership" || r.SubjectID != staff.ID || r.Action != "joined" {
		t.Fatalf("row = %+v, want subject membership/%q joined", r, staff.ID)
	}
}

func TestRecordPracticeChange_NamesThePracticeAsSubjectAndTheStaffMemberAsActor(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)

	if err := inTx(t, db.Admin, func(tx *sql.Tx) error {
		return activity.RecordPracticeChange(t.Context(), tx, p.ID, staff.ID, string(activity.ActionPracticeNameChanged), map[string]string{"nameAfter": "New"})
	}); err != nil {
		t.Fatalf("RecordPracticeChange: %v", err)
	}

	got := readRow(t, db, p.ID)
	if got.SubjectKind != activity.SubjectPractice || got.SubjectID != p.ID || got.Action != string(activity.ActionPracticeNameChanged) ||
		got.ActorKind != "staff" || got.ActorStaffID == nil || *got.ActorStaffID != staff.ID {
		t.Fatalf("row = %+v, want the Practice as subject and the Staff member as actor", got)
	}
	if got.Diff != `{"nameAfter": "New"}` {
		t.Fatalf("diff = %s", got.Diff)
	}
}

func TestRecord_ClientActor(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	client := fixture.Client(t, db, p)

	mustRecord(t, db.Admin, activity.Entry{
		PracticeID:  p.ID,
		SubjectKind: activity.SubjectClient,
		SubjectID:   client.ID,
		Action:      string(activity.ActionPortalSignInAddressChanged),
		Diff:        jsontext.Value(`{}`),
		Actor:       activity.ClientActor(client.ID),
	})

	r := readRow(t, db, p.ID)
	if r.ActorKind != "client" || r.ActorClientID == nil || *r.ActorClientID != client.ID || r.ActorStaffID != nil {
		t.Fatalf("row = %+v, want a client actor naming %q", r, client.ID)
	}
}

func TestRecord_SystemActor(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)

	mustRecord(t, db.Admin, activity.Entry{
		PracticeID:  p.ID,
		SubjectKind: activity.SubjectMembership,
		SubjectID:   staff.ID,
		Action:      string(activity.ActionSecondFactorCleared),
		Diff:        nil,
		Actor:       activity.SystemActor(),
	})

	r := readRow(t, db, p.ID)
	if r.ActorKind != "system" || r.ActorStaffID != nil || r.ActorClientID != nil {
		t.Fatalf("row = %+v, want a system actor naming nobody", r)
	}
	if r.Diff != "{}" {
		t.Fatalf("diff = %q, want a nil Diff to fall back to an empty object", r.Diff)
	}
}

// TestRecord_AboutNamesTheRecordBesideTheDiff: About adds the record's id
// to whatever the write site's diff already says, and to an empty one.
func TestRecord_AboutNamesTheRecordBesideTheDiff(t *testing.T) {
	for name, diff := range map[string]jsontext.Value{"a diff": jsontext.Value(`{"amountCents": 100}`), "no diff": nil} {
		t.Run(name, func(t *testing.T) {
			db := testdb.New(t)
			p := fixture.Practice(t, db)
			staff := fixture.Staff(t, db, p)
			if err := record(t, db.Admin, activity.Entry{
				PracticeID:  p.ID,
				SubjectKind: activity.SubjectEngagement,
				SubjectID:   staff.ID,
				Action:      string(activity.ActionInvoiceRaised),
				Diff:        diff,
				Actor:       activity.StaffActor(staff.ID),
			}, activity.About(activity.DiffKeyInvoiceID, "inv-1"), activity.About(activity.DiffKeyContractID, "con-1")); err != nil {
				t.Fatalf("record: %v", err)
			}
			var fields map[string]any
			if err := json.Unmarshal([]byte(readRow(t, db, p.ID).Diff), &fields); err != nil {
				t.Fatalf("unmarshal diff: %v", err)
			}
			if fields["invoiceId"] != "inv-1" || fields["contractId"] != "con-1" || (diff != nil && fields["amountCents"] != 100.0) {
				t.Fatalf("diff = %v, want the write site's fields and both ids", fields)
			}
		})
	}
}

// TestRecord_AboutRefusesADiffThatIsNotAnObject: an id has nowhere to go in
// an array, so the write fails rather than dropping it.
func TestRecord_AboutRefusesADiffThatIsNotAnObject(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)
	err := record(t, db.Admin, activity.Entry{
		PracticeID:  p.ID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   staff.ID,
		Action:      string(activity.ActionInvoiceRaised),
		Diff:        jsontext.Value(`[1]`),
		Actor:       activity.StaffActor(staff.ID),
	}, activity.About(activity.DiffKeyInvoiceID, "inv-1"))
	if err == nil {
		t.Fatal("record wrote an array diff with an id, want a refusal")
	}
}

// TestRecord_CreatedAtIsTheCallersInstant: a write site that names the
// instant (#1547's terms_accepted, read through clock.Now) gets that
// instant in created_at, not the database's now().
func TestRecord_CreatedAtIsTheCallersInstant(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)
	at := time.Date(2026, 10, 23, 9, 15, 0, 0, time.UTC)

	mustRecord(t, db.Admin, activity.Entry{
		PracticeID:  p.ID,
		SubjectKind: activity.SubjectPractice,
		SubjectID:   p.ID,
		Action:      "terms_accepted",
		Actor:       activity.StaffActor(staff.ID),
		CreatedAt:   at,
	})

	if got := readRow(t, db, p.ID).CreatedAt; !got.Equal(at) {
		t.Fatalf("created_at = %s, want %s", got, at)
	}
}

// TestCatalog_AClientReadsExactlyThese is the second check on the catalog's
// readers: written by hand, never derived from it. Everything else stays off
// her ledger (GLOSSARY.md's Activity entry).
func TestCatalog_AClientReadsExactlyThese(t *testing.T) {
	want := []string{
		"birth_plan_acknowledged", "birth_plan_edited", "birth_plan_started",
		"care_phase_changed", "engagement_completed", "engagement_created",
		"contract_amount_overridden", "contract_amount_repriced", "contract_created", "contract_priced",
		"contract_hours_added", "contract_hours_agreed", "contract_hours_withdrawn",
		"contract_sent", "contract_signed", "contract_taken_back", "contract_voided", "doula_picked",
		"invoice_paid", "invoice_payment_failed", "invoice_payment_processing", "invoice_raised", "invoice_receipt_downloaded",
		"invoice_voided", "invoice_written_off",
		"payment_recorded", "payment_refund_failed", "payment_refunded", "payment_reversed",
		"portal_account_linked", "portal_account_provisioned", "portal_invite_sent",
		"push_notifications_disabled", "push_notifications_enabled",
		"superbill_downloaded", "superbill_issued",
		"support_person_invited", "support_person_joined", "support_person_messages_shared",
		"support_person_messages_stopped", "support_person_removed",
		"visit_list_item_added", "visit_list_item_changed", "visit_list_item_done", "visit_list_item_removed",
		"visit_logged", "visit_notes_edited", "visit_scheduled", "visit_timing_recorded",
		"visit_request_answered", "visit_request_canceled", "visit_request_changed", "visit_request_closed",
		"visit_requested",
	}
	slices.Sort(want)
	got := activity.ActionsWhere(func(k activity.Kind) bool { return k.Readers.Client() })
	if !slices.Equal(got, want) {
		t.Fatalf("a Client reads %v, want exactly %v", got, want)
	}
}

// An action whose readers are not stated is read by nobody outside.
func TestReaders_UndecidedReadsNothing(t *testing.T) {
	var undecided activity.Readers
	if undecided.Client() || undecided.Contractor() {
		t.Fatal("undecided readers let a Client or a contractor read")
	}
}

// TestBirthPlanActions_NamesEveryBirthPlanAction proves #2219's set holds
// every action whose name carries the Birth Plan, sorted, and none of
// them kept from a Client: the portal reader adds the set only where a
// Birth Plan is not offered, so one already excluded everywhere would
// mean the Birth Plan was never on her ledger to begin with.
func TestBirthPlanActions_NamesEveryBirthPlanAction(t *testing.T) {
	got := activity.BirthPlanActions()
	want := []activity.EngagementAction{
		activity.ActionBirthPlanAcknowledged,
		activity.ActionBirthPlanEdited,
		activity.ActionBirthPlanStarted,
	}
	if !slices.Equal(got, want) {
		t.Fatalf("BirthPlanActions() = %v, want %v", got, want)
	}
	for _, a := range got {
		if k, _ := activity.KindOf(activity.SubjectEngagement, string(a)); !k.Readers.Client() {
			t.Errorf("%q is kept from a Client; it would never reach her ledger at all", a)
		}
	}
}

// TestRecord_ScopedToLetsAWriteOutsideStaffauthMiddlewarePassRLS proves
// the landmine ADR-0022 names for a write site with no per-request
// app.current_practice_id (a Client-portal or webhook path): a Record
// call carrying activity.ScopedTo passes activity's own RLS policy,
// where a plain Record call from the same session does not.
func TestRecord_ScopedToLetsAWriteOutsideStaffauthMiddlewarePassRLS(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	client := fixture.Client(t, db, p)
	entry := activity.Entry{
		PracticeID:  p.ID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   client.ID,
		Action:      "contract_signed",
		Diff:        jsontext.Value(`{"contractId": "c-1"}`),
		Actor:       activity.ClientActor(client.ID),
	}

	// Each write is its own transaction: a failed statement aborts the
	// rest of a Postgres transaction (SQLSTATE 25P02), so the RLS failure
	// and the ScopedTo success cannot share one.
	if err := record(t, db.App, entry); err == nil {
		t.Fatal("expected Record to fail RLS with no app.current_practice_id set, got no error")
	}
	if err := record(t, db.App, entry, activity.ScopedTo(p.ID)); err != nil {
		t.Fatalf("Record with ScopedTo: %v", err)
	}
}

// Record refuses an entry that does not name the record its action opens,
// before anything is written.
func TestRecord_RefusesAnEntryThatNamesNothingToOpen(t *testing.T) {
	for name, diff := range map[string]jsontext.Value{
		"no diff": nil, "another key": jsontext.Value(`{"visitId": "v-1"}`),
		"an empty id": jsontext.Value(`{"contractId": ""}`), "not an object": jsontext.Value(`[1]`),
	} {
		err := activity.Record(t.Context(), nil, activity.Entry{
			SubjectKind: activity.SubjectEngagement, Action: string(activity.ActionContractSigned), Diff: diff,
		})
		if err == nil {
			t.Errorf("%s: written, want a refusal", name)
		}
	}
}

func TestRecordOnEngagement_MarshalsItsDiffAndTakesACallersID(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)
	const id = "00000000-0000-0000-0000-000000004032"
	if err := inTx(t, db.Admin, func(tx *sql.Tx) error {
		return activity.RecordOnEngagement(t.Context(), tx, p.ID, staff.ID, activity.StaffActor(staff.ID),
			activity.ActionKindChanged, map[string]string{"kindAfter": "birth"}, activity.WithID(id))
	}); err != nil {
		t.Fatalf("RecordOnEngagement: %v", err)
	}
	got := readRow(t, db, p.ID)
	if got.SubjectKind != activity.SubjectEngagement || got.Diff != `{"kindAfter": "birth"}` {
		t.Fatalf("row = %+v", got)
	}
	if n := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM activity WHERE id = $1`, id); n != 1 {
		t.Fatalf("rows with the caller's id = %d, want 1", n)
	}

	// A diff that is already JSON is written as it is, never encoded again.
	if err := inTx(t, db.Admin, func(tx *sql.Tx) error {
		return activity.RecordOnEngagement(t.Context(), tx, p.ID, staff.ID, activity.StaffActor(staff.ID),
			activity.ActionKindChanged, []byte(`{"kindAfter": "bytes"}`))
	}); err != nil {
		t.Fatalf("RecordOnEngagement: %v", err)
	}
	if n := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM activity WHERE diff->>'kindAfter' = 'bytes'`); n != 1 {
		t.Fatalf("rows with the bytes written as they are = %d, want 1", n)
	}

	at := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	for _, diff := range []any{nil, jsontext.Value(`{"kindAfter": "value"}`)} {
		if err := inTx(t, db.Admin, func(tx *sql.Tx) error {
			return activity.RecordOnEngagement(t.Context(), tx, p.ID, staff.ID, activity.StaffActor(staff.ID),
				activity.ActionKindChanged, diff, activity.At(at))
		}); err != nil {
			t.Fatalf("RecordOnEngagement: %v", err)
		}
	}
	if n := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM activity WHERE created_at = $1 AND diff::text IN ('{}', '{"kindAfter": "value"}')`, at); n != 2 {
		t.Fatalf("rows at the named instant = %d, want 2", n)
	}
}

// TestRecord_HeldOnADeviceKeepsBothTimes: an act made with no signal says when it
// was made there beside when the server heard of it (ADR-0059).
func TestRecord_HeldOnADeviceKeepsBothTimes(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)
	made := time.Date(2027, 1, 5, 14, 14, 0, 0, time.UTC)
	heard := made.Add(3 * time.Hour)
	ctx := devicetime.Into(clock.Into(t.Context(), func() time.Time { return heard }), made)

	if err := inTx(t, db.Admin, func(tx *sql.Tx) error {
		return activity.RecordPracticeChange(ctx, tx, p.ID, staff.ID, string(activity.ActionPracticeNameChanged), map[string]string{"nameAfter": "New"})
	}); err != nil {
		t.Fatal(err)
	}

	if got := readRow(t, db, p.ID).CreatedAt; !got.Equal(heard) {
		t.Fatalf("created_at = %v, want the server's %v", got, heard)
	}
	if got := testdb.Scalar[time.Time](t, db.Admin, `SELECT written_on_device_at FROM activity WHERE practice_id = $1`, p.ID); !got.Equal(made) {
		t.Fatalf("written_on_device_at = %v, want the device's %v", got, made)
	}
}
