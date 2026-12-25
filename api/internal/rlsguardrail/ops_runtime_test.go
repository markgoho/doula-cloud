// The third shape this package holds (ADR-0062): the database boundary
// between doula-api's app_runtime and doula-ops's ops_runtime, read from
// the catalog rather than from any one table's rows.
package rlsguardrail_test

import (
	"context"
	"database/sql"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// wantDefinerFunctions is every SECURITY DEFINER function each role may
// execute, written out. A definer function runs with its owner's rights,
// so one that reaches a role by a forgotten REVOKE ... FROM PUBLIC is a
// door the role was never meant to hold.
var wantDefinerFunctions = map[string][]string{
	"app_runtime": {
		"acknowledge_birth_plan(uuid)",
		"assistant_connection_for_token(text)",
		"claim_settlements_to_compare(timestamp with time zone)",
		"client_agree_added_hours(uuid,text,boolean,timestamp with time zone,text,text)",
		"client_hold_added_hours(uuid)",
		"client_hold_own_record()",
		"client_portal_holder_left_engagement(uuid,uuid)",
		"client_portal_sees_contract(uuid)",
		"client_portal_sees_invoice(uuid)",
		"client_portal_sees_staff(uuid)",
		"consultation_request_expire(timestamp with time zone,timestamp with time zone)",
		"consultation_request_receive(text,text,text,text,text,timestamp with time zone)",
		"consultation_requests_delete_unconverted()",
		"credit_purchase_by_payment(text)",
		"current_staff_id()",
		"dispute_alert(uuid)",
		"end_assistant_connections(text)",
		"engagement_doula_names(uuid)",
		"engagement_hours_bought(uuid)",
		"erase_client_feedback(uuid)",
		"flags_on_for_practice(uuid)",
		"invoice_attach_payment_intent(uuid,text)",
		"invoice_forget_payment_intent(uuid,text)",
		"erase_client_idempotency_keys(uuid)",
		"erase_portal_account_feedback(text)",
		"mark_portal_invite_refused(uuid,timestamp with time zone)",
		"merge_client_portal_links(uuid,uuid)",
		"operator_act_actor_name(uuid)",
		"signup_admits(text)",
		"signup_for_testing(text)",
		"portal_account_reaches_a_live_client(text)",
		"portal_account_reuse_for_accept(text,uuid)",
		"push_subscriptions_for_message_recipient(uuid,actor_type)",
		"qa_question_record(uuid,text,text,text[],timestamp with time zone,text,text,text,text,text,text,bigint,text,text,bigint,uuid)",
		"qa_questions_earlier(uuid[],timestamp with time zone)",
		"qa_spend_add(timestamp with time zone,bigint)",
		"qa_spend_read(timestamp with time zone)",
		"sweep_qa_question_rate_limits(timestamp with time zone)",
		"qa_fix_opened(uuid,integer)",
		"qa_fix_read(uuid)",
		"sweep_qa_questions(timestamp with time zone)",
		"queue_dispute_alert(uuid,timestamp with time zone)",
		"redact_absorbed_client(uuid)",
		"release_unreached_portal_account(text)",
		"staff_is_sole_owner(uuid)",
		"support_person_account_for_accept(text,uuid)",
		"support_person_care_of(uuid)",
		"support_person_name(uuid)",
		"support_person_reaches_engagement(uuid)",
		"support_person_sees_messages()",
		"upsert_push_subscription(actor_type,text,text,text)",
		"staff_was_ever_a_member_at_practice(uuid,uuid)",
		"sweep_consultation_request_rate_limits(timestamp with time zone)",
		"sweep_expired_idempotency_keys(timestamp with time zone)",
		"sweep_sealed_reads(timestamp with time zone)",
		"sweep_webhook_arrivals(timestamp with time zone)",
		"unnamed_objects(text[])",
	},
	"ops_runtime": {
		"ops_add_signup_address(text,boolean,uuid,timestamp with time zone)",
		"ops_clearinghouse_notices(uuid,integer)",
		"ops_qa_question_list(text[],text[],timestamp with time zone,uuid,integer)",
		"ops_qa_questions(text,text[],timestamp with time zone,uuid,integer)",
		"ops_qa_question(uuid)",
		"ops_qa_marks(uuid)",
		"ops_qa_run(uuid)",
		"ops_qa_spent()",
		"ops_mark_qa_question(uuid,text,text,uuid,timestamp with time zone)",
		"ops_unmark_qa_question(uuid,text)",
		"ops_delete_qa_question(uuid)",
		"ops_outbox_failures(text,uuid,integer)",
		"ops_requeue_outbox_row(text,uuid,timestamp with time zone)",
		"ops_record_clearinghouse_notice(uuid,text,uuid,timestamp with time zone)",
		"ops_dormant_practices(timestamp with time zone,timestamp with time zone,uuid,integer)",
		"ops_feedback_list(boolean,timestamp with time zone,uuid,integer)",
		"ops_feedback_piece(uuid)",
		"ops_find_staff(text)",
		"ops_first_signup_at()",
		"ops_flag_everyone()",
		"ops_flag_practices()",
		"ops_segments()",
		"ops_segment_practices(uuid)",
		"ops_set_flag_everyone(text,boolean)",
		"ops_set_flag_practice(text,uuid,boolean)",
		"ops_set_flag_segment(text,uuid,boolean)",
		"ops_create_segment(text)",
		"ops_rename_segment(uuid,text)",
		"ops_set_segment_practice(uuid,uuid,boolean)",
		"ops_delete_segment(uuid,text[])",
		"ops_founding_grant_practice(uuid)",
		"ops_legal_notice_owner_count()",
		"ops_legal_publications()",
		"ops_monthly_credits(timestamp with time zone,timestamp with time zone)",
		"ops_open_disputes()",
		"ops_sales_by_state(timestamp with time zone,timestamp with time zone,timestamp with time zone)",
		"ops_open_signup_gate(uuid,timestamp with time zone)",
		"ops_operator_log_names(uuid[],uuid[])",
		"ops_outbox_retries_exhausted(timestamp with time zone)",
		"ops_outbox_status(timestamp with time zone)",
		"ops_signup_address_added_at(text)",
		"ops_signup_allowlist(integer)",
		"ops_signup_gate()",
		"ops_signup_gate_opened_at()",
		"ops_publish_legal_version(uuid,text,date,boolean,timestamp with time zone)",
		"ops_record_founding_grant(uuid,uuid,integer,timestamp with time zone)",
		"ops_record_refund(uuid,uuid,integer,integer,text,text,uuid,timestamp with time zone)",
		"ops_refund_by_request_key(uuid,text)",
		"ops_refund_lots(uuid,timestamp with time zone)",
		"ops_record_second_factor_cleared(uuid,uuid,timestamp with time zone)",
		"ops_practice_deletion(uuid)",
		"ops_practice_for_testing(uuid)",
		"ops_practice_stripe(uuid)",
		"ops_practice_list(boolean,timestamp with time zone,timestamp with time zone,uuid,integer)",
		"ops_refund_practice(uuid)",
		"ops_second_factor_staff(uuid)",
		"ops_set_practice_for_testing(uuid,boolean)",
		"ops_unit_cost_credits(timestamp with time zone,timestamp with time zone)",
		"ops_unit_cost_practices(timestamp with time zone,timestamp with time zone)",
		"ops_unit_cost_platform_mail(timestamp with time zone,timestamp with time zone)",
		"ops_start_practice_deletion(uuid,uuid,timestamp with time zone,timestamp with time zone,timestamp with time zone)",
		"ops_webhook_event_types()",
		"ops_webhook_routes(timestamp with time zone)",
		"record_operator_activity(uuid,text,uuid,text,jsonb,uuid,timestamp with time zone)",
	},
}

func TestOpsRuntime_DefinerFunctionsEachRoleCanExecuteAreTheOnesOnTheRecord(t *testing.T) {
	db := testdb.New(t)

	for role, want := range wantDefinerFunctions {
		t.Run(role, func(t *testing.T) {
			got := testdb.Column[string](t, db.Admin,
				`SELECT p.oid::regprocedure::text
				   FROM pg_proc p
				   JOIN pg_namespace n ON n.oid = p.pronamespace
				  WHERE p.prosecdef
				    AND n.nspname NOT IN ('pg_catalog', 'information_schema')
				    AND has_function_privilege($1, p.oid, 'EXECUTE')
				  ORDER BY 1`, role)

			wantSorted := slices.Sorted(slices.Values(want))
			if !slices.Equal(got, wantSorted) {
				t.Errorf("%s can execute these SECURITY DEFINER functions:\n%s\nwant:\n%s\n(a function off the list is usually a missing REVOKE EXECUTE ... FROM PUBLIC)",
					role, strings.Join(got, "\n"), strings.Join(wantSorted, "\n"))
			}
		})
	}
}

// readsClientsException is the one definer function ops_runtime may
// execute that reads clients: a piece of Feedback, which names a Client
// sender by her own name (ADR-0062's Feedback exception, spec #2464
// story 56).
const readsClientsException = "ops_feedback_piece(uuid)"

// ADR-0062: no definer function ops_runtime can execute reads a Client
// record, but the one Feedback read. ops_runtime holds no grant on
// clients, so a function running with its own rights cannot.
func TestOpsRuntime_NoFunctionItCanExecuteReadsClients(t *testing.T) {
	db := testdb.New(t)

	got := testdb.Column[string](t, db.Admin,
		`SELECT p.oid::regprocedure::text
		   FROM pg_proc p
		   JOIN pg_namespace n ON n.oid = p.pronamespace
		  WHERE p.prosecdef
		    AND n.nspname NOT IN ('pg_catalog', 'information_schema')
		    AND has_function_privilege('ops_runtime', p.oid, 'EXECUTE')
		    AND p.prosrc ~* '\mclients\M'
		  ORDER BY 1`)
	if !slices.Equal(got, []string{readsClientsException}) {
		t.Errorf("these functions ops_runtime can execute name clients:\n%s\nwant only %s", strings.Join(got, "\n"), readsClientsException)
	}
}

func TestOpsRuntime_NoAppRuntimeRoleIsAMember(t *testing.T) {
	db := testdb.New(t)

	if members := appRuntimeRolesInOpsRuntime(t, db); len(members) > 0 {
		t.Fatalf("these app_runtime roles are members of ops_runtime: %v", members)
	}

	checked := testdb.Scalar[int](t, db.Admin,
		`SELECT count(*) FROM pg_roles WHERE pg_has_role(oid, 'app_runtime', 'MEMBER') AND NOT rolsuper`)
	if checked < 2 {
		t.Fatalf("checked %d app_runtime roles, want app_runtime and its test login at least", checked)
	}
}

func TestOpsRuntime_AMembershipGrantedToAppRuntimeIsCaught(t *testing.T) {
	db := testdb.New(t)
	if _, err := db.Admin.ExecContext(t.Context(), `GRANT ops_runtime TO app_runtime`); err != nil {
		t.Fatalf("grant: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Admin.ExecContext(context.Background(), `REVOKE ops_runtime FROM app_runtime`); err != nil {
			t.Errorf("revoke: %v", err)
		}
	})

	members := appRuntimeRolesInOpsRuntime(t, db)
	if !slices.Contains(members, "app_runtime") || !slices.Contains(members, "app_test") {
		t.Fatalf("after GRANT ops_runtime TO app_runtime the guard found %v, want app_runtime and app_test", members)
	}
}

// appRuntimeRolesInOpsRuntime is every role that is app_runtime,
// app_runtime_login or a member of app_runtime, and also holds
// ops_runtime. app_runtime_login exists only in Cloud SQL; locally its
// stand-ins are app_runtime's member logins.
func appRuntimeRolesInOpsRuntime(t *testing.T, db *testdb.DB) []string {
	t.Helper()
	return testdb.Column[string](t, db.Admin,
		`SELECT r.rolname
		   FROM pg_roles r
		  WHERE (r.rolname IN ('app_runtime', 'app_runtime_login')
		         OR pg_has_role(r.oid, 'app_runtime', 'MEMBER'))
		    AND NOT r.rolsuper
		    AND pg_has_role(r.oid, 'ops_runtime', 'MEMBER')`)
}

func TestOpsRuntime_OperatorActsIsAppendOnlyForEveryRole(t *testing.T) {
	db := testdb.New(t)

	operatorID := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO operators (identity_uid, name, email) VALUES ('op-append-only', 'Op', 'op@example.com') RETURNING id`)

	var actID string
	if err := db.Ops.QueryRowContext(t.Context(),
		`INSERT INTO operator_acts (operator_id, action) VALUES ($1, 'sign_in') RETURNING id`, operatorID,
	).Scan(&actID); err != nil {
		t.Fatalf("ops_runtime INSERT into operator_acts: %v", err)
	}
	var count int
	if err := db.Ops.QueryRowContext(t.Context(), `SELECT count(*) FROM operator_acts WHERE id = $1`, actID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("ops_runtime SELECT on operator_acts: count %d, err %v", count, err)
	}

	connections := map[string]*sql.DB{"ops_runtime": db.Ops, "app_runtime": db.App, "the superuser owner": db.Admin}
	for name, conn := range connections {
		for _, statement := range []string{
			`UPDATE operator_acts SET action = 'sign_out' WHERE id = $1`,
			`DELETE FROM operator_acts WHERE id = $1`,
			`TRUNCATE operator_acts`,
		} {
			var args []any
			if strings.Contains(statement, "$1") {
				args = []any{actID}
			}
			if _, err := conn.ExecContext(t.Context(), statement, args...); err == nil {
				t.Errorf("%s ran %q on operator_acts, want it refused", name, statement)
			}
		}
	}
	if err := db.Admin.QueryRowContext(t.Context(), `SELECT count(*) FROM operator_acts WHERE id = $1 AND action = 'sign_in'`, actID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("the act row after every refused change: count %d, err %v", count, err)
	}

	holders := testdb.Column[string](t, db.Admin,
		`SELECT r.rolname FROM pg_roles r
		  WHERE NOT r.rolsuper
		    AND r.rolname NOT LIKE 'pg\_%'
		    AND r.oid <> (SELECT relowner FROM pg_class WHERE oid = 'operator_acts'::regclass)
		    AND (has_table_privilege(r.oid, 'operator_acts', 'UPDATE')
		         OR has_table_privilege(r.oid, 'operator_acts', 'DELETE')
		         OR has_table_privilege(r.oid, 'operator_acts', 'TRUNCATE'))`)
	if len(holders) > 0 {
		t.Fatalf("these roles may UPDATE, DELETE or TRUNCATE operator_acts: %v", holders)
	}
}

func TestOpsRuntime_OperatorCostLinesIsAppendOnlyForEveryRole(t *testing.T) {
	db := testdb.New(t)
	actID := testdb.SeedOperatorAct(t, db, "Mark Goho")

	var lineID int64
	if err := db.Ops.QueryRowContext(t.Context(),
		`INSERT INTO operator_cost_lines (month, vendor, kind, amount_cents, operator_act_id)
		 VALUES ('2026-09-01', 'Example Mail', 'platform', 1234, $1) RETURNING id`, actID,
	).Scan(&lineID); err != nil {
		t.Fatalf("ops_runtime INSERT into operator_cost_lines: %v", err)
	}

	connections := map[string]*sql.DB{"doula-ops's login": db.Ops, "doula-api's login": db.App, "the superuser owner": db.Admin}
	for name, conn := range connections {
		for _, statement := range []string{
			`UPDATE operator_cost_lines SET amount_cents = 1 WHERE id = $1`,
			`DELETE FROM operator_cost_lines WHERE id = $1`,
			`TRUNCATE operator_cost_lines`,
		} {
			var args []any
			if strings.Contains(statement, "$1") {
				args = []any{lineID}
			}
			if _, err := conn.ExecContext(t.Context(), statement, args...); err == nil {
				t.Errorf("%s ran %q on operator_cost_lines, want it refused", name, statement)
			}
		}
	}
	if _, err := db.App.ExecContext(t.Context(), `SELECT count(*) FROM operator_cost_lines`); err == nil {
		t.Error("doula-api's login read operator_cost_lines, want it refused")
	}

	holders := testdb.Column[string](t, db.Admin,
		`SELECT r.rolname FROM pg_roles r
		  WHERE NOT r.rolsuper
		    AND r.rolname NOT LIKE 'pg\_%'
		    AND r.oid <> (SELECT relowner FROM pg_class WHERE oid = 'operator_cost_lines'::regclass)
		    AND (has_table_privilege(r.oid, 'operator_cost_lines', 'UPDATE')
		         OR has_table_privilege(r.oid, 'operator_cost_lines', 'DELETE')
		         OR has_table_privilege(r.oid, 'operator_cost_lines', 'TRUNCATE'))`)
	if len(holders) > 0 {
		t.Fatalf("these roles may UPDATE, DELETE or TRUNCATE operator_cost_lines: %v", holders)
	}
}

func TestOpsRuntime_HoldsNoTableGrantButTheOperatorsOwnTables(t *testing.T) {
	db := testdb.New(t)

	got := testdb.Column[string](t, db.Admin,
		`SELECT table_name || ' ' || privilege_type
		   FROM information_schema.role_table_grants
		  WHERE grantee = 'ops_runtime'
		  ORDER BY 1`)
	want := []string{
		"operator_acts INSERT", "operator_acts SELECT",
		"operator_connector_keys INSERT", "operator_connector_keys SELECT",
		"operator_cost_lines INSERT", "operator_cost_lines SELECT",
		"operator_passkey_challenges DELETE", "operator_passkey_challenges INSERT", "operator_passkey_challenges SELECT",
		"operator_passkeys DELETE", "operator_passkeys INSERT", "operator_passkeys SELECT",
		"operator_sessions DELETE", "operator_sessions INSERT", "operator_sessions SELECT", "operator_sessions UPDATE",
		"operators SELECT",
		// The limit on asking for a passkey challenge (#2426).
		"rate_limit_buckets INSERT", "rate_limit_buckets SELECT", "rate_limit_buckets UPDATE",
		"rate_limit_refusals INSERT",
	}
	slices.Sort(got)
	if !slices.Equal(got, want) {
		t.Fatalf("ops_runtime table grants = %v, want %v", got, want)
	}

	if _, err := db.Ops.ExecContext(t.Context(), `SELECT count(*) FROM practices`); err == nil || !strings.Contains(err.Error(), "permission denied") {
		t.Fatalf("ops_runtime read practices: want permission denied, got %v", err)
	}
}

func TestOpsRuntime_AppRuntimeCannotWriteARefundRow(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Refund Boundary")
	actID := testdb.SeedOperatorAct(t, db, "Mark Goho")
	var lotID string
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id)
		 VALUES ($1, 'purchase', 2, 2000, 0, 'pi_boundary') RETURNING id`, practiceID).Scan(&lotID); err != nil {
		t.Fatalf("seed lot: %v", err)
	}

	tx := db.BeginAs(t, testdb.Practice(practiceID))
	_, err := tx.ExecContext(t.Context(),
		`INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_refund_id, drawn_lot_id, refund_request_key, operator_act_id)
		 VALUES ($1, 'refund', -1, 2000, 0, 're_boundary', $2, 'key-boundary', $3)`, practiceID, lotID, actID)
	if err == nil || !strings.Contains(err.Error(), "row-level security") {
		t.Fatalf("app_runtime wrote a refund row: want a row-level security refusal, got %v", err)
	}
}

func TestOpsRuntime_AppRuntimeCannotWriteAFoundingGrantRow(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Grant Boundary")
	actID := testdb.SeedOperatorAct(t, db, "Mark Goho")

	tx := db.BeginAs(t, testdb.Practice(practiceID))
	_, err := tx.ExecContext(t.Context(),
		`INSERT INTO credit_ledger (practice_id, origin, quantity, operator_act_id) VALUES ($1, 'founding_grant', 3, $2)`, practiceID, actID)
	if err == nil || !strings.Contains(err.Error(), "row-level security") {
		t.Fatalf("app_runtime wrote a founding grant row: want a row-level security refusal, got %v", err)
	}
}

func TestOpsRuntime_AppRuntimeCannotWriteASupportClearRow(t *testing.T) {
	db := testdb.New(t)
	staffID := testdb.SeedStaff(t, db, "support-boundary")
	actID := testdb.SeedOperatorAct(t, db, "Mark Goho")

	_, err := db.App.ExecContext(t.Context(),
		`INSERT INTO staff_auth_events (staff_id, actor_operator_act_id, reason) VALUES ($1, $2, 'support')`, staffID, actID)
	if err == nil || !strings.Contains(err.Error(), "permission denied") {
		t.Fatalf("app_runtime wrote a support row: want permission denied, got %v", err)
	}

	if _, err := db.App.ExecContext(t.Context(),
		`INSERT INTO staff_auth_events (staff_id, actor_staff_id, reason) VALUES ($1, $1, 'enrolled')`, staffID); err != nil {
		t.Fatalf("app_runtime wrote a Staff member's own row: %v", err)
	}
}
