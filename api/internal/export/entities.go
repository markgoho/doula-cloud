package export

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/mailsuppress"
	"doula-cloud/api/internal/payments"
)

// actionPracticeDataExported names the one Activity row Handler writes.
// Its subject_kind is activity.SubjectPractice, shared with
// staffauth.PutMFARequiredHandler rather than a second local literal.
const actionPracticeDataExported = string(activity.ActionPracticeDataExported)

// Column-name literals repeated across more than one entity's header,
// named once for golangci-lint's goconst check rather than because any
// two entities share a meaning beyond the name.
const (
	colCreatedAt          = "created_at"
	colWrittenOnDeviceAt  = "written_on_device_at"
	colPracticeID         = "practice_id"
	colVersion            = "version"
	colBody               = "body"
	colProcedureCode      = "procedure_code"
	colPayerID            = "payer_id"
	colCreatedByStaff     = "created_by_staff_id"
	colUpdatedAt          = "updated_at"
	colEmploymentType     = "employment_type"
	colStatus             = "status"
	colFields             = "fields"
	colDueDate            = "due_date"
	colEngagementID       = "engagement_id"
	colRequestedByStaffID = "requested_by_staff_id"
	colAmountCents        = "amount_cents"
	colPaymentIntentID    = "stripe_payment_intent_id"
	colOpenedAt           = "opened_at"
	colStaffID            = "staff_id"
	colKind               = "kind"
	colNote               = "note"
	colRequestedAt        = "requested_at"
	colVisitID            = "visit_id"
	colInvoiceID          = "invoice_id"
	colReason             = "reason"
	colEmail              = "email"
	colPhone              = "phone"
	colClientID           = "client_id"
	colDecidedAt          = "decided_at"
	colDecidedBy          = "decided_by_staff_id"
	colState              = "state"
	colSignedPDFFile      = "signed_pdf_file"
	colReceivedAt         = "received_at"
	colPaidOn             = "paid_on"
	colMethod             = "method"
	colPosition           = "position"
	colClaimID            = "claim_id"
	colPayerPeriodID      = "payer_period_id"
	colVersionID          = "version_id"
	colRecordedAt         = "recorded_at"
	colRecordedByStaff    = "recorded_by_staff_id"
	colFileID             = "file_id"
	colContractID         = "contract_id"
	colHourlyCents        = "hourly_cents"
	colNightHourlyCents   = "overnight_hourly_cents"
	colMinutes            = "minutes"
	colPayerClaimNumber   = "payer_claim_number"
	colPaidCents          = "paid_cents"
	colAuthorStaffID      = "author_staff_id"
	colOnCallStartRule    = "on_call_start_rule"
	colOnCallStartWeek    = "on_call_start_week"
	colChangedAt          = "changed_at"
	colCheckedAt          = "checked_at"
	colAcceptedAt         = "accepted_at"
	colActorStaffID       = "actor_staff_id"
	colName               = "name"
)

// entity is one file in the archive: a name, a one-line description of
// what it holds (the README's own answer to "what each file holds"),
// its header row, and the query that produces it. query must select
// exactly len(header) columns -- each already cast to text (::text,
// array_to_string(...), or a jsonb column, which reads back as text on
// its own) -- and take practiceID as its sole placeholder, repeated as
// many times as the query needs it. Every row is a defense-in-depth
// practice_id filter or join on top of the RLS policy
// staffauth.Middleware's app.current_practice_id already enforces --
// the same belt-and-braces stance every handler in this codebase
// takes, never relying on RLS alone.
type entity struct {
	file        string
	description string
	header      []string
	query       string
	// finish fills in the cells the query left empty for it.
	finish func(record []string)
	read   func(ctx context.Context, tx *sql.Tx, practiceID string) ([][]string, error)
}

func clientNoteRows(ctx context.Context, tx *sql.Tx, practiceID string) ([][]string, error) {
	notes, err := client.ExportNotes(ctx, tx, practiceID)
	if err != nil {
		return nil, fmt.Errorf("notes: %w", err)
	}
	rows := make([][]string, len(notes))
	for i, n := range notes {
		rows[i] = []string{n.ID, n.ClientID, n.AuthorID, n.Body, n.CreatedAt, n.ChangedAt}
	}
	return rows, nil
}

// entities is the whole archive, in the order issue #288's brief lists
// them. Adding one later is adding one element here and one test in
// export_test.go -- never editing writeEntity, which knows nothing
// about what any of these mean.
//
// Excluded throughout, and not a judgment call (issue #288's own
// wording): token_digest, access_code_digest and every other
// credential- or key-shaped column; and every outbox,
// session, token, idempotency-key, rate-limit and raw-webhook table,
// none of which is a domain record a Practice owns.
func entities() []entity {
	return []entity{
		{
			file:        "practice.csv",
			description: "This Practice itself: name, the slug of its public address on doula.cloud, Stripe billing identifiers, the require-MFA switch, the number and line its Clients see for urgent calls, its time zone, billing details, any pending deletion, its request link, its on-call rule, how many weeks after a birth its birth care and its postpartum care usually run, and the days it gives an Invoice before it is due (blank means the standard " + fmt.Sprint(payments.DefaultPaymentTermsDays) + ").",
			header: []string{"id", colName, "slug", "stripe_customer_id", "stripe_connect_account_id", "require_mfa_for_all_staff", colCreatedAt, "urgent_call_phone", "urgent_call_line",
				colOnCallStartRule, colOnCallStartWeek, "on_call_grace_days", "on_call_changes_at", "birth_care_weeks", "postpartum_care_weeks", "payment_terms_net_days", "timezone", "billing_mode", "billing_name", "billing_address_line1", "billing_address_line2", "billing_address_locality", "billing_address_region", "billing_address_postal_code", "billing_phone", "billing_ein", "billing_npi", "deletion_requested_at", "deletion_requested_by_staff_id", "deletion_requested_by_operator", "deletion_finalize_at", "deleted_at", "request_link_enabled", "request_link_page_state", "request_link_page_checked_at", "request_link_page_check_detail", "payment_terms_created_at"},
			query: `SELECT p.id::text, p.name, p.slug, p.stripe_customer_id, p.stripe_connect_account_id,
			               p.require_mfa_for_all_staff::text, p.created_at::text, p.urgent_call_phone, p.urgent_call_line,
			               p.on_call_start_rule::text, p.on_call_start_week::text, p.on_call_grace_days::text, to_char(p.on_call_changes_at, 'HH24:MI'), p.birth_care_weeks::text, p.postpartum_care_weeks::text, t.net_days::text,
			               p.timezone, p.billing_mode::text, p.billing_name, p.billing_address_line1, p.billing_address_line2, p.billing_address_locality, p.billing_address_region, p.billing_address_postal_code, p.billing_phone, p.billing_ein, p.billing_npi,
			               p.deletion_requested_at::text, p.deletion_requested_by::text, operator_act_actor_name(p.deletion_requested_by_operator_act_id),
			               p.deletion_finalize_at::text, p.deleted_at::text, l.enabled::text, l.page_state::text, l.page_checked_at::text, l.page_check_detail, t.created_at::text
			          FROM practices p
			          LEFT JOIN practice_payment_terms t ON t.practice_id = p.id
			          LEFT JOIN practice_request_links l ON l.practice_id = p.id
			         WHERE p.id = $1`,
		},
		{
			file:        "practice_rate.csv",
			description: "The price this Practice asks for each kind of care it has set one for.",
			header:      []string{"id", colKind, colAmountCents, colCreatedAt},
			query: `SELECT id::text, kind::text, amount_cents::text, created_at::text
			          FROM practice_rates WHERE practice_id = $1
			         ORDER BY kind`,
		},
		{
			file:        "practice_postpartum_hours.csv",
			description: "The postpartum hours this Practice includes with a birth, and its hourly rates.",
			header:      []string{colPracticeID, "included_minutes", colHourlyCents, colNightHourlyCents},
			query: `SELECT practice_id::text, included_minutes::text, hourly_cents::text, overnight_hourly_cents::text
			          FROM practice_postpartum_hours WHERE practice_id = $1`,
		},
		{
			file:        "practice_website.csv",
			description: "The website this Practice declares to Stripe -- her own URL, or a page published here.",
			header:      []string{colPracticeID, "mode", "own_url", "service_description", "cancellation_policy", "page_state", colCreatedAt, colUpdatedAt, "page_checked_at", "page_check_detail"},
			query: `SELECT practice_id::text, mode, own_url, service_description, cancellation_policy,
			               page_state::text, created_at::text, updated_at::text,
			               page_checked_at::text, page_check_detail
			          FROM practice_websites WHERE practice_id = $1`,
		},
		{
			file:        "practice_website_event.csv",
			description: "Every earlier version of the website this Practice declared, and who saved it.",
			header:      []string{"id", "previous_mode", "mode", "own_url", "service_description", "cancellation_policy", colActorStaffID, colCreatedAt},
			query: `SELECT id::text, previous_mode, mode, own_url, service_description, cancellation_policy,
			               actor_staff_id::text, created_at::text
			          FROM practice_website_events WHERE practice_id = $1
			         ORDER BY created_at, id`,
		},
		{
			// invite_token (staff's own bootstrap signup token) and
			// last_practice_id (which Practice she last visited, not
			// specific to this one) are deliberately not selected.
			file:        "staff.csv",
			description: "Every Staff member's Membership at this Practice: her roles, employment type, work state, the color picked for her when there is one, her own phone number when she has given one, and the file of her picture when she has one.",
			header:      []string{colStaffID, "first_name", "last_name", colEmail, "roles", colEmploymentType, "work_state", "last_active_at", "membership_created_at", "picture_file", "npi", "certification", "work_state_reported_at", "color", colPhone},
			query: `SELECT s.id::text, s.first_name, s.last_name, s.email, array_to_string(pm.roles, ','), pm.employment_type::text,
			               s.work_state, s.last_active_at::text, pm.created_at::text,
			               ` + pictureFile + `,
			               s.npi, s.certification, s.work_state_reported_at::text, pm.color::text, s.phone
			          FROM practice_memberships pm
			          JOIN staff s ON s.id = pm.staff_id
			         WHERE pm.practice_id = $1
			         ORDER BY pm.created_at`,
		},
		{
			file:        "staff_work_state_event.csv",
			description: "Every time a Staff member here stated a work state, including a confirmation that changed nothing.",
			header:      []string{"id", colStaffID, "previous_work_state", "work_state", colActorStaffID, colCreatedAt},
			query: `SELECT w.id::text, w.staff_id::text, w.previous_work_state, w.work_state, w.actor_staff_id::text, w.created_at::text
			          FROM staff_work_state_events w
			          JOIN practice_memberships pm ON pm.staff_id = w.staff_id
			         WHERE pm.practice_id = $1
			         ORDER BY w.created_at, w.id`,
		},
		{
			file:        "program_enrollment.csv",
			description: "Every Program enrollment a doula recorded at this Practice: the program or plan, her ID with it, its status and dates, and the NPI of the group where the program asks for one. For a doula who has left, what was on file the day her Membership ended, without her ID.",
			header:      []string{"id", colStaffID, colPayerID, "provider_id", colStatus, "effective_from", "revalidation_due", "group_npi", colCreatedAt, "updated_at", "membership_ended_at"},
			query: `SELECT pe.id::text, pm.staff_id::text, pe.payer_id, pe.provider_id, pe.status, pe.effective_from::text, pe.revalidation_due::text,
			               pe.group_npi, pe.created_at::text, pe.updated_at::text, NULL::text
			          FROM program_enrollments pe
			          JOIN practice_memberships pm ON pm.id = pe.membership_id
			         WHERE pe.practice_id = $1
			        UNION ALL
			        SELECT id::text, staff_id::text, payer_id, '', status, effective_from::text, revalidation_due::text, group_npi, NULL, NULL, membership_ended_at::text
			          FROM departed_program_enrollments WHERE practice_id = $1
			         ORDER BY 2, 3, 11 DESC`,
		},
		{
			file:        "certification_statement.csv",
			description: "Every Certification Statement on file, the yearly statement a Medicaid program asks for: the doula who signed it, or the NPI of the group it was signed for, and the date.",
			header:      []string{"id", colStaffID, "group_npi", "signed_on", colRecordedAt},
			query: `SELECT cs.id::text, pm.staff_id::text, cs.group_npi, cs.signed_on::text, cs.recorded_at::text
			          FROM certification_statements cs
			          LEFT JOIN practice_memberships pm ON pm.id = cs.membership_id
			         WHERE cs.practice_id = $1
			         ORDER BY pm.staff_id, cs.signed_on`,
		},
		{
			file:        "staff_invitation.csv",
			description: "Every invitation this Practice has sent a prospective Staff member, accepted or not.",
			header:      []string{"id", "address", "roles", colEmploymentType, colStatus, "invited_by_staff_id", colCreatedAt, "expires_at", "revoked_by_staff_id", "revoked_at", "accepted_staff_id", colAcceptedAt},
			query: `SELECT id::text, address, array_to_string(roles, ','), employment_type::text, status::text,
			               invited_by::text, created_at::text, expires_at::text, revoked_by::text,
			               revoked_at::text, accepted_staff_id::text, accepted_at::text
			          FROM practice_invitations WHERE practice_id = $1
			         ORDER BY created_at`,
		},
		{
			// field_values is jsonb -- selected bare, not ::text, since a
			// jsonb column already reads back through database/sql as its
			// own text representation, which is already valid JSON.
			file:        "client.csv",
			description: "Every Client this Practice serves, with her Practice-defined field values. An erased Client shows only her placeholder name and erased_at.",
			header:      []string{"id", "given_name", "family_name", "preferred_name", colEmail, colPhone, "address_line1", "address_line2", "address_locality", "address_region", "address_postal_code", "date_of_birth", "field_values", "erased_at", "merged_into", colCreatedAt, "merged_at", "merged_by_staff_id", "erased_by_kind", "erased_by_staff_id"},
			query: `SELECT id::text, given_name, family_name, preferred_name, email, phone,
			               address_line1, address_line2, address_locality, address_region, address_postal_code,
			               date_of_birth::text, field_values::text, erased_at::text, merged_into::text, created_at::text,
			               merged_at::text, merged_by_staff_id::text, erased_by_kind::text, erased_by_staff_id::text
			          FROM clients WHERE practice_id = $1
			         ORDER BY created_at`,
		},
		{
			file:        "client_note.csv",
			description: "Every Staff-only note on a Client, with who wrote it. The notes of a Client who was erased are already gone.",
			header:      []string{"id", colClientID, colAuthorStaffID, colBody, colCreatedAt, colChangedAt},
			read:        clientNoteRows,
		},
		{
			file:        "telehealth_consent.csv",
			description: "Every time a Client's consent to Visits by video or phone was recorded: the day it was given, spoken or written, who recorded it and when. The newest one stands. It stays after an erasure, with the record of care.",
			header:      []string{"id", colClientID, "agreed_on", "noted_on", "given", colRecordedByStaff, colRecordedAt},
			query: `SELECT id::text, client_id::text, agreed_on::text, noted_on::text, given, recorded_by::text, recorded_at::text
			          FROM telehealth_consents WHERE practice_id = $1
			         ORDER BY recorded_at, id`,
		},
		{
			file:        "written_recommendation.csv",
			description: "Every practitioner's written recommendation for doula care recorded for a Client: the practitioner's name and license number, the day it was signed, who recorded it and when. The newest one of a pregnancy stands. It stays after an erasure, with the record of care.",
			header:      []string{"id", colClientID, "practitioner_name", "license_number", "signed_on", colRecordedByStaff, colRecordedAt},
			query: `SELECT id::text, client_id::text, practitioner_name, license_number, signed_on::text, recorded_by::text, recorded_at::text
			          FROM written_recommendations WHERE practice_id = $1
			         ORDER BY recorded_at, id`,
		},
		{
			file:        "client_field_template.csv",
			description: "The extra questions this Practice asks every Client, beyond the standard ones.",
			header:      []string{"id", colPracticeID, colFields, colCreatedAt, colUpdatedAt},
			query: `SELECT id::text, practice_id::text, fields::text, created_at::text, updated_at::text
			          FROM client_field_templates WHERE practice_id = $1`,
		},
		{
			file:        "engagement.csv",
			description: "Every Client's care this Practice has run, how it ended, how many babies the birth had (babies_born_alive is filled in only where some were born alive and some were not), its own on-call rule where it has one, and its own weeks of care after the birth (blank means the Practice's).",
			header: []string{"id", colClientID, colKind, colStatus, colDueDate, colCreatedAt,
				"ending_reason", "ending_note", "birth_outcome", "pregnancy_ended_on", "babies", "babies_born_alive", colOnCallStartRule, colOnCallStartWeek, "care_weeks"},
			query: `SELECT id::text, client_id::text, kind::text, status::text, due_date::text, created_at::text,
			               ending_reason::text, ending_note, birth_outcome::text, pregnancy_ended_on::text, babies::text, babies_born_alive::text,
			               on_call_start_rule::text, on_call_start_week::text, care_weeks::text
			          FROM engagements WHERE practice_id = $1
			         ORDER BY created_at`,
		},
		{
			file:        "engagement_request.csv",
			description: "Every Client's request to add care, decided or still pending.",
			header:      []string{"id", colClientID, colKind, colDueDate, colNote, colState, colRequestedByStaffID, "requested_at", colDecidedBy, colDecidedAt, colReason, colEngagementID, "doula_staff_id", "different_birth"},
			query: `SELECT id::text, client_id::text, kind::text, due_date::text, note, state::text,
			               requested_by::text, requested_at::text, decided_by::text, decided_at::text,
			               reason, engagement_id::text,
			               doula_staff_id::text, different_birth::text
			          FROM engagement_requests WHERE practice_id = $1
			         ORDER BY requested_at`,
		},
		{
			// dedupe_digest is a hash over the Practice, the email and the
			// message, kept only so a repeat within a day is recognized; it
			// is not the Practice's record and is not selected.
			file:        "consultation_request.csv",
			description: "Every request a person sent through this Practice's request link, with what became of it. The details of a request that was added, dismissed or expired are already gone.",
			header:      []string{"id", colState, colName, colEmail, colPhone, "message", colReceivedAt, colDecidedBy, colDecidedAt, "dismissal_reason", colClientID, "details_removed_at", "replied_by_staff_id", "replied_at"},
			query: `SELECT id::text, state::text, name, email, phone, message, received_at::text,
			               decided_by_staff_id::text, decided_at::text, dismissal_reason::text,
			               client_id::text, details_removed_at::text, replied_by_staff_id::text, replied_at::text
			          FROM consultation_requests WHERE practice_id = $1
			         ORDER BY received_at, id`,
		},
		{
			file:        "visit_request.csv",
			description: "Every request a Client made for a Visit, with the days, times of day and note she gave, and what became of it. The note of a Client who was erased is already gone.",
			header:      []string{"id", colEngagementID, colState, "days", "times_of_day", colNote, colRequestedAt, colChangedAt, "ended_at", "ended_by_staff_id", colVisitID, "closing_message_id"},
			query: `SELECT id::text, engagement_id::text, state::text, array_to_string(days, ' '), array_to_string(times_of_day, ' '),
			               note, requested_at::text, changed_at::text, ended_at::text, ended_by_staff_id::text,
			               visit_id::text, closing_message_id::text
			          FROM visit_requests WHERE practice_id = $1
			         ORDER BY requested_at, id`,
		},
		{
			file:        "support_person.csv",
			description: "Every other person a Client gave their own way into the portal for one piece of care, whether that person sees Messages, and when each joined and was removed. Their email address is the Client's to give and isn't here. The name of a person given access by a Client who was erased is already gone.",
			header:      []string{"id", colEngagementID, colState, colName, "sees_messages", "invited_at", colAcceptedAt, "removed_at", "removed_by"},
			query: `SELECT id::text, engagement_id::text, state::text, name, sees_messages::text, invited_at::text, accepted_at::text,
			               removed_at::text, removed_by::text
			          FROM support_people WHERE practice_id = $1
			         ORDER BY invited_at, id`,
		},
		{
			file:        "visit_list_item.csv",
			description: "Every item on the lists kept for a next Visit, with who added it and the Visit it was done for. An item with no added_by_staff_id was added by the Client. The items of a Client who was erased are already gone.",
			header:      []string{"id", colEngagementID, colBody, "added_at", "added_by_staff_id", colChangedAt, "done_at", "done_by_staff_id", colVisitID},
			query: `SELECT id::text, engagement_id::text, body, added_at::text, added_by_staff_id::text, changed_at::text,
			               done_at::text, done_by_staff_id::text, done_visit_id::text
			          FROM visit_list_items WHERE practice_id = $1
			         ORDER BY added_at, id`,
		},
		{
			// access_code_digest is key material (EraseHandler's own
			// exclusion list applies just as much to an unused Offer) and
			// is deliberately not selected here.
			file:        "engagement_offer.csv",
			description: "Every offer of employment or a contractor fee this Practice has made for a Client's care.",
			header:      []string{"id", colEngagementID, colStaffID, "invitation_id", colEmploymentType, colAmountCents, "terms", "client_first_initial", "client_area", colDueDate, colState, "offered_by_staff_id", "offered_at", "expires_at", colDecidedBy, colDecidedAt, "access_code_attempts", "decline_reason", "access_code_sent_at", "decided_by_kind", "family_pick_id", "available_at", "family_met_on", "shown_at", "shown_by_staff_id", "cover_from", "cover_to"},
			query: `SELECT o.id::text, o.engagement_id::text, o.staff_id::text, o.invitation_id::text,
			               o.employment_type::text, o.amount_cents::text, o.terms, o.client_first_initial,
			               o.client_area, o.due_date::text, o.state::text, o.offered_by::text, o.offered_at::text,
			               o.expires_at::text, o.decided_by::text, o.decided_at::text, o.access_code_attempts::text,
			               o.decline_reason,
			               o.access_code_sent_at::text, o.decided_by_kind::text, o.family_pick_id::text,
			               o.available_at::text, o.family_met_on::text, o.shown_at::text, o.shown_by::text,
			               o.cover_from::text, o.cover_to::text
			          FROM engagement_offers o
			          JOIN engagements e ON e.id = o.engagement_id
			         WHERE e.practice_id = $1
			         ORDER BY o.offered_at`,
		},
		{
			file:        "family_pick.csv",
			description: "Each time the family was to pick the Doula: the day they decide by, who set it, and the Offer they picked.",
			header:      []string{"id", colEngagementID, "family_decides_by", "runs_out_at", colOpenedAt, "opened_by_staff_id", "picked_offer_id", "picked_at"},
			query: `SELECT fp.id::text, fp.engagement_id::text, fp.family_decides_by::text, fp.runs_out_at::text, fp.opened_at::text,
			               fp.opened_by::text, fp.picked_offer_id::text, fp.picked_at::text
			          FROM family_picks fp
			          JOIN engagements e ON e.id = fp.engagement_id
			         WHERE e.practice_id = $1
			         ORDER BY fp.opened_at, fp.id`,
		},
		{
			file:        "engagement_attachment.csv",
			description: "Which Staff member is or was on which Client's care, and on what fee terms.",
			header:      []string{"id", colEngagementID, colStaffID, "origin", "attached_by_staff_id", "attached_at", "ended_at", "ended_by_staff_id", "ended_reason", "fee_amount_cents", "fee_terms", "state"},
			query: `SELECT a.id::text, a.engagement_id::text, a.staff_id::text, a.origin::text,
			               a.attached_by::text, a.attached_at::text, a.ended_at::text, a.ended_by::text, a.ended_reason::text,
			               a.fee_amount_cents::text, a.fee_terms,
			               a.state::text
			          FROM engagement_attachments a
			          JOIN engagements e ON e.id = a.engagement_id
			         WHERE e.practice_id = $1
			         ORDER BY a.attached_at`,
		},
		{
			file:        "on_call_stretch.csv",
			description: "Each run of days a Doula is on call for a birth. An empty day runs to that end of the birth's on-call days, and a Doula with no row is on call for all of them.",
			header:      []string{"id", "attachment_id", "first_day", "last_day"},
			query: `SELECT id::text, attachment_id::text, first_day::text, last_day::text
			          FROM on_call_stretches WHERE practice_id = $1
			         ORDER BY attachment_id, first_day NULLS FIRST`,
		},
		{
			file:        "coverage_gap.csv",
			description: "Every time a Doula on call couldn't be reached, who covered, and whether the entry was later cleared.",
			header: []string{"id", colEngagementID, colStaffID, "covering_staff_id", "starts_at", "ends_at", colReason,
				colCreatedByStaff, colCreatedAt, "updated_by_staff_id", colUpdatedAt, "cleared_by_staff_id", "cleared_at"},
			query: `SELECT g.id::text, g.engagement_id::text, g.staff_id::text, g.covering_staff_id::text,
			               g.starts_at::text, g.ends_at::text, g.reason, g.created_by::text, g.created_at::text,
			               g.updated_by::text, g.updated_at::text, g.cleared_by::text, g.cleared_at::text
			          FROM engagement_coverage_gaps g
			          JOIN engagements e ON e.id = g.engagement_id
			         WHERE e.practice_id = $1
			         ORDER BY g.created_at, g.id`,
		},
		{
			file:        "doula_fee_payment.csv",
			description: "Every record that this Practice paid a contractor Doula her accepted fee, and every reversal of one.",
			header:      []string{"id", "attachment_id", colKind, colAmountCents, colMethod, colNote, colPaidOn, "target_id", colReason, colRecordedByStaff, colRecordedAt},
			query: `SELECT f.id::text, f.attachment_id::text, f.kind, f.amount_cents::text, f.method::text, f.note,
			               f.paid_on::text, f.target_id::text, f.reason, f.recorded_by::text, f.recorded_at::text
			          FROM attachment_fee_payments f
			         WHERE f.practice_id = $1
			         ORDER BY f.recorded_at`,
		},
		{
			file:        "visit.csv",
			description: "Every recorded Visit a Staff member paid for a Client's care.",
			header:      []string{"id", colEngagementID, colStaffID, colCreatedAt, "scheduled_at", "scheduled_end_at", "notes", "started_at", "duration_minutes", "recorded_type", "place", "recorded_overnight"},
			query: `SELECT v.id::text, v.engagement_id::text, v.staff_id::text, v.created_at::text,
			               v.scheduled_at::text, v.scheduled_end_at::text, v.notes, v.started_at::text, v.duration_minutes::text, v.recorded_type, v.place, v.recorded_overnight::text
			          FROM visits v
			          JOIN engagements e ON e.id = v.engagement_id
			         WHERE e.practice_id = $1
			         ORDER BY v.created_at`,
		},
		{
			file:        "handoff_note.csv",
			description: "Every handoff note a Staff member left for whoever took over.",
			header:      []string{"id", colEngagementID, colAuthorStaffID, colBody, colCreatedAt},
			query: `SELECT id::text, engagement_id::text, author_staff_id::text, body, created_at::text
			          FROM engagement_handoff_notes WHERE practice_id = $1
			         ORDER BY created_at, id`,
		},
		{
			file:        "plan_template.csv",
			description: "The questions every birth plan and care plan starts from.",
			header:      []string{"id", "plan_type", colFields, colCreatedAt},
			query: `SELECT id::text, plan_type::text, fields::text, created_at::text
			          FROM plan_templates WHERE practice_id = $1
			         ORDER BY created_at`,
		},
		{
			file:        "plan_instance.csv",
			description: "The birth plan or care plan for each Client's care, questions and answers together.",
			header:      []string{"id", colEngagementID, "plan_type", colFields, "answers", colCreatedAt, "client_acknowledged_at", "changed_at"},
			query: `SELECT p.id::text, p.engagement_id::text, p.plan_type::text, p.fields::text, p.answers::text,
			               p.created_at::text,
			               p.client_acknowledged_at::text, p.changed_at::text
			          FROM plan_instances p
			          JOIN engagements e ON e.id = p.engagement_id
			         WHERE e.practice_id = $1
			         ORDER BY p.created_at`,
		},
		{
			file:        "contract_template.csv",
			description: "The terms every Contract is written from.",
			header:      []string{"id", "prose", colCreatedAt},
			query: `SELECT id::text, prose, created_at::text
			          FROM contract_templates WHERE practice_id = $1`,
		},
		{
			file:        "contract.csv",
			description: "The Contract for each Client's care, its merge fields, how and when it was signed, and the file of the signed PDF.",
			header:      []string{"id", colEngagementID, colStatus, "prose", "merge_field_values", "signer_full_name", "signer_attestation", "signer_ip", "signed_at", colCreatedAt, colAmountCents, "amount_overridden", "amount_changed_at", "sent_at", "sent_by_staff_id", "voided_at", "voided_by_staff_id", "voided_by_erasure", "created_by_staff_id", colOpenedAt, colVersion, "postpartum_minutes", "overnight_minutes", colHourlyCents, colNightHourlyCents, "added_cents", "included_minutes_overridden", colSignedPDFFile},
			query: `SELECT c.id::text, c.engagement_id::text, c.status::text, c.prose, c.merge_field_values::text,
			               c.signer_full_name, c.signer_attestation::text, c.signer_ip, c.signed_at::text, c.created_at::text,
			               c.amount_cents::text, c.amount_overridden::text, c.amount_changed_at::text, c.sent_at::text, c.sent_by::text,
			               c.voided_at::text, c.voided_by::text, c.voided_by_erasure::text, c.created_by::text, c.opened_at::text, c.version::text,
			               c.postpartum_minutes::text, c.overnight_minutes::text, c.hourly_cents::text, c.overnight_hourly_cents::text,
			               c.added_cents::text, c.included_minutes_overridden::text,
			               ` + contractFile + `
			          FROM contracts c
			          JOIN engagements e ON e.id = c.engagement_id
			          JOIN clients cl ON cl.id = e.client_id
			         WHERE e.practice_id = $1
			         ORDER BY c.created_at`,
		},
		{
			file:        "contract_added_hours.csv",
			description: "All care added to a signed Contract, by the hour or at one price, what it costs, how and when the Client agreed to it, and the file of the signed PDF.",
			header: []string{"id", colContractID, colEngagementID, colState, "description", colMinutes, "overnight_minutes", colHourlyCents, colNightHourlyCents,
				colAmountCents, "contract_amount_before_cents", "contract_amount_after_cents", "added_by_staff_id", "added_at",
				"withdrawn_by_staff_id", "withdrawn_at", "withdrawn_by_erasure", "signer_full_name", "signer_attestation", "signed_at", "signer_ip", colSignedPDFFile},
			query: `SELECT h.id::text, h.contract_id::text, h.engagement_id::text, h.state::text, h.description, h.minutes::text, h.overnight_minutes::text,
			               h.hourly_cents::text, h.overnight_hourly_cents::text, h.amount_cents::text,
			               h.contract_amount_before_cents::text, h.contract_amount_after_cents::text, h.added_by::text, h.added_at::text,
			               h.withdrawn_by::text, h.withdrawn_at::text, h.withdrawn_by_erasure::text,
			               h.signer_full_name, h.signer_attestation::text, h.signed_at::text, h.signer_ip,
			               ` + addedHoursFile + `
			          FROM contract_added_hours h
			          JOIN engagements e ON e.id = h.engagement_id
			          JOIN clients cl ON cl.id = e.client_id
			         WHERE h.practice_id = $1
			         ORDER BY h.added_at, h.id`,
		},
		{
			file:        "cant_do_request.csv",
			description: "Every time a Doula said \"I can't do this one\": the care, the reason and the answer.",
			header:      []string{"id", colEngagementID, colStaffID, colReason, colStatus, colCreatedAt, colDecidedBy, colDecidedAt},
			query: `SELECT id::text, engagement_id::text, staff_id::text, reason, status::text,
			               created_at::text, decided_by::text, decided_at::text
			          FROM cant_do_requests WHERE practice_id = $1
			         ORDER BY created_at, id`,
		},
		{
			file:        "contract_void_request.csv",
			description: "Every time a Staff member asked for a Contract to be voided, why, and the answer.",
			header: []string{"id", colContractID, colEngagementID, colRequestedByStaffID, colReason, colStatus,
				colDecidedBy, colDecidedAt, "decline_reason", colCreatedAt},
			query: `SELECT id::text, contract_id::text, engagement_id::text, requested_by::text, reason, status::text,
			               decided_by::text, decided_at::text, decline_reason, created_at::text
			          FROM contract_void_requests WHERE practice_id = $1
			         ORDER BY created_at, id`,
		},
		{
			file:        "invoice.csv",
			description: "Every Invoice this Practice has raised against a Contract.",
			header:      []string{"id", colContractID, "billing_mode", "reference", colStatus, colAmountCents, "currency", colCreatedAt, "paid_at", "due_at", colPaymentIntentID, "payment_processing_since", "payment_failed_at", "medicaid_override_activity_id", "hours_cents"},
			query: `SELECT id::text, contract_id::text, billing_mode::text, reference, status::text,
			               amount_cents::text, currency, created_at::text, paid_at::text, due_at::text, stripe_payment_intent_id,
			               payment_processing_since::text, payment_failed_at::text, medicaid_override_activity_id::text, hours_cents::text
			          FROM invoices WHERE practice_id = $1
			         ORDER BY created_at`,
		},
		{
			file:        "invoice_visit_hours.csv",
			description: "The Visits and minutes each Invoice filled in from hours worked covers. Minutes below zero take back minutes an earlier Invoice covered.",
			header:      []string{colInvoiceID, colVisitID, "kind", colMinutes},
			query: `SELECT invoice_id::text, visit_id::text, kind::text, minutes::text
			          FROM invoice_visit_hours WHERE practice_id = $1
			         ORDER BY invoice_id, visit_id, kind`,
		},
		{
			file:        "invoice_reminder.csv",
			description: "The email reminders set for each Invoice: before or after its due day, whether it is on, who last set it, and when its day was dealt with.",
			header:      []string{colInvoiceID, "timing", "is_on", "set_by_staff_id", "set_at", "stopped_at", "handled_at"},
			query: `SELECT invoice_id::text, timing::text, is_on::text, set_by_staff_id::text, set_at::text, stopped_at::text, handled_at::text
			          FROM invoice_reminders WHERE practice_id = $1
			         ORDER BY invoice_id, timing`,
		},
		{
			// note (#271) is a Staff-typed free-text field, only ever set
			// on a manually recorded ('manual' kind) row -- included here
			// like every other personal-data-bearing column this export
			// carries, and covered by the same erasure sweep
			// (client.redactPaymentNotes) that empties a Contract's merge
			// fields. A Refund (#1009) carries a note too, and the same
			// sweep reaches it: neither this query nor that one filters on
			// kind. target_payment_id is set on a reversal (#945) and on a
			// Refund; reason only on a reversal, covered by its own erasure
			// sweep, client.redactPaymentReversalReasons.
			file:        "payment.csv",
			description: "Every Payment recorded against one of this Practice's Invoices.",
			header:      []string{"id", "invoice_id", "stripe_payment_reference", colKind, colMethod, "stripe_method", colNote, "target_payment_id", colReason, colAmountCents, "paid_at", colCreatedAt},
			query: `SELECT p.id::text, p.invoice_id::text, p.stripe_payment_reference, p.kind::text, p.method::text, p.stripe_method::text, p.note,
			               p.target_payment_id::text, p.reason,
			               p.amount_cents::text, p.paid_at::text, p.created_at::text
			          FROM payments p
			          JOIN invoices i ON i.id = p.invoice_id
			         WHERE i.practice_id = $1
			         ORDER BY p.created_at`,
		},
		{
			// The Client's frozen name, date of birth and address read as
			// empty cells once Erasure has blanked them, and so does the
			// void reason (ADR-0027); the rest is the Practice's own record.
			file:        "superbill.csv",
			description: "Every Superbill this Practice has drafted, issued or voided, with the details frozen when it was issued. An erased Client's frozen name, date of birth and address are empty.",
			header: []string{
				"id", colEngagementID, colStatus, "reference", colCreatedAt, colCreatedByStaff, "issued_at", "issued_on", "issued_by_staff_id", "amount_paid_cents", "include_contract_price", "contract_price_cents",
				"include_hours", "contract_hourly_cents", "contract_overnight_hourly_cents", "include_birth_date", "birth_date",
				"client_given_name", "client_family_name", "client_date_of_birth", "client_address_line1", "client_address_line2", "client_address_locality", "client_address_region", "client_address_postal_code",
				"provider_billing_name", "provider_address_line1", "provider_address_line2", "provider_address_locality", "provider_address_region", "provider_address_postal_code", "provider_phone", "provider_ein", "provider_npi",
				"voided_at", "voided_by_staff_id", "void_reason",
			},
			query: `SELECT id::text, engagement_id::text, status::text, reference, created_at::text, created_by::text, issued_at::text, issued_on::text,
			               issued_by::text, amount_paid_cents::text, include_contract_price::text, contract_price_cents::text,
			               include_hours::text, contract_hourly_cents::text, contract_overnight_hourly_cents::text, include_birth_date::text, birth_date::text,
			               client_given_name, client_family_name, client_date_of_birth::text, client_address_line1, client_address_line2,
			               client_address_locality, client_address_region, client_address_postal_code,
			               provider_billing_name, provider_address_line1, provider_address_line2, provider_address_locality,
			               provider_address_region, provider_address_postal_code, provider_phone, provider_ein, provider_npi,
			               voided_at::text, voided_by::text, void_reason
			          FROM superbills WHERE practice_id = $1
			         ORDER BY created_at, id`,
		},
		{
			file:        "superbill_line.csv",
			description: "Every line of every Superbill, with the doula's name, NPI and certification as they were when it was issued.",
			header: []string{
				"id", "superbill_id", colPosition, colVisitID, "live", "service_date", "service_type", colProcedureCode, "modifier", colMinutes, "units",
				"place_of_service", "diagnosis_code", "charge_cents", colStaffID, "staff_name", "staff_npi", "staff_certification",
				"visit_minutes", "visit_overnight",
			},
			query: `SELECT id::text, superbill_id::text, position::text, visit_id::text, live::text, service_date::text, service_type::text,
			               procedure_code, modifier, minutes::text, units::text, place_of_service, diagnosis_code, charge_cents::text,
			               staff_id::text, staff_name, staff_npi, staff_certification, visit_minutes::text, visit_overnight::text
			          FROM superbill_lines WHERE practice_id = $1
			         ORDER BY superbill_id, position`,
		},
		{
			file:        "superbill_payment.csv",
			description: "Every Payment and Refund printed on a Superbill, as it stood when the Superbill was issued. A Refund has no method and a negative amount.",
			header:      []string{"id", "superbill_id", colPosition, "payment_id", colKind, colPaidOn, colMethod, colAmountCents},
			query: `SELECT id::text, superbill_id::text, position::text, payment_id::text, kind::text, paid_on::text, method::text, amount_cents::text
			          FROM superbill_payments WHERE practice_id = $1
			         ORDER BY superbill_id, position`,
		},
		{
			file:        "payer_period.csv",
			description: "Who pays for each Client's care over each stretch of dates, with the member ID and sex as the payer records them. An erased Client's member ID and sex are empty here. Where the law makes the Practice keep them, they're in held_claim_record.csv.",
			header:      []string{"id", colEngagementID, colKind, "jurisdiction", "plan", "member_id", "sex", "effective_from", "effective_to", "confirmed_by_check_id", colCreatedAt, colCreatedByStaff},
			query: `SELECT p.id::text, p.engagement_id::text, p.kind, p.jurisdiction, p.plan,
			               CASE WHEN live.is THEN p.member_id END, CASE WHEN live.is THEN p.sex END, p.effective_from::text, p.effective_to::text,
			               p.confirmed_by_check_id::text, p.created_at::text, p.created_by::text
			          FROM payer_periods p
			          JOIN engagements e ON e.id = p.engagement_id
			          JOIN clients cl ON cl.id = e.client_id
			         CROSS JOIN LATERAL (SELECT cl.standing NOT IN ('erased', 'merged_then_erased') AS is) live
			         WHERE p.practice_id = $1
			         ORDER BY p.engagement_id, p.effective_from`,
		},
		{
			file: "held_claim_record.csv",
			description: "What is kept of each erased Client whose care was billed on a Claim, one row per payer the Claim went to: the name, date of birth, address, member ID and sex the Claim carried. The filed columns hold the payer's own spelling of the name and date of birth, where the Claim was filed with it, one row for each spelling. " +
				"The law makes the Practice keep these to support a Claim, for as long as the payer that got it requires. The files payers returned about the Claim are in claim-files/. The client_notice column is the wording the Client was to be given about this, and the told columns say who recorded giving it and when. A Client whose erasure is finished has no row.",
			header: []string{colClientID, colEngagementID, colPayerPeriodID, colReason, "held_at", "given_name", "family_name", "preferred_name", "date_of_birth",
				"address_line1", "address_line2", "address_locality", "address_region", "address_postal_code", "member_id", "sex", "filed_first_name", "filed_last_name", "filed_date_of_birth", "client_notice", "told_at", "told_by_staff_id"},
			query: `SELECT DISTINCT h.client_id::text, p.engagement_id::text, p.id::text, 'Kept because the law requires the records behind a Claim', h.held_at::text,
			               h.given_name, h.family_name, h.preferred_name, h.date_of_birth::text,
			               h.address_line1, h.address_line2, h.address_locality, h.address_region, h.address_postal_code, p.member_id, p.sex,
			               k.reported_first_name, k.reported_last_name, k.reported_date_of_birth::text,
			               h.client_notice, h.told_at::text, h.told_by::text
			          FROM client_erasure_holds h
			          LEFT JOIN (engagements e JOIN payer_periods p ON p.engagement_id = e.id AND (p.member_id IS NOT NULL OR p.sex IS NOT NULL))
			            ON e.client_id = h.client_id
			          LEFT JOIN eligibility_checks k ON k.payer_period_id = p.id AND k.reported_last_name IS NOT NULL
			         WHERE h.practice_id = $1 AND h.finished_at IS NULL
			         ORDER BY 5, 1, 3, 18, 17, 19`,
		},
		{
			file:        "claim.csv",
			description: "Every Claim to a payer: the care it bills and the day the payer paid it. Its versions are in claim_version.csv.",
			header:      []string{"id", colEngagementID, colPaidOn, colCreatedAt, colCreatedByStaff},
			query: `SELECT id::text, engagement_id::text, paid_on::text, created_at::text, created_by::text
			          FROM claims WHERE practice_id = $1
			         ORDER BY engagement_id, created_at, id`,
		},
		{
			file:        "claim_version.csv",
			description: "Every version of every Claim: the original, a correction (frequency code 7) or a withdrawal (8), its patient control number, who froze it for sending and when, and the recommendation it relied on.",
			header:      []string{"id", colClaimID, colVersion, "frequency_code", colStatus, "patient_control_number", "corrects_version_id", colPayerClaimNumber, "recommendation_basis", "recommendation_source", "written_recommendation_id", colCreatedAt, colCreatedByStaff, "frozen_at", "frozen_by_staff_id"},
			query: `SELECT id::text, claim_id::text, version::text, frequency_code, status, patient_control_number, corrects_version_id::text,
			               payer_claim_number, recommendation_basis, recommendation_source, written_recommendation_id::text, created_at::text, created_by::text, frozen_at::text,
			               frozen_by::text
			          FROM claim_versions WHERE practice_id = $1
			         ORDER BY claim_id, version`,
		},
		{
			file:        "claim_line.csv",
			description: "Each line of each Claim version: the Visit, date of service, code, units, rendering Doula with the name and NPI the Claim was sent with, what it was checked against, the rate it was priced from, the amount expected and the amount charged. The Payer period, rendering Doula, minutes, region, rate and amounts are empty until the version is sent.",
			header:      []string{"id", colVersionID, colClaimID, colVersion, colPosition, colVisitID, "service_date", colPayerID, "program_id", colPayerPeriodID, "service_id", colProcedureCode, "modifiers", "units", "place_of_service", "diagnosis_code", "rendering_staff_id", "rendering_name", "rendering_npi", colMinutes, "region", "region_place", "rate_cents", "rate_effective_from", "expected_cents", "charge_cents", "limits", "practitioner_attested_by", "practitioner_attested_at", "in_person_exception", "exception_stated_by", "exception_stated_at"},
			query: `SELECT l.id::text, l.version_id::text, v.claim_id::text, v.version::text, l.position::text, l.visit_id::text, l.service_date::text,
			               l.payer_id, l.program_id, sent.payer_period_id::text, l.service_id, l.procedure_code, l.modifiers::text, l.units::text,
			               l.place_of_service, l.diagnosis_code, sent.rendering_staff_id::text, sent.rendering_name, sent.rendering_npi, sent.minutes::text, sent.region, sent.region_place,
			               sent.rate_cents::text, sent.rate_effective_from::text, sent.expected_cents::text, sent.charge_cents::text, l.limits::text,
			               l.practitioner_attested_by::text, l.practitioner_attested_at::text,
			               l.in_person_exception, l.exception_stated_by::text, l.exception_stated_at::text
			          FROM claim_lines l JOIN claim_versions v ON v.id = l.version_id
			          LEFT JOIN claim_lines sent ON sent.id = l.id AND v.status = 'frozen'
			         WHERE l.practice_id = $1
			         ORDER BY v.claim_id, v.version, l.position`,
		},
		{
			file:        "claim_visit.csv",
			description: "Which Visits each Claim bills. live is false once the payer accepted its withdrawal, or the Visit went to a Claim to another Payer. withdrawal says which answer to a withdrawal left it that way: accepted, or refused after another Claim or Superbill had taken the Visit.",
			header:      []string{"id", colClaimID, colVisitID, "live", "withdrawal"},
			query: `SELECT id::text, claim_id::text, visit_id::text, live::text, withdrawal
			          FROM claim_visits WHERE practice_id = $1
			         ORDER BY claim_id, id`,
		},
		{
			// claim_submissions has no row-level policy, so this filter is the
			// only thing between one Practice's sends and another's.
			file:        "claim_submission.csv",
			description: "Every time a Claim version was sent to the clearinghouse: who asked, when, what the clearinghouse answered, who said coverage was confirmed another way when a check couldn't be made, and the reason given for a late Claim, by the payer's code, with the day that delay ended, and on a Claim over two years old which cause was stated, whose date that day then is.",
			header:      []string{"id", colClaimID, colVersionID, "requested_by_staff_id", colStatus, colCreatedAt, "sent_at", "skip_reason", "skipped_at", "dead_letter_reason", "outcome", "clearinghouse_claim_id", "clearinghouse_submission_id", "problems", "answered_at", "override_by_staff_id", "override_at", "override_dates", "delay_reason", "delay_ended_on", "review_cause"},
			query: `SELECT id::text, claim_id::text, version_id::text, requested_by::text, status::text, created_at::text, sent_at::text,
			               skip_reason::text, skipped_at::text, dead_letter_reason::text, outcome, clearinghouse_claim_id, clearinghouse_submission_id,
			               problems::text, answered_at::text, override_by::text, override_at::text, override_dates::text,
			               delay_reason, delay_ended_on::text, review_cause
			          FROM claim_submissions WHERE practice_id = $1
			         ORDER BY claim_id, created_at, id`,
		},
		{
			file:        "claim_acknowledgment.csv",
			description: "Every acceptance or rejection a payer returned for a Claim version, with its own claim number and its messages. from_clearinghouse is true for one a clearinghouse sent before the payer answered.",
			header:      []string{"id", colClaimID, colVersionID, colFileID, "accepted", colPayerClaimNumber, "messages", colReceivedAt, "from_clearinghouse"},
			query: `SELECT id::text, claim_id::text, version_id::text, file_id::text, accepted::text, payer_claim_number, messages::text,
			               received_at::text, from_clearinghouse::text
			          FROM claim_acknowledgments WHERE practice_id = $1
			         ORDER BY claim_id, received_at, id`,
		},
		{
			file:        "claim_status_check.csv",
			description: "Every time a Staff member asked a payer where a Claim stood, and the answer.",
			header:      []string{"id", colClaimID, colVersionID, colFileID, "checked_by_staff_id", colCheckedAt, "found", "category_code", "status_code", "category", colStatus, "effective_date", colPaidCents, "check_number"},
			query: `SELECT id::text, claim_id::text, version_id::text, file_id::text, checked_by::text, checked_at::text, found::text, category_code,
			               status_code, category, status, effective_date::text, paid_cents::text, check_number
			          FROM claim_status_checks WHERE practice_id = $1
			         ORDER BY claim_id, checked_at, id`,
		},
		{
			file:        "claim_paper_filing.csv",
			description: "Every Claim version this Practice mailed to its payer on paper, as a Staff member recorded it: the reason it was late, by the box on the payer's form, the day that delay ended, the day it was mailed, and on a Claim over two years old which cause was stated. A row with corrects_id puts right what the row it names said about the same mailing. DoulaCloud sent none of these.",
			header:      []string{"id", colClaimID, colVersionID, "delay_reason", "delay_ended_on", "mailed_on", colRecordedByStaff, colRecordedAt, "review_cause", "corrects_id"},
			query: `SELECT id::text, claim_id::text, version_id::text, delay_reason, delay_ended_on::text, mailed_on::text, recorded_by::text, recorded_at::text, review_cause, corrects_id::text
			          FROM claim_paper_filings WHERE practice_id = $1
			         ORDER BY claim_id, recorded_at, id`,
		},
		{
			file:        "claim_payer_answer.csv",
			description: "What a payer said by phone about a Claim it paid $0.00 on, or on a paper remittance about a Claim mailed to it, as a Staff member recorded it. given_by says which. The payer never sent these answers: the ones it sent are in claim_status_check.csv and claim_payment.csv.",
			header:      []string{"id", colClaimID, colVersionID, "answer", "spoke_to", "call_reference", "answered_on", colRecordedByStaff, colRecordedAt, "given_by", "paid_cents", "denial_reason", "payer_claim_number"},
			query: `SELECT id::text, claim_id::text, version_id::text, answer, spoke_to, call_reference, answered_on::text, recorded_by::text, recorded_at::text, given_by, paid_cents::text, denial_reason, payer_claim_number
			          FROM claim_payer_answers WHERE practice_id = $1
			         ORDER BY claim_id, recorded_at, id`,
		},
		{
			file:        "claim_review_step.csv",
			description: "What a Staff member recorded about asking a payer to review a Claim it denied as past its last day: that the review was asked for, with the day and how the request went, and what the payer's letter answered, with its date. The payer sent neither to DoulaCloud.",
			header:      []string{"id", colClaimID, colVersionID, "step", "happened_on", "sent_by", colRecordedByStaff, colRecordedAt},
			query: `SELECT id::text, claim_id::text, version_id::text, step, happened_on::text, sent_by, recorded_by::text, recorded_at::text
			          FROM claim_review_steps WHERE practice_id = $1
			         ORDER BY claim_id, recorded_at, id`,
		},
		{
			file:        "claim_file.csv",
			description: "Every file a payer returned about a Claim (an acknowledgment, a remittance or a status answer), with what DoulaCloud read from it. raw_file names the file as received, in claim-files/. A file kept for an erased Client held in held_claim_record.csv is there too. It's empty for a file that was erased (raw_erased_at says when) or that arrived with Claims from outside this Practice.",
			header:      []string{"id", colKind, "transaction_id", colReceivedAt, "received_by_staff_id", "contents", "raw_file", "raw_erased_at"},
			query: `SELECT id::text, kind, transaction_id, received_at::text, received_by::text, contents::text,
			               CASE WHEN ` + claimFileIsExported + ` THEN '` + claimFileDirectory + `' || f.id::text || '.json' ELSE '' END,
			               raw_erased_at::text
			          FROM claim_files f WHERE f.practice_id = $1
			         ORDER BY f.received_at, f.id`,
		},
		{
			file:        "claim_charge.csv",
			description: "This Practice's own charge for each service it bills on a Claim, for one unit of the service, by code, modifiers and unit.",
			header:      []string{colProcedureCode, "modifiers", "unit", colAmountCents},
			query: `SELECT procedure_code, modifiers, unit, amount_cents::text
			          FROM practice_claim_charges WHERE practice_id = $1
			         ORDER BY procedure_code, modifiers, unit`,
		},
		{
			file:        "claim_payment.csv",
			description: "What a payer paid on each Claim version, one row per remittance and Claim: the trace number that groups a deposit, the payer's name, the day it paid, the amount, and the adjustment and remark codes as the payer sent them. A reversal is a negative amount. applied_at is when a payment that came before its mailing was recorded was applied, and is empty for the rest.",
			header: []string{"id", colClaimID, colVersionID, colFileID, "trace_number", "payer_name", colPaidOn, colPayerClaimNumber, "status_code", colPaidCents,
				"adjustments", "remark_codes", colReceivedAt, "applied_at"},
			query: `SELECT id::text, claim_id::text, version_id::text, file_id::text, trace_number, payer_name, paid_on::text, payer_claim_number, status_code,
			               paid_cents::text, adjustments::text, remark_codes::text, received_at::text, applied_at::text
			          FROM claim_payments WHERE practice_id = $1
			         ORDER BY claim_id, received_at, id`,
		},
		{
			file:        "claim_payment_line.csv",
			description: "What a payer paid on each line of a Claim in a remittance: the Claim line it matched (empty when the payer returned a line DoulaCloud didn't send), the amount, the amount the payer says it allows where it says so, and the adjustment and remark codes as the payer sent them.",
			header:      []string{"id", "payment_id", "claim_line_id", "control_number", colPaidCents, "allowed_cents", "adjustments", "remark_codes"},
			query: `SELECT id::text, payment_id::text, line_id::text, control_number, paid_cents::text, allowed_cents::text, adjustments::text, remark_codes::text
			          FROM claim_payment_lines WHERE practice_id = $1
			         ORDER BY payment_id, id`,
		},
		{
			// The raw response is kept for the record and is not exported; the
			// payer's spelling reads as empty cells once Erasure has emptied it.
			file:        "eligibility_check.csv",
			description: "Every Eligibility check made for a Payer: who asked, when, the date it was asked for, what the payer said and the plan it named, with the payer's own spelling of the name and date of birth. An erased Client's spelling is empty here. Where a Claim was filed with it and is kept, it is in held_claim_record.csv.",
			header:      []string{"id", colEngagementID, colPayerPeriodID, colRequestedByStaffID, colCheckedAt, "date_of_service", "outcome", "reason", "plan_name", "plan", "coverage_from", "coverage_through", "reported_first_name", "reported_last_name", "reported_date_of_birth"},
			query: `SELECT k.id::text, k.engagement_id::text, k.payer_period_id::text, k.requested_by::text, k.checked_at::text, k.date_of_service::text, k.outcome, k.reason,
			               k.plan_name, k.plan, k.coverage_from::text, k.coverage_through::text,
			               CASE WHEN live.is THEN k.reported_first_name END, CASE WHEN live.is THEN k.reported_last_name END, CASE WHEN live.is THEN k.reported_date_of_birth END::text
			          FROM eligibility_checks k
			          JOIN engagements e ON e.id = k.engagement_id
			          JOIN clients cl ON cl.id = e.client_id
			         CROSS JOIN LATERAL (SELECT cl.standing NOT IN ('erased', 'merged_then_erased') AS is) live
			         WHERE k.practice_id = $1
			         ORDER BY k.engagement_id, k.checked_at`,
		},
		{
			file:        "payer_enrollment.csv",
			description: "Every Payer enrollment this Practice asked for, one row per payer and transaction type, with where it stands, since when and the clearinghouse's note. A rejected one stays as history.",
			header: []string{
				"id", colPayerID, "transaction_type", "clearinghouse_enrollment_id", colStatus, "status_since", "note", "live_from", "ended_on", colRequestedByStaffID, "requested_at",
			},
			query: `SELECT id::text, payer_id, transaction_type, enrollment_id, status, status_since::text, note, live_from::text, ended_on::text,
			               requested_by::text, requested_at::text
			          FROM payer_enrollments WHERE practice_id = $1
			         ORDER BY requested_at, transaction_type, id`,
		},
		{
			file:        "npi_registry_check.csv",
			description: "Every time this Practice's billing NPI was looked up in the public NPI registry before a payer enrollment: what was on file, what the registry answered, who asked, and who went on where the two differed or no answer came.",
			header: []string{"id", "npi", "billing_name", "expected_kind", colStatus, "registry_name", "registry_kind", "name_differs", "kind_differs",
				"checked_by_staff_id", colCheckedAt, "accepted_by_staff_id", colAcceptedAt},
			query: `SELECT id::text, npi, billing_name, expected_kind, status, registry_name, registry_kind, name_differs::text, kind_differs::text,
			               checked_by::text, checked_at::text, accepted_by::text, accepted_at::text
			          FROM npi_registry_checks WHERE practice_id = $1
			         ORDER BY checked_at, id`,
		},
		{
			file:        "payer_enrollment_task.csv",
			description: "Every task the clearinghouse gave this Practice for a payer enrollment, what it asked for, who did it, and the file of the signed copy. Answers typed into a task aren't kept.",
			header: []string{"id", "clearinghouse_enrollment_id", "instructions", colFields, "requested_document", "complete",
				"first_seen_at", "completed_at", "assigned_to_staff_id", "assigned_at", "signed_copy_name", "uploaded_by_staff_id", "uploaded_at", "signed_copy_file"},
			query: `SELECT id::text, enrollment_id, instructions, fields::text, requested_document, complete::text,
			               first_seen_at::text, completed_at::text, assigned_to::text, assigned_at::text,
			               signed_copy_name, uploaded_by::text, uploaded_at::text,
			               ` + signedCopyFile + `
			          FROM payer_enrollment_tasks t WHERE practice_id = $1 AND responsible_party = 'provider'
			         ORDER BY first_seen_at, id`,
		},
		{
			file:        "message.csv",
			description: "Every Message sent on a Client's care, and the file attached to it, with the filename, type and size it was sent with.",
			header:      []string{"id", colEngagementID, "sender_type", "sender_id", colBody, "attachment_filename", "attachment_content_type", "attachment_byte_size", colCreatedAt, "support_person_id", colWrittenOnDeviceAt, "attachment_file"},
			query: `SELECT m.id::text, m.engagement_id::text, m.sender_type::text, m.sender_id::text, m.body,
			               m.attachment_filename, m.attachment_content_type, m.attachment_byte_size::text,
			               m.created_at::text, m.support_person_id::text, m.written_on_device_at::text,
			               ` + attachmentFile + `
			          FROM messages m
			          JOIN engagements e ON e.id = m.engagement_id
			          JOIN clients cl ON cl.id = e.client_id
			         WHERE e.practice_id = $1
			         ORDER BY m.created_at`,
		},
		{
			file:        "credit_ledger.csv",
			description: "This Practice's Credit ledger: every grant, purchase, consumption, refund and forfeit, and each Credit taken or returned by a dispute.",
			header:      []string{"id", "origin", "quantity", "unit_price_cents", "tax_cents", "billing_state", "consumed_engagement_id", "consumed_at", "stripe_payment_intent_id", "stripe_refund_id", "drawn_lot_id", "refund_request_key", "operator", "granted_to_staff_id", "dispute_id", colCreatedAt},
			query: `SELECT id::text, origin::text, quantity::text, unit_price_cents::text, tax_cents::text, billing_state,
			               consumed_engagement_id::text, consumed_at::text, stripe_payment_intent_id,
			               stripe_refund_id, drawn_lot_id::text, refund_request_key, operator_act_actor_name(operator_act_id), granted_to_staff_id::text, dispute_id::text, created_at::text
			          FROM credit_ledger WHERE practice_id = $1
			         ORDER BY created_at`,
		},
		{
			file:        "credit_disputes.csv",
			description: "Each dispute a bank opened on one of this Practice's Credit purchases, and how it ended.",
			header:      []string{"id", "stripe_dispute_id", colPaymentIntentID, "lot_id", colAmountCents, "state", colOpenedAt, "closed_at"},
			query: `SELECT id::text, stripe_dispute_id, stripe_payment_intent_id, lot_id::text, amount_cents::text,
			               state::text, opened_at::text, closed_at::text
			          FROM credit_disputes WHERE practice_id = $1
			         ORDER BY opened_at`,
		},
		{
			file:        "notification_preference.csv",
			description: "Which push notifications a Client's Portal Account has muted, for each care.",
			header:      []string{"id", colEngagementID, colClientID, "channel", "muted", colCreatedAt, colUpdatedAt},
			query: `SELECT np.id::text, np.engagement_id::text, e.client_id::text, np.channel::text, np.muted::text,
			               np.created_at::text, np.updated_at::text
			          FROM notification_preferences np
			          JOIN engagements e ON e.id = np.engagement_id
			         WHERE e.practice_id = $1
			         ORDER BY np.created_at`,
		},
		{
			// Every address this Practice is responsible for -- her Clients,
			// her Staff, and everyone she has invited. Reuses
			// mailsuppress.PracticeAddressesSQL rather than restating its
			// three-way union, so List, AttachedToPractice and this export
			// share one definition of "an address this Practice owns" and
			// cannot drift into disagreeing about it.
			file:        "email_suppression.csv",
			description: "Addresses DoulaCloud has stopped writing to (a bounce or a complaint), and why.",
			header:      []string{"address", "cause", colCreatedAt, "cleared_at", "cleared_by_staff_id"},
			query: `SELECT es.address, es.cause, es.created_at::text, es.cleared_at::text, es.cleared_by::text
			          FROM email_suppressions es
			          JOIN (` + mailsuppress.PracticeAddressesSQL + `) a ON a.address = es.address
			         ORDER BY es.created_at`,
		},
		{
			// diff is jsonb: for a sealed row (ADR-0027) it already reads
			// back as clientkey.Sealed's own ciphertext envelope
			// ({"v":1,"enc":"..."}) rather than anything this package ever
			// decrypts. The one sealed thing the archive opens is a note,
			// through client.ExportNotes. A plaintext diff reads
			// back as whatever JSON its own write site shaped.
			file:        "activity.csv",
			description: "This Practice's whole audit history. The title is what the Activity screen calls the entry; the action is its fixed code. A diff reading {\"v\":1,\"enc\":\"...\"} is sealed under a Client's own key: it isn't decrypted here, and once she is erased her key is shredded and it can't be read anywhere.",
			header:      []string{"id", "subject_kind", "subject_id", "action", "title", "diff", "actor_kind", colActorStaffID, "actor_client_id", colCreatedAt, "operator", "actor_support_person_id", colWrittenOnDeviceAt},
			finish:      func(record []string) { record[4] = activity.Title(record[3], record[5]) },
			query: `SELECT id::text, subject_kind, subject_id::text, action, '', diff::text, actor_kind::text,
			               actor_staff_id::text, actor_client_id::text, created_at::text,
			               operator_act_actor_name(actor_operator_act_id), actor_support_person_id::text, written_on_device_at::text
			          FROM activity WHERE practice_id = $1
			         ORDER BY created_at`,
		},
		{
			file:        "sealed_read.csv",
			description: "Who read a Client's sealed values, when, where and which fields, never the values. No staff_id means DoulaCloud read them to send a Claim. A read in an Activity list stands for that person's whole day. Each row is kept six years. This archive's own reads are in it.",
			header:      []string{"id", colClientID, colEngagementID, colClaimID, "staff_id", "read_at", "source", colFields},
			query: `SELECT id::text, client_id::text, engagement_id::text, claim_id::text, staff_id::text, read_at::text, source, array_to_string(fields, ' ')
			          FROM sealed_reads WHERE practice_id = $1
			         ORDER BY read_at, id`,
		},
	}
}
