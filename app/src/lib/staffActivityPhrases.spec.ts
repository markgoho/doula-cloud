import { describe, expect, it } from 'vitest';

import {
	onCallRuleChangeWords,
	ownRecordPhrase,
	ownRecordPhrasedActions,
	staffActivityPhrase,
	staffActivityPhrasedActions
} from './staffActivityPhrases.js';

/*
 * Every action's Staff wording, with the subject's name (the Practice-wide
 * feed) and without it (the Engagement page's own ledger, where the page
 * already names the Client). A Practice's own rows name no person, so both
 * columns read the same.
 */
const WORDING: readonly (readonly [action: string, named: string, unnamed: string])[] = [
	['absorbed', 'Duplicate record for Amara closed when two records were joined', 'Duplicate record for the Client closed when two records were joined'],
	[
		'baa_accepted',
		'Business associate agreement accepted and clearinghouse signing consent given',
		'Business associate agreement accepted and clearinghouse signing consent given'
	],
	['billing_mode_changed', 'How the Practice takes payment changed', 'How the Practice takes payment changed'],
	['birth_attestation_recorded', 'Birth attestation recorded for Amara', 'Birth attestation recorded for the Client'],
	['birth_outcome_recorded', 'Birth outcome recorded for Amara', 'Birth outcome recorded for the Client'],
	['birth_plan_acknowledged', 'Birth Plan marked as read by Amara', 'Birth Plan marked as read by the Client'],
	['birth_plan_edited', 'Birth Plan for Amara changed', 'Birth Plan for the Client changed'],
	['birth_plan_started', 'Birth Plan for Amara started', 'Birth Plan for the Client started'],
	['care_phase_changed', 'Care phase changed for Amara', 'Care phase changed for the Client'],
	['care_plan_edited', 'Care Plan for Amara changed', 'Care Plan for the Client changed'],
	['care_plan_started', 'Care Plan for Amara started', 'Care Plan for the Client started'],
	['certification_statement_recorded', 'Certification Statement date recorded for Amara', 'Certification Statement date recorded for a Staff member'],
	['claim_corrected', 'Claim for Amara opened to correct', 'Claim for the Client opened to correct'],
	['claim_correction_discarded', 'Correction of the Claim for Amara dropped', 'Correction of the Claim for the Client dropped'],
	['claim_draft_deleted', 'Claim draft for Amara deleted', 'Claim draft for the Client deleted'],
	['claim_drafted', 'Claim drafted for Amara', 'Claim drafted for the Client'],
	[
		'claim_file_received',
		"Payer's answer received for the Claim for Amara",
		"Payer's answer received for the Claim for the Client"
	],
	['claim_line_changed', 'A line of the Claim for Amara changed', 'A line of the Claim for the Client changed'],
	['claim_not_sent', 'Claim for Amara not sent', 'Claim for the Client not sent'],
	['claim_refiled', 'Claim for Amara made ready to file again', 'Claim for the Client made ready to file again'],
	['claim_send_failed', 'Claim for Amara could not be sent', 'Claim for the Client could not be sent'],
	['claim_status_checked', 'Claim for Amara checked with the payer', 'Claim for the Client checked with the payer'],
	['claim_submitted', 'Claim for Amara sent', 'Claim for the Client sent'],
	['claim_voided', 'Claim for Amara withdrawn', 'Claim for the Client withdrawn'],
	['clients_exported', 'Clients downloaded', 'Clients downloaded'],
	['consultation_request_added', 'Consultation request added as a Client', 'Consultation request added as a Client'],
	['consultation_request_dismissed', 'Consultation request dismissed and its details deleted', 'Consultation request dismissed and its details deleted'],
	['consultation_request_expired', 'Consultation request deleted after 90 days', 'Consultation request deleted after 90 days'],
	['consultation_request_received', 'New consultation request', 'New consultation request'],
	['contract_amount_overridden', 'Contract price for Amara changed by hand', 'Contract price for the Client changed by hand'],
	[
		'contract_amount_repriced',
		'Contract price for Amara changed to the new rate',
		'Contract price for the Client changed to the new rate'
	],
	['contract_created', 'Contract drafted for Amara', 'Contract drafted for the Client'],
	['contract_edited', 'Contract for Amara changed', 'Contract for the Client changed'],
	['contract_opened', 'Contract opened by Amara', 'Contract opened by the Client'],
	['contract_priced', 'Price set on the Contract for Amara', 'Price set on the Contract for the Client'],
	['contract_reminded', 'Reminder to Amara about the Contract', 'Reminder to the Client about the Contract'],
	['contract_sent', 'Contract sent to Amara', 'Contract sent to the Client'],
	['contract_signed', 'Contract signed by Amara', 'Contract signed by the Client'],
	[
		'contract_void_declined',
		'Request to void the Contract for Amara declined',
		'Request to void the Contract for the Client declined'
	],
	['contract_void_requested', 'Asked to void the Contract for Amara', 'Asked to void the Contract for the Client'],
	['contract_voided', 'Contract for Amara voided', 'Contract for the Client voided'],
	[
		'contract_voided_by_erasure',
		'Contract voided because the Client was erased',
		'Contract voided because the Client was erased'
	],
	['contractor_fee_paid', "Doula paid for Amara's care", "Doula paid for the Client's care"],
	[
		'contractor_fee_payment_reversed',
		"Doula payment for Amara's care removed",
		"Doula payment for the Client's care removed"
	],
	['contracts_exported', 'Contracts downloaded', 'Contracts downloaded'],
	['coverage_gap_cleared', "Time a Doula cannot be reached cleared on Amara's care", "Time a Doula cannot be reached cleared on the Client's care"],
	['coverage_gap_created', "Time a Doula cannot be reached recorded on Amara's care", "Time a Doula cannot be reached recorded on the Client's care"],
	['coverage_gap_updated', "Time a Doula cannot be reached changed on Amara's care", "Time a Doula cannot be reached changed on the Client's care"],
	['created', 'Client record created for Amara', 'Client record created for the Client'],
	['credentials_changed', 'NPI or certification changed for Amara', 'NPI or certification changed for a Staff member'],
	['credits_refunded','Purchased Credits refunded', 'Purchased Credits refunded'],
	['doula_attached', "Doula added to Amara's care", "Doula added to the Client's care"],
	['doula_taken_off', "Doula taken off Amara's care", "Doula taken off the Client's care"],
	['due_date_changed', 'Due date changed for Amara', 'Due date changed for the Client'],
	['eligibility_checked', 'Eligibility checked for Amara', 'Eligibility checked for the Client'],
	['eligibility_override', 'Coverage for Amara confirmed another way', 'Coverage for the Client confirmed another way'],
	['employment_type_changed','Employment type changed for Amara', 'Employment type changed for a Staff member'],
	['engagement_completed', 'Care for Amara ended', 'Care for the Client ended'],
	['engagement_created', 'Care for Amara started', 'Care for the Client started'],
	['engagement_reopened', 'Care for Amara reopened', 'Care for the Client reopened'],
	['enrollment_task_assigned', 'Task from the clearinghouse assigned', 'Task from the clearinghouse assigned'],
	['enrollment_task_closed', 'Task from the clearinghouse closed', 'Task from the clearinghouse closed'],
	['enrollment_task_uploaded', 'Signed form for an enrollment task uploaded', 'Signed form for an enrollment task uploaded'],
	['erased', 'Client record erased', 'Client record erased'],
	['erasure_finished', 'Held records deleted', 'Held records deleted'],
	['founding_grant_issued', 'Founding member credits given', 'Founding member credits given'],
	['invoice_medicaid_override', 'Invoice for Amara allowed as a service Medicaid does not cover', 'Invoice for the Client allowed as a service Medicaid does not cover'],
	['invoice_notice_sent','Email to Amara about an Invoice', 'Email to the Client about an Invoice'],
	['invoice_paid', 'Invoice for Amara paid', 'Invoice for the Client paid'],
	['invoice_payment_failed', 'Payment from Amara did not go through', 'Payment from the Client did not go through'],
	['invoice_payment_processing', 'Payment from Amara on its way', 'Payment from the Client on its way'],
	['invoice_raised', 'Invoice created for Amara', 'Invoice created for the Client'],
	['invoice_voided', 'Invoice for Amara voided', 'Invoice for the Client voided'],
	['invoice_written_off', 'Invoice for Amara written off', 'Invoice for the Client written off'],
	['invoices_exported', 'Invoices downloaded', 'Invoices downloaded'],
	['joined', 'Amara joined the Practice', 'A Staff member joined the Practice'],
	['kind_changed', 'Type of care changed for Amara', 'Type of care changed for the Client'],
	['merged', 'Record for Amara joined with another record', 'Record for the Client joined with another record'],
	['mfa_required_disabled', 'Two-factor authentication no longer a must for all Staff', 'Two-factor authentication no longer a must for all Staff'],
	['mfa_required_enabled', 'Two-factor authentication made a must for all Staff', 'Two-factor authentication made a must for all Staff'],
	['note_added', "Note added to Amara's record", "Note added to the Client's record"],
	['note_changed', "Note on Amara's record changed", "Note on the Client's record changed"],
	['note_removed', "Note removed from Amara's record", "Note removed from the Client's record"],
	['offer_accepted',"Offer for Amara's care accepted", "Offer for the Client's care accepted"],
	['offer_declined', "Offer for Amara's care declined", "Offer for the Client's care declined"],
	['offer_sent', "Offer sent for Amara's care", "Offer sent for the Client's care"],
	['offer_superseded', "Offer for Amara's care replaced by a newer one", "Offer for the Client's care replaced by a newer one"],
	['offer_withdrawn', "Offer for Amara's care withdrawn", "Offer for the Client's care withdrawn"],
	['on_call_narrowing_changed', 'Doulas on call for Amara changed', 'Doulas on call for the Client changed'],
	['on_call_rule_changed', 'On-call rule for Amara changed', 'On-call rule for the Client changed'],
	['payer_changed', 'Payer changed for Amara', 'Payer changed for the Client'],
	['payer_ended', 'Payer ended for Amara', 'Payer ended for the Client'],
	['payer_enrollment_requested', 'Enrollment with a payer requested', 'Enrollment with a payer requested'],
	['payer_enrollment_status_changed', 'Enrollment with a payer moved to a new status', 'Enrollment with a payer moved to a new status'],
	['payer_recorded', 'Payer recorded for Amara', 'Payer recorded for the Client'],
	['payment_recorded', 'Payment from Amara recorded', 'Payment from the Client recorded'],
	['payment_refunded', 'Refund to Amara recorded', 'Refund to the Client recorded'],
	['payment_reversed', 'Payment from Amara removed', 'Payment from the Client removed'],
	['payment_terms_changed', 'Payment terms changed', 'Payment terms changed'],
	['portal_account_linked', "Care added to Amara's login", "Care added to the Client's login"],
	['portal_account_provisioned', 'Login created for Amara', 'Login created for the Client'],
	['portal_invite_refused', 'Invite refused: Amara signs in through another record', 'Invite refused: the Client signs in through another record'],
	['portal_invite_sent', 'Amara invited to sign in', 'The Client invited to sign in'],
	['portal_sessions_ended', 'Amara signed out of every device', 'The Client signed out of every device'],
	['portal_sign_in_address_changed', 'Sign-in email changed by Amara', 'Sign-in email changed by the Client'],
	['practice_billing_details_changed', 'Billing details changed', 'Billing details changed'],
	['practice_data_exported', 'Practice data downloaded', 'Practice data downloaded'],
	['practice_deletion_finalized', 'Practice deleted', 'Practice deleted'],
	['practice_deletion_requested', 'Practice set to be deleted', 'Practice set to be deleted'],
	['practice_deletion_restored', 'Practice deletion canceled', 'Practice deletion canceled'],
	['practice_name_changed', 'Practice name changed', 'Practice name changed'],
	['practice_on_call_changed', 'On-call rule changed', 'On-call rule changed'],
	['practice_rate_changed', 'Practice rates changed', 'Practice rates changed'],
	['practice_timezone_changed', 'Practice time zone changed', 'Practice time zone changed'],
	['program_enrollment_recorded', 'Program enrollment recorded for Amara', 'Program enrollment recorded for a Staff member'],
	['push_notifications_disabled', 'Notifications turned off by Amara', 'Notifications turned off by the Client'],
	['push_notifications_enabled', 'Notifications turned on by Amara', 'Notifications turned on by the Client'],
	['removed', 'Amara removed from the Practice', 'A Staff member removed from the Practice'],
	['request_link_turned_off', 'Request link switched off', 'Request link switched off'],
	['request_link_turned_on', 'Request link switched on', 'Request link switched on'],
	['roles_changed', 'Roles changed for Amara', 'Roles changed for a Staff member'],
	[
		'second_factor_cleared',
		'Two-factor authentication reset for Amara',
		'Two-factor authentication reset for a Staff member'
	],
	['second_factor_refused', 'Stopped until two-factor authentication is set up', 'Stopped until two-factor authentication is set up'],
	['sessions_ended', 'Amara signed out of every device', 'A Staff member signed out of every device'],
	['signing_consent_withdrawn', 'Clearinghouse signing consent withdrawn', 'Clearinghouse signing consent withdrawn'],
	['staff_invitation_resent', 'Invitation to join the Practice sent again', 'Invitation to join the Practice sent again'],
	['staff_invitation_revoked', 'Invitation to join the Practice revoked', 'Invitation to join the Practice revoked'],
	['staff_invited', 'Invitation to join the Practice sent', 'Invitation to join the Practice sent'],
	['stripe_connect_form_returned', 'Came back from the Stripe setup form', 'Came back from the Stripe setup form'],
	['stripe_connect_nudge_requested', 'Practice Owners asked to connect Stripe', 'Practice Owners asked to connect Stripe'],
	['superbill_downloaded', 'Superbill for Amara downloaded', 'Superbill for the Client downloaded'],
	['superbill_draft_deleted', 'Superbill draft for Amara deleted', 'Superbill draft for the Client deleted'],
	['superbill_draft_started', 'Superbill started for Amara', 'Superbill started for the Client'],
	['superbill_issued', 'Superbill issued for Amara', 'Superbill issued for the Client'],
	['superbill_voided', 'Superbill for Amara voided', 'Superbill for the Client voided'],
	['terms_accepted', 'Terms of Service and Privacy Policy agreed to', 'Terms of Service and Privacy Policy agreed to'],
	['updated', 'Client record for Amara updated', 'Client record for the Client updated'],
	['visit_logged', 'Visit added for Amara', 'Visit added for the Client'],
	['visit_notes_edited', 'Visit notes for Amara updated', 'Visit notes for the Client updated'],
	['visit_reassigned', 'Visit for Amara given to another doula', 'Visit for the Client given to another doula'],
	['visit_scheduled', 'Visit time for Amara updated', 'Visit time for the Client updated'],
	['visit_timing_recorded', 'Start time and length of a Visit for Amara recorded', 'Start time and length of a Visit for the Client recorded'],
	['welcome_credits_email_sent', 'Practice Owners emailed about the Welcome credits', 'Practice Owners emailed about the Welcome credits']
];

describe('staffActivityPhrase', () => {
	it.each(WORDING)('words %s with the name and without it', (action, named, unnamed) => {
		expect(staffActivityPhrase(action, 'Amara')).toBe(named);
		expect(staffActivityPhrase(action)).toBe(unnamed);
	});

	it('names both Doulas a reassignment moved the Visit between (#2672)', () => {
		expect(staffActivityPhrase('visit_reassigned', 'Amara', undefined, { from: 'Delia Marchetti', to: 'Priya Raman' })).toBe(
			'Visit for Amara reassigned from Delia Marchetti to Priya Raman'
		);
	});

	it('reads an empty name as no name', () => {
		expect(staffActivityPhrase('contract_sent', '')).toBe('Contract sent to the Client');
	});

	it('covers every phrased action in the table above', () => {
		expect(WORDING.map(([action]) => action)).toEqual(staffActivityPhrasedActions());
	});

	it('says nothing for an on-call rule change whose recorded sides are not rules', () => {
		const rule = { startRule: 'gestational_week', startWeek: 37, graceDays: 14 };
		expect(onCallRuleChangeWords({ before: 'week 37', after: rule })).toBeUndefined();
		expect(onCallRuleChangeWords({ before: rule, after: undefined })).toBeUndefined();
		expect(onCallRuleChangeWords({ before: { ...rule, startWeek: '37' }, after: rule })).toBeUndefined();
	});

	it('refuses an action it holds no words for, rather than printing it', () => {
		expect(() => staffActivityPhrase('some_new_action')).toThrow(
			'staffActivityPhrases: no Staff wording for activity action "some_new_action"'
		);
	});
});


describe('ownRecordPhrase (#3105)', () => {
	const CLIENT_RECORD_ACTIONS = new Set(['absorbed', 'created', 'merged', 'note_added', 'note_changed', 'note_removed', 'portal_sessions_ended', 'portal_sign_in_address_changed', 'updated']);

	it('names no Client in any phrase', () => {
		const naming = ownRecordPhrasedActions().filter((action) => /\bClient/.test(ownRecordPhrase(action, { move: { from: 'A', to: 'B' } })!));
		expect(naming).toEqual([]);
	});

	it('has words for every Engagement action that would otherwise say "the Client"', () => {
		const missing = staffActivityPhrasedActions().filter(
			(action) =>
				!CLIENT_RECORD_ACTIONS.has(action) &&
				action !== 'contract_voided_by_erasure' &&
				/the Client/.test(staffActivityPhrase(action)) &&
				ownRecordPhrase(action) === undefined
		);
		expect(missing).toEqual([]);
	});

	it('holds only actions the Staff table also phrases', () => {
		expect(ownRecordPhrasedActions().filter((action) => !staffActivityPhrasedActions().includes(action))).toEqual([]);
	});

	it("has nothing for an action that is not an Engagement's", () => {
		expect(ownRecordPhrase('created')).toBeUndefined();
	});
});
