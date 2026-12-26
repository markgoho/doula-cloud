package client_test

import (
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/testdb"
)

// The values the seed shares between rows. A column whose seed holds its own
// "zz:table.column" marker is also checked against the export archive.
const (
	seedClient    = "c1000000-0000-4000-8000-000000000001"
	seedLogin     = "seed-login"
	seedEmail     = "zz:clients.email@example.com"
	seedPCN       = "SEEDPCN1"
	seedTime      = "'2026-01-02T03:04:05Z'"
	seedDeadCause = "(enum_first(NULL::outbox_dead_letter_reason))"
)

// seedStatements puts one row in every table of client.DataTables() for one
// Client, with every column the declaration names filled in.
var seedStatements = []string{
	`INSERT INTO clients (id, practice_id, given_name, family_name, preferred_name, email, phone, address_line1, address_line2,
	     address_locality, address_region, address_postal_code, date_of_birth, field_values)
	 VALUES ({client}, {practice}, 'zz:clients.given_name', 'zz:clients.family_name', 'zz:clients.preferred_name', '{email}', 'zz:clients.phone',
	     'zz:clients.address_line1', 'zz:clients.address_line2', 'zz:clients.address_locality', 'zz:clients.address_region',
	     'zz:clients.address_postal_code', '1990-04-05', '{"m":"zz:clients.field_values"}')`,
	`INSERT INTO client_data_keys (client_id, practice_id, key) VALUES ({client}, {practice}, decode(repeat('ab', 32), 'hex'))`,
	`INSERT INTO client_erasure_holds (client_id, practice_id, held_at, given_name, family_name, preferred_name, date_of_birth,
	     address_line1, address_line2, address_locality, address_region, address_postal_code, client_notice, told_at, told_by)
	 VALUES ({client}, {practice}, {time}, 'zz:client_erasure_holds.given_name', 'zz:client_erasure_holds.family_name',
	     'zz:client_erasure_holds.preferred_name', '1990-04-05', 'zz:client_erasure_holds.address_line1',
	     'zz:client_erasure_holds.address_line2', 'zz:client_erasure_holds.address_locality',
	     'zz:client_erasure_holds.address_region', 'zz:client_erasure_holds.address_postal_code',
	     'zz:client_erasure_holds.client_notice', {time}, {staff})`,
	`INSERT INTO client_notes (practice_id, client_id, sealed_under_client_id, author_staff_id, body, created_at)
	 VALUES ({practice}, {client}, {client}, {staff}, '{"m":"zz:client_notes.body"}', {time})`,
	`INSERT INTO sealed_reads (practice_id, client_id, staff_id, read_at, source, fields)
	 VALUES ({practice}, {client}, {staff}, {time}, 'payer', ARRAY['member_id'])`,
	`INSERT INTO telehealth_consents (practice_id, client_id, agreed_on, noted_on, given, recorded_by, recorded_at)
	 VALUES ({practice}, {client}, '2026-01-02', '2026-01-02', 'spoken', {staff}, {time})`,
	`INSERT INTO written_recommendations (id, practice_id, client_id, practitioner_name, license_number, signed_on, recorded_by, recorded_at)
	 VALUES ({id21}, {practice}, {client}, 'zz:written_recommendations.practitioner_name', 'zz:written_recommendations.license_number', '2026-01-02', {staff}, {time})`,
	`INSERT INTO portal_accounts (identifier, sign_in_address) VALUES ('{login}', 'zz:portal_accounts.sign_in_address')`,
	`INSERT INTO client_portal_users (id, client_id, state, identity_uid, accepted_given_name_digest, accepted_family_name_digest, accepted_email_digest) VALUES ({id1}, {client}, 'accepted', '{login}', portal_identity_digest('given'), portal_identity_digest('family'), portal_identity_digest('email'))`,
	`INSERT INTO engagements (id, client_id, practice_id, kind, status, due_date, ending_note)
	 VALUES ({engagement}, {client}, {practice}, 'birth', 'active', '2026-09-09', 'zz:engagements.ending_note')`,
	`INSERT INTO portal_accounts (identifier, sign_in_address) VALUES ('seed-support-login', 'support@example.com')`,
	`INSERT INTO support_people (practice_id, engagement_id, state, name, email, sees_messages, identity_uid, invited_at, accepted_at)
	 VALUES ({practice}, {engagement}, 'accepted', 'zz:support_people.name', 'zz:support_people.email', true, 'seed-support-login', {time}, {time})`,
	`INSERT INTO consultation_requests (id, practice_id, state, message, decided_at, decided_by_staff_id, client_id, received_at)
	 VALUES ({id2}, {practice}, 'added', 'zz:consultation_requests.message', {time}, {staff}, {client}, {time})`,
	`INSERT INTO client_drafts (practice_id, staff_id, id, given_name, family_name, preferred_name, email, phone, consultation_request_id, started_at, changed_at)
	 VALUES ({practice}, {staff}, {id1}, 'zz:client_drafts.given_name', 'zz:client_drafts.family_name', 'zz:client_drafts.preferred_name', '', '', {id2}, {time}, {time})`,
	`INSERT INTO engagement_requests (id, practice_id, client_id, kind, requested_by, state, note, reason, decided_by, decided_at)
	 VALUES ({id3}, {practice}, {client}, 'postpartum', {staff}, 'refused', 'zz:engagement_requests.note', 'zz:engagement_requests.reason', {staff}, {time})`,
	`INSERT INTO feedback (id, kind, text, page_url, route_id, app_build, screen_width, browser, sent_at, practice_id, client_id, portal_account)
	 VALUES (gen_random_uuid(), 'not_working', 'zz:feedback.text', 'zz:feedback.page_url', 'zz:feedback.route_id', 'zz:feedback.app_build', 320,
	     'zz:feedback.browser', {time}, {practice}, {client}, '{login}')`,
	`INSERT INTO idempotency_keys (key, practice_id, client_id, status_code, response_body)
	 VALUES ('zz:idempotency_keys.key', {practice}, {client}, 200, 'zz:idempotency_keys.response_body')`,
	`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_client_id)
	 VALUES ({practice}, 'client', {client}, 'zz:activity.action', '{"m":"zz:activity.diff"}', 'client', {client})`,
	`INSERT INTO consultation_request_outbox (request_id, staff_id, next_attempt_at, created_at, last_error, sent_to_address)
	 VALUES ({id2}, {staff}, {time}, {time}, 'zz:consultation_request_outbox.last_error', 'zz:consultation_request_outbox.sent_to_address')`,
	`INSERT INTO engagement_request_outbox (request_id, staff_id, last_error) VALUES ({id3}, {staff}, 'zz:engagement_request_outbox.last_error')`,
	`INSERT INTO portal_invite_outbox (client_portal_user_id, status, sent_at, last_error)
	 VALUES ({id1}, 'sent', {time}, 'zz:portal_invite_outbox.last_error')`,

	`INSERT INTO contracts (id, engagement_id, prose, amount_cents, status, sent_at, signed_at, merge_field_values, signed_pdf_object_path, signer_full_name, signer_ip)
	 VALUES ({id4}, {engagement}, 'zz:contracts.prose', 100, 'signed', {time}, {time}, '{"m":"zz:contracts.merge_field_values"}',
	     'zz:contracts.signed_pdf_object_path', 'zz:contracts.signer_full_name', 'zz:contracts.signer_ip')`,
	`INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, state, description, amount_cents, contract_amount_before_cents,
	     contract_amount_after_cents, added_by, added_at, signer_full_name, signer_attestation, signed_at, signer_ip, signed_pdf_object_path)
	 VALUES ({practice}, {engagement}, {id4}, 'agreed', 'zz:contract_added_hours.description', 100, 100, 200, {staff}, {time}, 'zz:contract_added_hours.signer_full_name', true, {time},
	     'zz:contract_added_hours.signer_ip', 'zz:contract_added_hours.signed_pdf_object_path')`,
	`INSERT INTO contract_void_requests (contract_id, engagement_id, practice_id, requested_by, reason, status, decided_by, decided_at, decline_reason)
	 VALUES ({id4}, {engagement}, {practice}, {staff}, 'zz:contract_void_requests.reason', 'declined', {staff}, {time}, 'zz:contract_void_requests.decline_reason')`,
	`INSERT INTO cant_do_requests (practice_id, engagement_id, staff_id, reason, created_at)
	 VALUES ({practice}, {engagement}, {staff}, 'zz:cant_do_requests.reason', {time})`,
	`INSERT INTO contract_notice_outbox (practice_id, contract_id, kind, next_attempt_at, created_at, last_error, sent_to_address)
	 VALUES ({practice}, {id4}, 'sent', {time}, {time}, 'zz:contract_notice_outbox.last_error', 'zz:contract_notice_outbox.sent_to_address')`,
	`INSERT INTO invoices (id, practice_id, contract_id, amount_cents, hours_cents, currency, reference, due_at, billing_mode, status, paid_at, stripe_payment_intent_id)
	 VALUES ({id5}, {practice}, {id4}, 100, 100, 'zz:invoices.currency', 'zz:invoices.reference', {time}, 'stripe', 'paid', {time}, 'zz:invoices.stripe_payment_intent_id')`,
	`INSERT INTO payments (id, invoice_id, amount_cents, paid_at, kind, method, note, stripe_payment_reference)
	 VALUES ({id6}, {id5}, 100, {time}, 'manual', (enum_first(NULL::payment_method)), 'zz:payments.note', 'zz:payments.stripe_payment_reference')`,
	`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, reason)
	 VALUES ({id5}, -1, {time}, 'reversal', {id6}, 'zz:payments.reason')`,
	`INSERT INTO invoice_notice_outbox (practice_id, invoice_id, kind, next_attempt_at, created_at, last_error, sent_to_address)
	 VALUES ({practice}, {id5}, 'raised', {time}, {time}, 'zz:invoice_notice_outbox.last_error', 'zz:invoice_notice_outbox.sent_to_address')`,
	`INSERT INTO invoice_reminders (invoice_id, timing, practice_id, is_on, set_by_staff_id, set_at) VALUES ({id5}, 'before', {practice}, true, {staff}, {time})`,
	`INSERT INTO payment_received_outbox (payment_id, practice_id, last_error) VALUES ({id6}, {practice}, 'zz:payment_received_outbox.last_error')`,

	`INSERT INTO credit_ledger (practice_id, origin, quantity, drawn_lot_id, consumed_engagement_id, consumed_at, unit_price_cents, tax_cents,
	     refund_request_key, stripe_payment_intent_id, stripe_refund_id)
	 VALUES ({practice}, 'consumption', -1, gen_random_uuid(), {engagement}, {time}, 0, 0, NULL, NULL, NULL)`,
	`INSERT INTO credit_disputes (stripe_dispute_id, stripe_payment_intent_id, practice_id, lot_id, amount_cents, state, opened_at)
	 VALUES ('dp_seed', 'pi_seed', {practice}, gen_random_uuid(), 100, 'open', {time})`,
	`INSERT INTO dispute_alert_outbox (dispute_id, last_error) VALUES (gen_random_uuid(), 'zz:dispute_alert_outbox.last_error')`,
	`INSERT INTO engagement_attachments (id, engagement_id, staff_id, origin, attached_by, fee_amount_cents, fee_terms)
	 VALUES ({id7}, {engagement}, {staff}, 'granted', {staff}, 100, 'zz:engagement_attachments.fee_terms')`,
	`INSERT INTO attachment_fee_payments (id, practice_id, attachment_id, kind, amount_cents, method, paid_on, note, recorded_by, recorded_at)
	 VALUES ({id8}, {practice}, {id7}, 'recorded', 100, (enum_first(NULL::payment_method)), '2026-01-02', 'zz:attachment_fee_payments.note', {staff}, {time})`,
	`INSERT INTO attachment_fee_payments (practice_id, attachment_id, kind, amount_cents, target_id, reason, recorded_by, recorded_at)
	 VALUES ({practice}, {id7}, 'reversal', -100, {id8}, 'zz:attachment_fee_payments.reason', {staff}, {time})`,
	`INSERT INTO on_call_stretches (practice_id, attachment_id, first_day) VALUES ({practice}, {id7}, '2026-01-02')`,
	`INSERT INTO engagement_coverage_gaps (id, engagement_id, staff_id, starts_at, ends_at, created_by, reason)
	 VALUES ({id9}, {engagement}, {staff}, '2026-01-01Z', '2026-01-02Z', {staff}, 'zz:engagement_coverage_gaps.reason')`,
	`INSERT INTO coverage_gap_outbox (practice_id, gap_id, requested_by_staff_id, last_error) VALUES ({practice}, {id9}, {staff}, 'zz:coverage_gap_outbox.last_error')`,
	`INSERT INTO engagement_offers (id, engagement_id, staff_id, employment_type, offered_by, expires_at, amount_cents, terms,
	     client_first_initial, client_area, due_date, access_code_digest,
	     state, decided_at, decided_by, decided_by_kind, decline_reason)
	 VALUES ({id10}, {engagement}, {staff}, 'contractor', {staff}, '2027-01-01Z', 100, 'zz:engagement_offers.terms',
	     'zz:engagement_offers.client_first_initial', 'zz:engagement_offers.client_area', '2026-09-09', 'zz:engagement_offers.access_code_digest',
	     'declined', '2026-12-01Z', {staff}, 'staff', 'zz:engagement_offers.decline_reason')`,
	`INSERT INTO family_picks (id, engagement_id, family_decides_by, runs_out_at, opened_at, opened_by)
	 VALUES ({id22}, {engagement}, '2026-01-02', '2026-01-03Z', '2026-01-01Z', {staff})`,
	`INSERT INTO doula_pick_notice_outbox (practice_id, family_pick_id, triggered_by_staff_id, next_attempt_at, created_at, last_error, sent_to_address)
	 VALUES ({practice}, {id22}, {staff}, {time}, {time}, 'zz:doula_pick_notice_outbox.last_error', 'zz:doula_pick_notice_outbox.sent_to_address')`,
	`INSERT INTO engagement_offer_outbox (offer_id, last_error, access_code)
	 VALUES ({id10}, 'zz:engagement_offer_outbox.last_error', 'zz:engagement_offer_outbox.access_code')`,
	`INSERT INTO messages (id, engagement_id, sender_type, sender_id, body, attachment_object_path, attachment_content_type, attachment_filename, attachment_byte_size)
	 VALUES ({id11}, {engagement}, 'client', {client}, 'zz:messages.body', 'zz:messages.attachment_object_path', 'zz:messages.attachment_content_type',
	     'zz:messages.attachment_filename', 1)`,
	`INSERT INTO notification_preferences (identity_uid, engagement_id) VALUES ('zz:notification_preferences.identity_uid', {engagement})`,
	`INSERT INTO engagement_handoff_notes (practice_id, engagement_id, author_staff_id, body, created_at)
	 VALUES ({practice}, {engagement}, {staff}, 'zz:engagement_handoff_notes.body', {time})`,
	`INSERT INTO plan_instances (engagement_id, plan_type, fields, answers, changed_at)
	 VALUES ({engagement}, 'birth_plan', '{"m":"zz:plan_instances.fields"}', '{"m":"zz:plan_instances.answers"}', {time})`,
	`INSERT INTO visits (id, engagement_id, staff_id, notes, recorded_type, place, duration_minutes) VALUES ({id12}, {engagement}, {staff}, 'zz:visits.notes', 'birth', 'hospital', 60)`,
	`INSERT INTO invoice_visit_hours (invoice_id, visit_id, practice_id, kind, minutes) VALUES ({id5}, {id12}, {practice}, 'any', 60)`,
	`INSERT INTO visit_list_items (practice_id, engagement_id, body, added_at) VALUES ({practice}, {engagement}, 'zz:visit_list_items.body', {time})`,
	`INSERT INTO visit_requests (id, practice_id, engagement_id, days, times_of_day, note, requested_at)
	 VALUES ({id13}, {practice}, {engagement}, ARRAY['2026-02-02'::date], ARRAY['morning'], 'zz:visit_requests.note', {time})`,
	`INSERT INTO visit_request_notice_outbox (practice_id, request_id, next_attempt_at, created_at, last_error, sent_to_address)
	 VALUES ({practice}, {id13}, {time}, {time}, 'zz:visit_request_notice_outbox.last_error', 'zz:visit_request_notice_outbox.sent_to_address')`,

	`INSERT INTO superbills (id, practice_id, engagement_id, reference, client_given_name, client_family_name, client_date_of_birth,
	     client_address_line1, client_address_line2, client_address_locality, client_address_region, client_address_postal_code,
	     provider_billing_name, provider_address_line1, provider_address_line2, provider_address_locality, provider_address_region,
	     provider_address_postal_code, provider_phone, provider_ein, provider_npi, void_reason)
	 VALUES ({id14}, {practice}, {engagement}, 'zz:superbills.reference', 'zz:superbills.client_given_name', 'zz:superbills.client_family_name', '1990-04-05',
	     'zz:superbills.client_address_line1', 'zz:superbills.client_address_line2', 'zz:superbills.client_address_locality',
	     'zz:superbills.client_address_region', 'zz:superbills.client_address_postal_code', 'zz:superbills.provider_billing_name',
	     'zz:superbills.provider_address_line1', 'zz:superbills.provider_address_line2', 'zz:superbills.provider_address_locality',
	     'zz:superbills.provider_address_region', 'zz:superbills.provider_address_postal_code', 'zz:superbills.provider_phone',
	     'zz:superbills.provider_ein', 'zz:superbills.provider_npi', 'zz:superbills.void_reason')`,
	`INSERT INTO superbill_lines (practice_id, superbill_id, position, service_date, service_type, procedure_code, modifier, units, place_of_service,
	     diagnosis_code, charge_cents, staff_name, staff_npi, staff_certification)
	 VALUES ({practice}, {id14}, 1, '2026-01-02', 'prenatal', 'zz:superbill_lines.procedure_code', 'zz:superbill_lines.modifier', 1,
	     'zz:superbill_lines.place_of_service', 'zz:superbill_lines.diagnosis_code', 100, 'zz:superbill_lines.staff_name',
	     'zz:superbill_lines.staff_npi', 'zz:superbill_lines.staff_certification')`,
	`INSERT INTO superbill_payments (practice_id, superbill_id, position, payment_id, kind, paid_on, method, amount_cents)
	 VALUES ({practice}, {id14}, 1, {id6}, 'payment', '2026-01-02', 'check', 100)`,
	`INSERT INTO superbill_notice_outbox (practice_id, superbill_id, kind, next_attempt_at, created_at, last_error, sent_to_address)
	 VALUES ({practice}, {id14}, 'issued', {time}, {time}, 'zz:superbill_notice_outbox.last_error', 'zz:superbill_notice_outbox.sent_to_address')`,
	`INSERT INTO visit_billing_claims (practice_id, visit_id, kind, record_id, line_id) VALUES ({practice}, {id12}, 'claim', {id15}, {id17})`,

	`INSERT INTO payer_periods (id, practice_id, engagement_id, kind, effective_from, jurisdiction, plan, member_id, sex, created_by)
	 VALUES ({id18}, {practice}, {engagement}, 'medicaid_ffs', '2026-01-01', 'zz:payer_periods.jurisdiction', 'zz:payer_periods.plan',
	     'zz:payer_periods.member_id', 'F', {staff})`,
	`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome,
	     plan, plan_name, raw, reason, reported_first_name, reported_last_name, reported_date_of_birth, requested_by)
	 VALUES ({practice}, {engagement}, {id18}, {time}, '2026-01-02', 'zz:eligibility_checks.clearinghouse_payer_id', 'covered',
	     'zz:eligibility_checks.plan', 'zz:eligibility_checks.plan_name', 'zz:eligibility_checks.raw', 'zz:eligibility_checks.reason',
	     'zz:eligibility_checks.reported_first_name', 'zz:eligibility_checks.reported_last_name', '1990-04-05', {staff})`,
	`INSERT INTO claims (id, practice_id, engagement_id, created_by) VALUES ({id15}, {practice}, {engagement}, {staff})`,
	`INSERT INTO claim_versions (id, practice_id, claim_id, version, frequency_code, status, frozen_at, frozen_by, patient_control_number,
	     payer_claim_number, corrects_version_id, recommendation_basis, recommendation_source, written_recommendation_id, created_by)
	 VALUES ({id16}, {practice}, {id15}, 2, '7', 'frozen', {time}, {staff}, '{pcn}', 'zz:claim_versions.payer_claim_number', gen_random_uuid(),
	     'order_and_written', 'zz:claim_versions.recommendation_source', {id21}, {staff})`,
	`INSERT INTO claim_lines (id, practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	     procedure_code, modifiers, units, place_of_service, diagnosis_code, rendering_staff_id, rendering_npi, rendering_name, region, region_place, limits,
	     rate_cents, expected_cents, charge_cents, in_person_exception, exception_stated_by, exception_stated_at)
	 VALUES ({id17}, {practice}, {id16}, 1, {id12}, '2026-01-02', 'zz:claim_lines.payer_id', 'zz:claim_lines.program_id', {id18},
	     'zz:claim_lines.service_id', 'zz:claim_lines.procedure_code', '["zz:claim_lines.modifiers"]', 1, 'zz:claim_lines.place_of_service',
	     'zz:claim_lines.diagnosis_code', {staff}, 'zz:claim_lines.rendering_npi', 'zz:claim_lines.rendering_name', 'zz:claim_lines.region', 'zz:claim_lines.region_place',
	     '{"m":"zz:claim_lines.limits"}', 100, 100, 100, 'zz:claim_lines.in_person_exception', {staff}, {time})`,
	`INSERT INTO claim_visits (practice_id, claim_id, visit_id, live, withdrawal) VALUES ({practice}, {id15}, {id12}, false, 'refused')`,
	`INSERT INTO claim_submissions (practice_id, claim_id, version_id, created_at, requested_by, status, dead_letter_reason, last_error,
	     clearinghouse_claim_id, clearinghouse_submission_id, outcome, answered_at, problems, delay_reason, delay_ended_on, review_cause)
	 VALUES ({practice}, {id15}, {id16}, {time}, {staff}, 'dead_lettered', {dead}, 'zz:claim_submissions.last_error',
	     'zz:claim_submissions.clearinghouse_claim_id', 'zz:claim_submissions.clearinghouse_submission_id', 'not_sent', {time},
	     '["zz:claim_submissions.problems"]', 'zz:claim_submissions.delay_reason', '2027-05-20', 'zz:claim_submissions.review_cause')`,
	`INSERT INTO claim_files (id, practice_id, kind, transaction_id, received_at, contents, raw)
	 VALUES ({id19}, {practice}, 'remittance', 'zz:claim_files.transaction_id', {time},
	     '{"patientControlNumber":"{pcn}","messages":[{"message":"zz:claim_files.contents"}]}', 'zz:claim_files.raw')`,
	`INSERT INTO claim_acknowledgments (practice_id, claim_id, version_id, file_id, accepted, received_at, payer_claim_number, messages)
	 VALUES ({practice}, {id15}, {id16}, {id19}, false, {time}, 'zz:claim_acknowledgments.payer_claim_number', '[{"message":"zz:claim_acknowledgments.messages"}]')`,
	`INSERT INTO claim_payments (id, practice_id, claim_id, version_id, file_id, trace_number, paid_cents, received_at, payer_name,
	     payer_claim_number, status_code, adjustments, remark_codes)
	 VALUES ({id20}, {practice}, {id15}, {id16}, {id19}, 'zz:claim_payments.trace_number', 100, {time}, 'zz:claim_payments.payer_name',
	     'zz:claim_payments.payer_claim_number', 'zz:claim_payments.status_code', '[{"description":"zz:claim_payments.adjustments"}]', '["zz:claim_payments.remark_codes"]')`,
	`INSERT INTO claim_payment_lines (practice_id, payment_id, line_id, control_number, paid_cents, adjustments, remark_codes)
	 VALUES ({practice}, {id20}, {id17}, 'zz:claim_payment_lines.control_number', 100, '[{"description":"zz:claim_payment_lines.adjustments"}]',
	     '["zz:claim_payment_lines.remark_codes"]')`,
	`INSERT INTO claim_paper_filings (practice_id, claim_id, version_id, delay_reason, delay_ended_on, mailed_on, recorded_by, recorded_at, review_cause)
	 VALUES ({practice}, {id15}, gen_random_uuid(), 'zz:claim_paper_filings.delay_reason', '2027-05-20', '2027-06-01', {staff}, {time}, 'zz:claim_paper_filings.review_cause')`,
	`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, answer, spoke_to, call_reference, answered_on, recorded_by, recorded_at)
	 VALUES ({practice}, {id15}, {id16}, 'denied', 'zz:claim_payer_answers.spoke_to', 'zz:claim_payer_answers.call_reference', '2027-01-01', {staff}, {time})`,
	`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, given_by, answer, denial_reason, answered_on, recorded_by, recorded_at)
	 VALUES ({practice}, {id15}, {id16}, 'paper', 'denied', 'zz:claim_payer_answers.denial_reason', '2027-01-01', {staff}, {time})`,
	`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, given_by, answer, paid_cents, payer_claim_number, answered_on, recorded_by, recorded_at)
	 VALUES ({practice}, {id15}, {id16}, 'paper', 'paid', 100, 'zz:claim_payer_answers.payer_claim_number', '2027-01-01', {staff}, {time})`,
	`INSERT INTO claim_review_steps (practice_id, claim_id, version_id, step, happened_on, sent_by, recorded_by, recorded_at)
	 VALUES ({practice}, {id15}, {id16}, 'asked', '2029-03-20', 'fax', {staff}, {time})`,
	`INSERT INTO claim_status_checks (practice_id, claim_id, version_id, file_id, checked_by, checked_at, found, category, category_code,
	     check_number, status, status_code)
	 VALUES ({practice}, {id15}, {id16}, {id19}, {staff}, {time}, true, 'zz:claim_status_checks.category', 'zz:claim_status_checks.category_code',
	     'zz:claim_status_checks.check_number', 'zz:claim_status_checks.status', 'zz:claim_status_checks.status_code')`,

	`INSERT INTO email_suppressions (address, cause, mailgun_event_id) VALUES ('{email}', 'bounce', 'zz:email_suppressions.mailgun_event_id')`,
	`INSERT INTO push_subscriptions (owner_type, owner_id, endpoint, p256dh_key, auth_key)
	 VALUES ('client', {client}, 'zz:push_subscriptions.endpoint', 'zz:push_subscriptions.p256dh_key', 'zz:push_subscriptions.auth_key')`,
	`INSERT INTO sessions (token_hash, identity_uid, expires_at) VALUES ('zz:sessions.token_hash', '{login}', '2027-01-01Z')`,
	`INSERT INTO auth_tokens (token_hash, purpose, identity_uid, expires_at)
	 VALUES ('zz:auth_tokens.token_hash', 'client_magic_link', '{login}', '2027-01-01Z')`,
	`INSERT INTO portal_magic_link_returns (token_hash, identifier, return_to)
	 VALUES ('zz:auth_tokens.token_hash', '{login}', '/portal/engagements/zz:portal_magic_link_returns.return_to')`,
	`INSERT INTO portal_sign_in_address_changes (token_hash, identifier, new_address)
	 VALUES ('zz:auth_tokens.token_hash', '{login}', 'zz:portal_sign_in_address_changes.new_address')`,
	`INSERT INTO portal_magic_link_outbox (identity_uid, token, last_error)
	 VALUES ('{login}', 'zz:portal_magic_link_outbox.token', 'zz:portal_magic_link_outbox.last_error')`,
	`INSERT INTO portal_address_change_outbox (identity_uid, to_address, token, last_error)
	 VALUES ('{login}', 'zz:portal_address_change_outbox.to_address', 'zz:portal_address_change_outbox.token', 'zz:portal_address_change_outbox.last_error')`,
	`INSERT INTO session_notice_outbox (identity_uid, kind, last_error) VALUES ('{login}', 'new_signin', 'zz:session_notice_outbox.last_error')`,
	`INSERT INTO rate_limit_buckets (key, window_start, count) VALUES ('zz:rate_limit_buckets.key', {time}, 1)`,
	`INSERT INTO rate_limit_refusals (endpoint, dimension, key_value)
	 VALUES ('zz:rate_limit_refusals.endpoint', 'zz:rate_limit_refusals.dimension', 'zz:rate_limit_refusals.key_value')`,
}

var practiceSeedStatements = []string{
	`INSERT INTO practice_websites (practice_id, mode, own_url) VALUES ({practice}, 'own', 'https://example.com')`,
	`INSERT INTO practice_rates (practice_id, kind, amount_cents) VALUES ({practice}, 'birth', 100)`,
	`INSERT INTO practice_postpartum_hours (practice_id, included_minutes) VALUES ({practice}, 720)`,
	`INSERT INTO practice_invitations (practice_id, address, roles, employment_type, token_digest, invited_by, expires_at)
	 VALUES ({practice}, 'invited@example.com', ARRAY['doula']::practice_role[], 'employee', 'digest', {staff}, '2027-01-01Z')`,
	`INSERT INTO plan_templates (practice_id, plan_type, fields) VALUES ({practice}, 'birth_plan', '[]')`,
	`INSERT INTO practice_claim_charges (practice_id, procedure_code, unit, amount_cents) VALUES ({practice}, '59400', 'visit', 100)`,
	`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at)
	 VALUES ({practice}, 'payer', 'claims', 'live', {time}, {time})`,
	`INSERT INTO npi_registry_checks (practice_id, npi, billing_name, expected_kind, status, registry_name, registry_kind, name_differs, kind_differs, checked_by, checked_at)
	 VALUES ({practice}, '1234567893', 'Rooted Birth', '', 'active', 'ROOTED BIRTH', 'NPI-2', false, false, {staff}, {time})`,
	`INSERT INTO staff_npi_checks (staff_id, npi, staff_name, status, registry_name, registry_kind, name_differs, kind_differs, checked_at)
	 VALUES ({staff}, '1234567893', 'Maya Chen', 'active', 'MAYA CHEN', 'NPI-1', false, false, {time})`,
	`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status)
	 SELECT {practice}, id, 'payer', 'applied' FROM practice_memberships WHERE practice_id = {practice} AND staff_id = {staff}`,
	`INSERT INTO certification_statements (practice_id, membership_id, signed_on)
	 SELECT {practice}, id, '2026-01-02' FROM practice_memberships WHERE practice_id = {practice} AND staff_id = {staff}`,
	`INSERT INTO client_field_templates (practice_id) VALUES ({practice})`,
	`INSERT INTO contract_templates (practice_id, prose) VALUES ({practice}, 'Terms')`,
	`INSERT INTO staff_work_state_events (staff_id, work_state, actor_staff_id) VALUES ({staff}, 'NY', {staff})`,
	`INSERT INTO practice_website_events (practice_id, mode, own_url, actor_staff_id) VALUES ({practice}, 'own', 'https://example.com', {staff})`,
	`INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, instructions, first_seen_at)
	 VALUES ({practice}, 'e1', 't1', 'provider', 'Sign the form', {time})`,
}

// seedDataTables runs seedStatements past triggers and foreign keys, which
// guard how the product writes a row and not what these tests read.
func seedDataTables(t *testing.T, db *testdb.DB, practiceID, staffID string, more ...string) {
	t.Helper()
	pairs := []string{
		"{client}", "'" + seedClient + "'", "{practice}", "'" + practiceID + "'", "{staff}", "'" + staffID + "'",
		"{engagement}", "'e1000000-0000-4000-8000-000000000001'",
		"{login}", seedLogin, "{email}", seedEmail, "{pcn}", seedPCN, "{time}", seedTime, "{dead}", seedDeadCause,
	}
	for i := 22; i > 0; i-- {
		n := strings.Repeat("0", 12-len(itoa(i))) + itoa(i)
		pairs = append(pairs, "{id"+itoa(i)+"}", "'a1000000-0000-4000-8000-"+n+"'")
	}
	replace := strings.NewReplacer(pairs...)
	tx, err := db.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	for _, statement := range slices.Concat([]string{`SET LOCAL session_replication_role = replica`}, seedStatements, more) {
		if _, err := tx.ExecContext(t.Context(), replace.Replace(statement)); err != nil {
			t.Fatalf("seed: %v\n%s", err, statement)
		}
	}
	note, err := clientkey.Seal(t.Context(), tx, seedClient, []byte("zz:client_notes.body"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.ExecContext(t.Context(), `UPDATE client_notes SET body = $1`, []byte(note)); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
}
