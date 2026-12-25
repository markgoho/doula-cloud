package export

// Why the archive leaves a table or a column out. A table that holds a
// Client's data is answered in client.DataTables() instead, and only there.
const (
	sendQueue     = "a send queue, not a record the Practice owns (#288)"
	secret        = "a secret, a token or a sign-in record, never exported (#288)"
	platformOwn   = "DoulaCloud's own operating record, not the Practice's"
	bookkeeping   = "a value the app keeps to do its own work, not a record of anything a person did"
	stripeCopy    = "a copy of what Stripe holds about the connected account, kept to draw a screen"
	auditCarries  = "activity.csv carries this history"
	clearinghouse = "the clearinghouse's own identifier or link"
)

// notExported is keyed by table, or by table.column.
var notExported = map[string]string{
	"assistant_connections":             secret,
	"assistant_suggestions":             "wording an assistant proposed and nobody has saved, so not the Practice's record yet",
	"assistant_tokens":                  secret,
	"billing_date_reminders":            bookkeeping,
	"clearinghouse_consent_withdrawals": auditCarries,
	"clearinghouse_providers":           clearinghouse,
	"clearinghouse_webhook_events":      platformOwn,
	"connect_nudge_outbox":              sendQueue,
	"feedback_issue_outbox":             sendQueue,
	"flag_practices":                    platformOwn,
	"flag_segments":                     platformOwn,
	"flags":                             platformOwn,
	"goose_bootstrap_check":             platformOwn,
	"goose_db_version":                  platformOwn,
	"legal_notice_outbox":               sendQueue,
	"legal_version_publications":        platformOwn,
	"low_credit_outbox":                 sendQueue,
	"mailgun_webhook_events":            platformOwn,
	"operator_acts":                     platformOwn,
	"operator_connector_keys":           secret,
	"operator_cost_lines":               platformOwn,
	"operator_passkey_challenges":       secret,
	"operator_passkeys":                 secret,
	"operator_sessions":                 secret,
	"operators":                         platformOwn,
	"payout_outbox":                     sendQueue,
	"practice_deletion_outbox":          sendQueue,
	"qa_fix_outbox":                     sendQueue,
	"qa_question_marks":                 platformOwn,
	"qa_questions":                      platformOwn,
	"qa_spend_days":                     platformOwn,
	"refused_stored_objects":            bookkeeping,
	"segment_practices":                 platformOwn,
	"segments":                          platformOwn,
	"signup_allowlist":                  platformOwn,
	"signup_gate":                       platformOwn,
	"site_build_outbox":                 sendQueue,
	"staff_auth_events":                 secret,
	"staff_email_change_outbox":         sendQueue,
	"staff_invite_outbox":               sendQueue,
	"staff_mfa_recovery_codes":          secret,
	"staff_mfa_recovery_outbox":         sendQueue,
	"staff_mfa_recovery_vouches":        secret,
	"staff_notice_outbox":               sendQueue,
	"staff_token_mail_outbox":           sendQueue,
	"stored_object_sweeps":              bookkeeping,
	"stripe_connect_status_history":     stripeCopy,
	"stripe_webhook_events":             platformOwn,
	"webhook_arrivals":                  platformOwn,
	"welcome_credits_outbox":            sendQueue,

	"payer_enrollment_tasks.task_id":     clearinghouse,
	"payer_enrollment_tasks.links":       clearinghouse,
	"payer_enrollment_tasks.document_id": clearinghouse,

	"practice_invitations.token_digest":             secret,
	"practice_memberships.requests_seen_through":    bookkeeping,
	"practices.assistants_off":                      auditCarries,
	"practices.stripe_connect_card_payments_status": stripeCopy,
	"practices.stripe_connect_payouts_status":       stripeCopy,
	"practices.stripe_connect_requirements_due":     stripeCopy,
	"practices.stripe_connect_status_event_id":      stripeCopy,
	"practices.stripe_connect_status_updated_at":    stripeCopy,
	"practices.next_invoice_sequence":               bookkeeping,
	"practices.next_superbill_sequence":             bookkeeping,
	"practices.deletion_moving_to":                  "an answer given to DoulaCloud when a deletion starts, after which nobody at the Practice can export",
	"practices.standing":                            "computed from the deletion dates practice.csv carries",
	"practices.for_testing":                         platformOwn,
	"practices.utm_source":                          platformOwn,
	"practices.utm_medium":                          platformOwn,
	"practices.utm_campaign":                        platformOwn,
	"practices.utm_content":                         platformOwn,
	"staff.identity_uid":                            secret,
	"staff.invite_token":                            secret,
	"staff.last_practice_id":                        bookkeeping,
	"staff.deleted_at":                              "a deleted account holds no membership, so no row of staff.csv would have it",
	"staff_name_events":                             "no screen shows an Owner a Staff member's name changes",
	"staff_email_events":                            "no screen shows an Owner a Staff member's address changes; staff.csv carries the address",
	"staff_npi_checks":                              "the person's own lookups of their NPI, at no Practice; staff.csv carries the NPI and activity.csv the answer it was kept on",
	"staff.name":                                    "staff.csv carries first_name and last_name",
	"staff.created_at":                              "when the person's own account was made; staff.csv carries when they joined",
	"staff.unsent_key":                              "a key that opens what a person hasn't sent yet, never the Practice's record",
}
