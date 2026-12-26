package client

import "slices"

// DataTable is what Erasure, merge and export do with one table that holds a
// Client's data (ADR-0027, ADR-0040). datamap_test.go checks every answer
// against the schema and against the acts themselves. Erasure does not run
// from it: its order and per-table rules stay in erase.go.
type DataTable struct {
	Name string
	// NoForeignKey marks a table that holds a Client's data though no
	// foreign key leads from it to clients, so the schema walk cannot find it.
	NoForeignKey bool

	// Deleted says Erasure deletes her rows. Otherwise the rows stay, and
	// every text, jsonb and bytea column is in Erased or in Kept by reason.
	// A JSON column of payer codes and payer words is Erased when its words
	// go, though its codes stay (payerwords.go).
	Deleted bool
	Erased  []string
	Kept    map[string][]string

	// A covered Practice's Deletion (#4696) deletes the rows, unless
	// AfterDeletion says why DoulaCloud keeps them. Then it empties the
	// columns in ErasedByDeletion, beyond what Erasure already had.
	AfterDeletion    string
	ErasedByDeletion []string

	// Moves says a merge re-points client_id at the surviving record.
	// Otherwise Stays says why the rows need no move.
	Moves bool
	Stays string

	// ExportFile is the file of the Practice export that carries the table,
	// and Omitted names its columns that the file leaves out.
	// Otherwise NotExported says why there is no file.
	ExportFile  string
	Omitted     map[string][]string
	NotExported string
}

// DataTables answers for every table that holds a Client's data.
func DataTables() []DataTable { return slices.Clone(dataTables) }

const portalUsers = "client_portal_users"

const (
	followsEngagement = "no client_id: follows its Engagement"
	followsRow        = "no client_id: follows the row it belongs to"

	careRecord    = "the record of care (ADR-0027)"
	billingRecord = "the record of billing (ADR-0027)"
	contractual   = "the contractual record (ADR-0027)"
	closedSet     = "a value from a fixed set"
	reference     = "an identifier or a code, not words about the Client"
	retryState    = "the send worker's own retry state"
	staffOwn      = "a Staff member's own details"
	sealed        = "sealed under the Client's own key, which Erasure destroys (ADR-0027)"
	heldForClaim  = "what a submitted Claim carried, held until the Owner finishes the Erasure (ADR-0031)"
	loginOwn      = "the account's own, not tied to one Client record"

	ledgerHangs = "the Credit ledger, the Invoices or the audit trail names the row"
	ourAccounts = "DoulaCloud's own accounts: amounts, dates and what was sent"
	auditTrail  = "who did what, and when"
	notOfOne    = "not a record of one Practice"

	notARecord = "a send queue, not a record the Practice owns (#288)"
	credential = "a sign-in secret or session, never exported (#288)"
)

//nolint:goconst // as dataTables
func outboxTable(name string, more map[string][]string) DataTable {
	kept := map[string][]string{retryState: {"last_error"}}
	for why, columns := range more {
		kept[why] = append(kept[why], columns...)
	}
	return DataTable{Name: name, Kept: kept, Stays: followsRow, NotExported: notARecord}
}

// noticeTable is an outbox that writes the Client's own address on the row,
// which Erasure empties.
func noticeTable(name string) DataTable {
	t := outboxTable(name, nil)
	t.Erased = []string{"sent_to_address"}
	return t
}

// sentRecord is an outbox whose rows a covered Practice's Deletion leaves,
// because the row each one hangs on stays.
func sentRecord(t DataTable) DataTable {
	t.AfterDeletion = ourAccounts
	return t
}

//nolint:goconst // a table of column names, where a repeated name shares no meaning
var dataTables = []DataTable{
	{
		Name:          "clients",
		AfterDeletion: ledgerHangs,
		Erased: []string{"given_name", "family_name", "preferred_name", factEmail, factPhone, "address_line1", "address_line2",
			"address_locality", "address_region", "address_postal_code", "date_of_birth", "field_values"},
		Stays:      "a merge tombstones the absorbed row, which is never deleted (ADR-0040)",
		ExportFile: "client.csv",
	},
	{
		Name:        "client_data_keys",
		Deleted:     true,
		Stays:       "each record keeps its own key, since its Activity stays sealed under it (ADR-0040)",
		NotExported: "key material (#288)",
	},
	{
		Name:          "client_erasure_holds",
		AfterDeletion: auditTrail,
		Kept: map[string][]string{
			heldForClaim: {"given_name", "family_name", "preferred_name", "address_line1", "address_line2", "address_locality", "address_region", "address_postal_code"},
			"fixed wording that names no one (ADR-0031)": {"client_notice"},
		},
		Stays:      "only an erased record has one, and an erased record is never merged",
		ExportFile: "held_claim_record.csv",
		Omitted:    map[string][]string{"only an open hold is exported, and it has neither": {"finished_by"}},
	},
	{
		Name: "client_notes", Deleted: true, Moves: true,
		ExportFile: "client_note.csv",
	},
	{
		Name: "telehealth_consents", Moves: true,
		Kept:       map[string][]string{closedSet: {"given"}},
		ExportFile: "telehealth_consent.csv",
	},
	{
		Name: "written_recommendations", Moves: true,
		Kept:       map[string][]string{careRecord: {"practitioner_name", "license_number"}},
		ExportFile: "written_recommendation.csv",
	},
	{
		Name:          portalUsers,
		AfterDeletion: auditTrail,
		Erased:        []string{"identity_uid", "accepted_given_name_digest", "accepted_family_name_digest", "accepted_email_digest"},
		Moves:         true,
		NotExported:   credential,
	},
	{
		Name:          "support_people",
		AfterDeletion: auditTrail,
		Erased:        []string{"name", factEmail, "identity_uid"},
		Stays:         followsEngagement,
		ExportFile:    "support_person.csv",
		Omitted: map[string][]string{
			credential: {"identity_uid", "invite_token", "invite_token_expires_at"},
			"given to DoulaCloud by the Client and not shown to the Practice (ADR-0083)": {factEmail},
		},
	},
	{
		Name:       "consultation_requests",
		Erased:     []string{"message"},
		Kept:       map[string][]string{"never held on a request that names a Client (00187)": {"name", factEmail, factPhone, "dedupe_digest"}},
		Moves:      true,
		ExportFile: "consultation_request.csv",
		Omitted:    map[string][]string{"a repeat-detection hash, not the Practice's record": {"dedupe_digest"}},
	},
	{
		Name: "client_drafts",
		Kept: map[string][]string{"never held once its request names a Client (#1715)": {
			"given_name", "family_name", "preferred_name", factEmail, factPhone,
		}},
		Stays:       followsRow,
		NotExported: "an Add a Client form nobody has saved yet, its writer's own (#1715)",
	},
	{
		Name:             "engagements",
		AfterDeletion:    ledgerHangs,
		ErasedByDeletion: []string{"due_date", "first_due_date", "pregnancy_ended_on", "ending_note"},
		Kept:             map[string][]string{careRecord: {"ending_note"}},
		Omitted:          map[string][]string{"what the locks read; the file carries the status and due date": {"ever_completed", "first_due_date"}},
		Moves:            true,
		ExportFile:       "engagement.csv",
	},
	{
		Name:       "engagement_requests",
		Kept:       map[string][]string{careRecord: {"note", "reason"}},
		Moves:      true,
		ExportFile: "engagement_request.csv",
	},
	{
		Name: "feedback", Deleted: true,
		Stays:       "it is DoulaCloud's, not the Practice's, and Erasure reaches the absorbed record's",
		NotExported: "it goes to DoulaCloud only, never to the Practice (#1501)",
	},
	{
		Name: "idempotency_keys", Deleted: true,
		Stays:       "a stored reply to one request, which Erasure deletes under either record",
		NotExported: notARecord,
	},
	{
		Name:             "activity",
		AfterDeletion:    auditTrail,
		ErasedByDeletion: []string{"diff"},
		Kept:             map[string][]string{"the audit log takes no update; a Client's own diffs are sealed (ADR-0022, ADR-0027)": {"diff"}, closedSet: {"subject_kind", "action"}},
		Stays:            "append-only, and sealed under the record's own key (ADR-0040)",
		ExportFile:       "activity.csv",
	},
	{
		Name:          "sealed_reads",
		AfterDeletion: auditTrail,
		Kept:          map[string][]string{closedSet: {"source", "fields"}},
		Stays:         "append-only, and read from the surviving record (ADR-0040)",
		ExportFile:    "sealed_read.csv",
	},

	{
		Name: "claims", Stays: followsEngagement, ExportFile: "claim.csv",
	},
	{
		Name:  "consultation_request_outbox",
		Kept:  map[string][]string{retryState: {"last_error"}, staffOwn: {"sent_to_address"}},
		Stays: followsRow, NotExported: notARecord,
	},
	{
		Name:       "cant_do_requests",
		Erased:     []string{"reason"},
		Stays:      followsEngagement,
		ExportFile: "cant_do_request.csv",
	},
	{
		Name:       "contract_void_requests",
		Kept:       map[string][]string{contractual: {"reason", "decline_reason"}},
		Stays:      followsEngagement,
		ExportFile: "contract_void_request.csv",
	},
	{
		Name:       "contract_added_hours",
		Kept:       map[string][]string{contractual: {"description", "signer_full_name", "signer_ip", "signed_pdf_object_path"}},
		Stays:      followsEngagement,
		ExportFile: "contract_added_hours.csv",
	},
	{
		Name:             "contracts",
		AfterDeletion:    ledgerHangs,
		ErasedByDeletion: []string{"prose", "signed_pdf_object_path", "signer_full_name", "signer_ip"},
		Erased:           []string{"merge_field_values"},
		Kept:             map[string][]string{contractual: {"prose", "signed_pdf_object_path", "signer_full_name", "signer_ip"}},
		Stays:            followsEngagement,
		ExportFile:       "contract.csv",
		Omitted: map[string][]string{
			"computed by the database from the status and the dates the file carries": {"stepped_at"},
		},
	},
	{
		Name:          "credit_ledger",
		AfterDeletion: ourAccounts,
		Kept:          map[string][]string{billingRecord: {"billing_state", "refund_request_key", "stripe_payment_intent_id", "stripe_refund_id"}},
		Stays:         followsEngagement,
		ExportFile:    "credit_ledger.csv",
		Omitted:       map[string][]string{"what Stripe charged DoulaCloud, which no Practice screen shows": {"stripe_fee_cents"}},
	},
	{
		Name:          "credit_disputes",
		AfterDeletion: ourAccounts,
		Kept:          map[string][]string{billingRecord: {"stripe_dispute_id", "stripe_payment_intent_id"}},
		Stays:         followsRow,
		ExportFile:    "credit_disputes.csv",
	},
	sentRecord(outboxTable("dispute_alert_outbox", nil)),
	{
		Name:       "eligibility_checks",
		Erased:     []string{"reported_first_name", "reported_last_name", "reported_date_of_birth", "plan_name", "raw"},
		Kept:       map[string][]string{billingRecord: {"clearinghouse_payer_id", "outcome", "plan", "reason"}},
		Stays:      followsEngagement,
		ExportFile: "eligibility_check.csv",
		Omitted:    map[string][]string{"the raw response and the clearinghouse's own payer code are kept for the record": {"raw", "clearinghouse_payer_id"}},
	},
	{
		Name:       "engagement_attachments",
		Kept:       map[string][]string{contractual: {"fee_terms"}},
		Stays:      followsEngagement,
		ExportFile: "engagement_attachment.csv",
	},
	{
		Name: "on_call_stretches", Stays: followsEngagement, ExportFile: "on_call_stretch.csv",
	},
	{
		Name:       "engagement_coverage_gaps",
		Kept:       map[string][]string{"why a Doula is away, not about the Client": {"reason"}},
		Stays:      followsEngagement,
		ExportFile: "coverage_gap.csv",
	},
	{
		Name:       "engagement_offers",
		Erased:     []string{"client_first_initial", "client_area", "due_date", "decline_reason"},
		Kept:       map[string][]string{contractual: {"terms"}, credential: {"access_code_digest"}},
		Stays:      followsEngagement,
		ExportFile: "engagement_offer.csv",
		Omitted:    map[string][]string{credential: {"access_code_digest"}},
	},
	{
		Name:       "family_picks",
		Stays:      followsEngagement,
		ExportFile: "family_pick.csv",
	},
	outboxTable("engagement_request_outbox", nil),
	{
		Name:          "invoices",
		AfterDeletion: ourAccounts,
		Kept:          map[string][]string{billingRecord: {"currency", "reference", "stripe_payment_intent_id"}},
		Stays:         followsEngagement,
		ExportFile:    "invoice.csv",
		Omitted:       map[string][]string{"a counter for retrying a charge with Stripe": {"payment_intent_attempt"}},
	},
	{
		Name:       "invoice_visit_hours",
		Stays:      followsEngagement,
		ExportFile: "invoice_visit_hours.csv",
	},
	{
		Name:          "invoice_reminders",
		AfterDeletion: ourAccounts,
		Stays:         followsEngagement,
		ExportFile:    "invoice_reminder.csv",
		Omitted:       map[string][]string{"which mail carried it": {"outbox_id"}},
	},
	{
		Name:       "messages",
		Kept:       map[string][]string{careRecord: {"body", "attachment_content_type", "attachment_filename", "attachment_object_path"}},
		Stays:      followsEngagement,
		ExportFile: "message.csv",
	},
	{
		Name:       "notification_preferences",
		Kept:       map[string][]string{"keyed on the account, and left by Erasure (00067)": {"identity_uid"}},
		Stays:      followsEngagement,
		ExportFile: "notification_preference.csv",
		Omitted:    map[string][]string{"a sign-in identifier, the same at every Practice; the file names the Client instead": {"identity_uid"}},
	},
	{
		Name:       "payer_periods",
		Erased:     []string{"member_id", "sex"},
		Kept:       map[string][]string{billingRecord: {"jurisdiction", "kind", "plan"}},
		Stays:      followsEngagement,
		ExportFile: "payer_period.csv",
	},
	{
		Name:       "plan_instances",
		Kept:       map[string][]string{careRecord: {"answers", "fields"}},
		Stays:      followsEngagement,
		ExportFile: "plan_instance.csv",
	},
	sentRecord(outboxTable("portal_invite_outbox", nil)),
	{
		Name:   "superbills",
		Erased: []string{"client_given_name", "client_family_name", "client_date_of_birth", "client_address_line1", "client_address_line2", "client_address_locality", "client_address_region", "client_address_postal_code", "void_reason"},
		Kept: map[string][]string{billingRecord: {"reference", "provider_billing_name", "provider_address_line1", "provider_address_line2",
			"provider_address_locality", "provider_address_region", "provider_address_postal_code", "provider_phone", "provider_ein", "provider_npi"}},
		Stays:      followsEngagement,
		ExportFile: "superbill.csv",
	},
	{
		Name:       "visit_requests",
		Erased:     []string{"note"},
		Kept:       map[string][]string{careRecord: {"times_of_day"}},
		Stays:      followsEngagement,
		ExportFile: "visit_request.csv",
	},
	{
		Name: "visit_list_items", Deleted: true,
		Stays:      followsEngagement,
		ExportFile: "visit_list_item.csv",
	},
	{
		Name:       "visits",
		Kept:       map[string][]string{careRecord: {"notes", "place", "recorded_type"}},
		Stays:      followsEngagement,
		ExportFile: "visit.csv",
	},
	{
		Name:       "engagement_handoff_notes",
		Kept:       map[string][]string{careRecord: {"body"}},
		Stays:      followsEngagement,
		ExportFile: "handoff_note.csv",
	},

	{
		Name:       "attachment_fee_payments",
		Erased:     []string{"note", "reason"},
		Kept:       map[string][]string{closedSet: {"kind"}},
		Stays:      followsEngagement,
		ExportFile: "doula_fee_payment.csv",
	},
	{
		Name:       "claim_acknowledgments",
		Erased:     []string{"messages"},
		Kept:       map[string][]string{billingRecord: {"payer_claim_number"}},
		Stays:      followsRow,
		ExportFile: "claim_acknowledgment.csv",
	},
	{
		Name: "claim_lines",
		Kept: map[string][]string{billingRecord: {"diagnosis_code", "in_person_exception", "limits", "modifiers", "payer_id", "place_of_service", "procedure_code",
			"program_id", "region", "region_place", "rendering_npi", "service_id"}, staffOwn: {"rendering_name"}},
		Stays:      followsRow,
		ExportFile: "claim_line.csv",
	},
	{
		Name:       "claim_paper_filings",
		Kept:       map[string][]string{billingRecord: {"delay_reason", "review_cause"}},
		Stays:      followsRow,
		ExportFile: "claim_paper_filing.csv",
	},
	{
		Name:       "claim_payer_answers",
		Erased:     []string{"call_reference", "denial_reason", "spoke_to"},
		Kept:       map[string][]string{closedSet: {"answer", "given_by"}, billingRecord: {"payer_claim_number"}},
		Stays:      followsRow,
		ExportFile: "claim_payer_answer.csv",
	},
	{
		Name:       "claim_payments",
		Erased:     []string{"adjustments"},
		Kept:       map[string][]string{billingRecord: {"payer_claim_number", "payer_name", "remark_codes", "status_code", "trace_number"}},
		Stays:      followsRow,
		ExportFile: "claim_payment.csv",
	},
	{
		Name:       "claim_review_steps",
		Kept:       map[string][]string{closedSet: {"sent_by", "step"}},
		Stays:      followsRow,
		ExportFile: "claim_review_step.csv",
	},
	{
		Name:       "claim_status_checks",
		Erased:     []string{"category", "status"},
		Kept:       map[string][]string{billingRecord: {"category_code", "check_number", "status_code"}},
		Stays:      followsRow,
		ExportFile: "claim_status_check.csv",
	},
	{
		Name:       "claim_submissions",
		Erased:     []string{"problems"},
		Kept:       map[string][]string{billingRecord: {"clearinghouse_claim_id", "clearinghouse_submission_id", "delay_reason", "outcome", "review_cause"}, retryState: {"last_error"}},
		Stays:      followsRow,
		ExportFile: "claim_submission.csv",
		Omitted:    map[string][]string{retryState: {"attempt_count", "next_attempt_at", "last_error", "dead_lettered_at"}},
	},
	{
		Name:       "claim_versions",
		Kept:       map[string][]string{billingRecord: {"frequency_code", "patient_control_number", "payer_claim_number", "recommendation_basis", "recommendation_source", "status"}},
		Stays:      followsRow,
		ExportFile: "claim_version.csv",
	},
	{
		Name:  "claim_visits",
		Kept:  map[string][]string{closedSet: {"withdrawal"}},
		Stays: followsRow, ExportFile: "claim_visit.csv",
	},
	sentRecord(noticeTable("contract_notice_outbox")),
	outboxTable("coverage_gap_outbox", nil),
	outboxTable("engagement_offer_outbox", map[string][]string{credential: {"access_code"}}),
	sentRecord(noticeTable("invoice_notice_outbox")),
	{
		Name:          "payments",
		AfterDeletion: ourAccounts,
		Erased:        []string{"note", "reason"},
		Kept:          map[string][]string{billingRecord: {"stripe_payment_reference"}},
		Stays:         followsRow,
		ExportFile:    "payment.csv",
	},
	{
		Name:       "superbill_lines",
		Kept:       map[string][]string{billingRecord: {"diagnosis_code", "modifier", "place_of_service", "procedure_code"}, staffOwn: {"staff_certification", "staff_name", "staff_npi"}},
		Stays:      followsRow,
		ExportFile: "superbill_line.csv",
	},
	{
		Name:       "superbill_payments",
		Stays:      followsRow,
		ExportFile: "superbill_payment.csv",
	},
	noticeTable("superbill_notice_outbox"),
	{
		Name:        "visit_billing_claims",
		Kept:        map[string][]string{closedSet: {"kind"}},
		Stays:       followsRow,
		NotExported: "a mirror of claim_visit.csv and superbill_line.csv, kept for its unique index",
	},
	noticeTable("visit_request_notice_outbox"),
	noticeTable("doula_pick_notice_outbox"),
	{
		Name:       "claim_payment_lines",
		Erased:     []string{"adjustments"},
		Kept:       map[string][]string{billingRecord: {"control_number", "remark_codes"}},
		Stays:      followsRow,
		ExportFile: "claim_payment_line.csv",
	},
	sentRecord(outboxTable("payment_received_outbox", nil)),

	{
		Name: "claim_files", NoForeignKey: true,
		Erased:     []string{"contents", "raw"},
		Kept:       map[string][]string{billingRecord: {"kind", "transaction_id"}},
		Stays:      "names a Claim by its control number, which follows the Engagement",
		ExportFile: "claim_file.csv",
	},
	{
		Name: "email_suppressions", NoForeignKey: true,
		AfterDeletion: notOfOne,
		Kept:          map[string][]string{"DoulaCloud's do-not-send list, keyed on the address": {"address", "cause", "mailgun_event_id"}},
		Stays:         "keyed on the address, not on a record",
		ExportFile:    "email_suppression.csv",
		Omitted:       map[string][]string{reference: {"mailgun_event_id"}},
	},
	{
		Name: "push_subscriptions", NoForeignKey: true,
		AfterDeletion: notOfOne,
		Kept:          map[string][]string{"a browser's own subscription, left by Erasure (00067)": {"endpoint", "p256dh_key", "auth_key"}},
		Stays:         "owner_id names the record it was registered under, and the browser registers again",
		NotExported:   credential,
	},
	{Name: "portal_accounts", NoForeignKey: true, Deleted: true, Stays: loginOwn, NotExported: credential},
	{Name: "sessions", NoForeignKey: true, Deleted: true, Stays: loginOwn, NotExported: credential},
	{Name: "portal_magic_link_outbox", NoForeignKey: true, Deleted: true, Stays: loginOwn, NotExported: credential},
	{Name: "portal_magic_link_returns", NoForeignKey: true, Deleted: true, Stays: loginOwn, NotExported: credential},
	{Name: "portal_sign_in_address_changes", NoForeignKey: true, Deleted: true, Stays: loginOwn, NotExported: credential},
	{Name: "portal_address_change_outbox", NoForeignKey: true, Deleted: true, Stays: loginOwn, NotExported: credential},
	{
		Name: "auth_tokens", NoForeignKey: true,
		AfterDeletion: notOfOne,
		Kept:          map[string][]string{"a hashed one-time token that expires": {"token_hash", "identity_uid"}},
		Stays:         loginOwn, NotExported: credential,
	},
	{
		Name: "session_notice_outbox", NoForeignKey: true,
		AfterDeletion: notOfOne,
		Kept:          map[string][]string{retryState: {"last_error"}, loginOwn: {"identity_uid"}},
		Stays:         loginOwn, NotExported: notARecord,
	},
	{
		Name: "rate_limit_buckets", NoForeignKey: true,
		AfterDeletion: notOfOne,
		Kept:          map[string][]string{"short-lived abuse counting": {"key"}},
		Stays:         loginOwn, NotExported: notARecord,
	},
	{
		Name: "rate_limit_refusals", NoForeignKey: true,
		AfterDeletion: notOfOne,
		Kept:          map[string][]string{"the record of a refused request": {"endpoint", "dimension", "key_value"}},
		Stays:         loginOwn, NotExported: notARecord,
	},
}
