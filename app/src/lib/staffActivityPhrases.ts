/**
 * What one activity row says to a Staff reader (#2006): what happened, in
 * the words a person would say, naming what it happened to.
 *
 * Before this, the staff ledger printed the write side's own action
 * string with its underscores taken out -- "Plan instance edited",
 * "Contract priced", "Created" -- and named no Client, so a Practice-wide
 * feed of a hundred rows could not say whose contract was sent. The brief
 * calls the activity ledger this product's one signature component, so
 * every action now has its own words here, the way the Client register
 * already has its own (`clientRegister.ts`, #708).
 *
 * The subject is named by `subjectName`, which the Practice-wide feed
 * resolves server-side: the Client's full name for an Engagement's or a
 * Client record's row (the preferred name, then the family name, so two
 * Clients called Sarah read apart -- #2095, the brief's Voice amendment
 * of 2026-10-26), the staff member's name for a Membership row. The Engagement page's own ledger sends no name -- every
 * row there is about the Client the page is already headed with -- so
 * each phrase falls back to the domain noun ("the Client", "a Staff
 * member"), the brief's Voice rule 2. A Practice's own rows name the
 * setting that changed and need no name.
 *
 * No phrase names the actor: the Who column already does. No phrase uses
 * a pronoun (Voice rule 1).
 *
 * `staffActivityPhrases.usage.spec.ts` reads the Go action vocabulary and
 * fails when an action has no phrase here, or a phrase outlives its
 * action -- the same guard `activityPhrases.usage.spec.ts` holds over the
 * Client register.
 */

/**
The two Doulas a reassignment moved a Visit between (#2672).
*/
export interface VisitMove {
	from: string;
	to: string;
}

type Phrase = (name: string | undefined, visit?: string, move?: VisitMove) => string;

/**
The Client a row is about, by name or by the domain noun.
*/
const client = (name: string | undefined): string => name ?? 'the Client';
/**
The same, possessive.
*/
const clients = (name: string | undefined): string => (name ? `${name}'s` : "the Client's");
/**
The staff member a Membership row is about.
*/
const member = (name: string | undefined): string => name ?? 'a Staff member';

/**
A Practice row's phrase: it names a setting, never a person.
*/
const fixed =
	(words: string): Phrase =>
	() =>
		words;

const STAFF_ACTIVITY_PHRASES: Record<string, Phrase> = {
	// The Engagement -- the care a Practice gives one Client.
	engagement_created: (name) => `Care for ${client(name)} started`,
	care_phase_changed: (name) => `Care phase changed for ${client(name)}`,
	engagement_completed: (name) => `Care for ${client(name)} ended`,
	engagement_reopened: (name) => `Care for ${client(name)} reopened`,
	kind_changed: (name) => `Type of care changed for ${client(name)}`,
	due_date_changed: (name) => `Due date changed for ${client(name)}`,
	birth_outcome_recorded: (name) => `Birth outcome recorded for ${client(name)}`,
	doula_attached: (name) => `Doula added to ${clients(name)} care`,
	doula_taken_off: (name) => `Doula taken off ${clients(name)} care`,

	// The Contract.
	contract_created: (name) => `Contract drafted for ${client(name)}`,
	contract_sent: (name) => `Contract sent to ${client(name)}`,
	contract_signed: (name) => `Contract signed by ${client(name)}`,
	contract_opened: (name) => `Contract opened by ${client(name)}`,
	contract_reminded: (name) => `Reminder to ${client(name)} about the Contract`,
	contract_voided: (name) => `Contract for ${client(name)} voided`,
	contract_voided_by_erasure: () => 'Contract voided because the Client was erased',
	contract_edited: (name) => `Contract for ${client(name)} changed`,
	contract_priced: (name) => `Price set on the Contract for ${client(name)}`,
	contract_amount_overridden: (name) => `Contract price for ${client(name)} changed by hand`,
	contract_amount_repriced: (name) => `Contract price for ${client(name)} changed to the new rate`,
	contract_void_requested: (name) => `Asked to void the Contract for ${client(name)}`,
	contract_void_declined: (name) => `Request to void the Contract for ${client(name)} declined`,

	// Visits and the Birth Plan.
	visit_logged: (name) => `Visit added for ${client(name)}`,
	visit_reassigned: (name, visit, move) =>
		move
			? `${visit ?? 'Visit'} for ${client(name)} reassigned from ${move.from} to ${move.to}`
			: `${visit ?? 'Visit'} for ${client(name)} given to another doula`,
	visit_scheduled: (name) => `Visit time for ${client(name)} updated`,
	visit_notes_edited: (name) => `Visit notes for ${client(name)} updated`,
	visit_timing_recorded: (name) => `Start time and length of a Visit for ${client(name)} recorded`,
	// One action per plan (#2066), so every reader names the plan.
	care_plan_started: (name) => `Care Plan for ${client(name)} started`,
	birth_plan_started: (name) => `Birth Plan for ${client(name)} started`,
	care_plan_edited: (name) => `Care Plan for ${client(name)} changed`,
	birth_plan_edited: (name) => `Birth Plan for ${client(name)} changed`,
	birth_plan_acknowledged: (name) => `Birth Plan marked as read by ${client(name)}`,

	// Offers of the work to a doula.
	offer_sent: (name) => `Offer sent for ${clients(name)} care`,
	offer_accepted: (name) => `Offer for ${clients(name)} care accepted`,
	offer_declined: (name) => `Offer for ${clients(name)} care declined`,
	offer_superseded: (name) => `Offer for ${clients(name)} care replaced by a newer one`,
	offer_withdrawn: (name) => `Offer for ${clients(name)} care withdrawn`,

	// Money.
	invoice_raised: (name) => `Invoice created for ${client(name)}`,
	invoice_medicaid_override: (name) => `Invoice for ${client(name)} allowed as a service Medicaid does not cover`,
	invoice_notice_sent: (name) => `Email to ${client(name)} about an Invoice`,
	invoice_paid: (name) => `Invoice for ${client(name)} paid`,
	invoice_payment_failed: (name) => `Payment from ${client(name)} did not go through`,
	// #2225: a bank payment takes days to clear, and the Invoice stays
	// open meanwhile. The detail line names the method.
	invoice_payment_processing: (name) => `Payment from ${client(name)} on its way`,
	payment_recorded: (name) => `Payment from ${client(name)} recorded`,
	payment_reversed: (name) => `Payment from ${client(name)} removed`,
	payment_refunded: (name) => `Refund to ${client(name)} recorded`,
	invoice_voided: (name) => `Invoice for ${client(name)} voided`,
	invoice_written_off: (name) => `Invoice for ${client(name)} written off`,
	// Stripe would not finalize the draft while it was being raised, so it
	// was voided and never sent.
	superbill_draft_started: (name) => `Superbill started for ${client(name)}`,
	superbill_draft_deleted: (name) => `Superbill draft for ${client(name)} deleted`,
	superbill_issued: (name) => `Superbill issued for ${client(name)}`,
	superbill_downloaded: (name) => `Superbill for ${client(name)} downloaded`,
	superbill_voided: (name) => `Superbill for ${client(name)} voided`,
	payer_recorded: (name) => `Payer recorded for ${client(name)}`,
	payer_changed: (name) => `Payer changed for ${client(name)}`,
	payer_ended: (name) => `Payer ended for ${client(name)}`,
	eligibility_checked: (name) => `Eligibility checked for ${client(name)}`,
	claim_drafted: (name) => `Claim drafted for ${client(name)}`,
	claim_draft_deleted: (name) => `Claim draft for ${client(name)} deleted`,
	birth_attestation_recorded: (name) => `Birth attestation recorded for ${client(name)}`,
	claim_submitted: (name) => `Claim for ${client(name)} sent`,
	eligibility_override: (name) => `Coverage for ${client(name)} confirmed another way`,
	claim_not_sent: (name) => `Claim for ${client(name)} not sent`,
	claim_send_failed: (name) => `Claim for ${client(name)} could not be sent`,
	claim_file_received: (name) => `Payer's answer received for the Claim for ${client(name)}`,
	claim_status_checked: (name) => `Claim for ${client(name)} checked with the payer`,
	claim_refiled: (name) => `Claim for ${client(name)} made ready to file again`,
	claim_corrected: (name) => `Claim for ${client(name)} opened to correct`,
	claim_line_changed: (name) => `A line of the Claim for ${client(name)} changed`,
	claim_correction_discarded: (name) => `Correction of the Claim for ${client(name)} dropped`,
	claim_voided: (name) => `Claim for ${client(name)} withdrawn`,
	// #2271: the row's Detail names the Doula; neither names the fee.
	contractor_fee_paid: (name) => `Doula paid for ${clients(name)} care`,
	contractor_fee_payment_reversed: (name) => `Doula payment for ${clients(name)} care removed`,

	// The Client's own login and notifications.
	portal_invite_sent: (name) => `${client(name)} invited to sign in`,
	portal_account_provisioned: (name) => `Login created for ${client(name)}`,
	portal_account_linked: (name) => `Care added to ${clients(name)} login`,
	// #2279, in the words Renata and Dee each chose.
	portal_invite_refused: (name) => `Invite refused: ${client(name)} signs in through another record`,
	push_notifications_enabled: (name) => `Notifications turned on by ${client(name)}`,
	push_notifications_disabled: (name) => `Notifications turned off by ${client(name)}`,

	// On call.
	coverage_gap_created: (name) => `Time a Doula cannot be reached recorded on ${clients(name)} care`,
	coverage_gap_updated: (name) => `Time a Doula cannot be reached changed on ${clients(name)} care`,
	coverage_gap_cleared: (name) => `Time a Doula cannot be reached cleared on ${clients(name)} care`,
	on_call_narrowing_changed: (name) => `Doulas on call for ${client(name)} changed`,
	on_call_rule_changed: (name) => `On-call rule for ${client(name)} changed`,

	// A Client record itself (client/events.go). An erased record's name
	// is gone by design (ADR-0027), so that phrase names none.
	created: (name) => `Client record created for ${client(name)}`,
	updated: (name) => `Client record for ${client(name)} updated`,
	merged: (name) => `Record for ${client(name)} joined with another record`,
	absorbed: (name) => `Duplicate record for ${client(name)} closed when two records were joined`,
	erased: fixed('Client record erased'),
	erasure_finished: fixed('Held records deleted'),
	consultation_request_received: fixed('New consultation request'),
	consultation_request_added: fixed('Consultation request added as a Client'),
	consultation_request_expired: fixed('Consultation request deleted after 90 days'),
	consultation_request_dismissed: fixed('Consultation request dismissed and its details deleted'),
	note_added: (name) => `Note added to ${clients(name)} record`,
	note_changed: (name) => `Note on ${clients(name)} record changed`,
	note_removed: (name) => `Note removed from ${clients(name)} record`,
	portal_sign_in_address_changed: (name) => `Sign-in email changed by ${client(name)}`,
	portal_sessions_ended: (name) => `${client(name)} signed out of every device`,

	// A Membership: one person's standing at the Practice.
	joined: (name) => `${member(name)} joined the Practice`,
	roles_changed: (name) => `Roles changed for ${member(name)}`,
	employment_type_changed: (name) => `Employment type changed for ${member(name)}`,
	removed: (name) => `${member(name)} removed from the Practice`,
	sessions_ended: (name) => `${member(name)} signed out of every device`,
	second_factor_cleared: (name) => `Two-factor authentication reset for ${member(name)}`,
	credentials_changed: (name) => `NPI or certification changed for ${member(name)}`,
	program_enrollment_recorded: (name) => `Program enrollment recorded for ${member(name)}`,
	certification_statement_recorded: (name) => `Certification Statement date recorded for ${member(name)}`,

	// The Practice's own settings.
	stripe_connect_form_returned: fixed('Came back from the Stripe setup form'),
	stripe_connect_nudge_requested: fixed('Practice Owners asked to connect Stripe'),
	payment_terms_changed: fixed('Payment terms changed'),
	billing_mode_changed: fixed('How the Practice takes payment changed'),
	practice_rate_changed: fixed('Practice rates changed'),
	practice_name_changed: fixed('Practice name changed'),
	practice_timezone_changed: fixed('Practice time zone changed'),
	practice_billing_details_changed: fixed('Billing details changed'),
	practice_on_call_changed: fixed('On-call rule changed'),
	practice_data_exported: fixed('Practice data downloaded'),
	invoices_exported: fixed('Invoices downloaded'),
	clients_exported: fixed('Clients downloaded'),
	contracts_exported: fixed('Contracts downloaded'),
	practice_deletion_requested: fixed('Practice set to be deleted'),
	practice_deletion_restored: fixed('Practice deletion canceled'),
	practice_deletion_finalized: fixed('Practice deleted'),
	terms_accepted: fixed('Terms of Service and Privacy Policy agreed to'),
	second_factor_refused: fixed('Stopped until two-factor authentication is set up'),
	mfa_required_enabled: fixed('Two-factor authentication made a must for all Staff'),
	mfa_required_disabled: fixed('Two-factor authentication no longer a must for all Staff'),
	welcome_credits_email_sent: fixed('Practice Owners emailed about the Welcome credits'),
	credits_refunded: fixed('Purchased Credits refunded'),
	founding_grant_issued: fixed('Founding member credits given'),
	// A Staff Invitation, recorded against the Practice: the row names
	// no address, so neither does the phrase. Accepting one is the
	// Membership's own `joined` row above.
	staff_invited: fixed('Invitation to join the Practice sent'),
	staff_invitation_resent: fixed('Invitation to join the Practice sent again'),
	staff_invitation_revoked: fixed('Invitation to join the Practice revoked'),
	request_link_turned_on: fixed('Request link switched on'),
	request_link_turned_off: fixed('Request link switched off'),
	baa_accepted: fixed('Business associate agreement accepted and clearinghouse signing consent given'),
	signing_consent_withdrawn: fixed('Clearinghouse signing consent withdrawn'),
	payer_enrollment_requested: fixed('Enrollment with a payer requested'),
	payer_enrollment_status_changed: fixed('Enrollment with a payer moved to a new status'),
	enrollment_task_assigned: fixed('Task from the clearinghouse assigned'),
	enrollment_task_uploaded: fixed('Signed form for an enrollment task uploaded'),
	enrollment_task_closed: fixed('Task from the clearinghouse closed')
};

/**
What an Engagement record's own log may say about the row: the Visit it moved, the two Doulas, and the booking of a Visit that was added.
*/
export interface OwnRecordContext {
	visit?: string;
	move?: VisitMove;
	booking?: string;
}

/**
The words on the Engagement record's own log (#3105). The page is headed with its Client, so no phrase names her; every other ledger spans Clients and keeps `STAFF_ACTIVITY_PHRASES`.
*/
const OWN_RECORD_PHRASES: Record<string, (context: OwnRecordContext) => string> = {
	engagement_created: fixedOwn('Care started'),
	care_phase_changed: fixedOwn('Care phase changed'),
	engagement_completed: fixedOwn('Care ended'),
	engagement_reopened: fixedOwn('Care reopened'),
	kind_changed: fixedOwn('Type of care changed'),
	due_date_changed: fixedOwn('Due date changed'),
	birth_outcome_recorded: fixedOwn('Birth outcome recorded'),
	doula_attached: fixedOwn('Doula added'),
	doula_taken_off: fixedOwn('Doula taken off'),

	contract_created: fixedOwn('Contract drafted'),
	contract_sent: fixedOwn('Contract sent'),
	contract_signed: fixedOwn('Contract signed'),
	contract_opened: fixedOwn('Contract opened'),
	contract_reminded: fixedOwn('Reminder sent about the Contract'),
	contract_voided: fixedOwn('Contract voided'),
	contract_edited: fixedOwn('Contract changed'),
	contract_priced: fixedOwn('Price set on the Contract'),
	contract_amount_overridden: fixedOwn('Contract price changed by hand'),
	contract_amount_repriced: fixedOwn('Contract price changed to the new rate'),
	contract_void_requested: fixedOwn('Asked to void the Contract'),
	contract_void_declined: fixedOwn('Request to void the Contract declined'),

	visit_logged: ({ booking }) => (booking ? `Visit added ${booking}` : 'Visit added'),
	visit_reassigned: ({ visit, move }) =>
		move ? `${visit ?? 'Visit'} reassigned from ${move.from} to ${move.to}` : `${visit ?? 'Visit'} given to another Doula`,
	visit_scheduled: fixedOwn('Visit time updated'),
	visit_notes_edited: fixedOwn('Visit notes updated'),
	visit_timing_recorded: fixedOwn('Start time and length of a Visit recorded'),
	care_plan_started: fixedOwn('Care Plan started'),
	birth_plan_started: fixedOwn('Birth Plan started'),
	care_plan_edited: fixedOwn('Care Plan changed'),
	birth_plan_edited: fixedOwn('Birth Plan changed'),
	birth_plan_acknowledged: fixedOwn('Birth Plan marked as read'),

	offer_sent: fixedOwn('Offer sent'),
	offer_accepted: fixedOwn('Offer accepted'),
	offer_declined: fixedOwn('Offer declined'),
	offer_superseded: fixedOwn('Offer replaced by a newer one'),
	offer_withdrawn: fixedOwn('Offer withdrawn'),

	invoice_raised: fixedOwn('Invoice created'),
	invoice_medicaid_override: fixedOwn('Invoice allowed as a service Medicaid does not cover'),
	invoice_notice_sent: fixedOwn('Email sent about an Invoice'),
	invoice_paid: fixedOwn('Invoice paid'),
	invoice_payment_failed: fixedOwn('Payment did not go through'),
	invoice_payment_processing: fixedOwn('Payment on its way'),
	payment_recorded: fixedOwn('Payment recorded'),
	payment_reversed: fixedOwn('Payment removed'),
	payment_refunded: fixedOwn('Refund recorded'),
	invoice_voided: fixedOwn('Invoice voided'),
	invoice_written_off: fixedOwn('Invoice written off'),
	superbill_draft_started: fixedOwn('Superbill started'),
	superbill_draft_deleted: fixedOwn('Superbill draft deleted'),
	superbill_issued: fixedOwn('Superbill issued'),
	superbill_downloaded: fixedOwn('Superbill downloaded'),
	superbill_voided: fixedOwn('Superbill voided'),
	payer_recorded: fixedOwn('Payer recorded'),
	payer_changed: fixedOwn('Payer changed'),
	payer_ended: fixedOwn('Payer ended'),
	eligibility_checked: fixedOwn('Eligibility checked'),
	claim_drafted: fixedOwn('Claim drafted'),
	claim_draft_deleted: fixedOwn('Claim draft deleted'),
	birth_attestation_recorded: fixedOwn('Birth attestation recorded'),
	claim_submitted: fixedOwn('Claim sent'),
	eligibility_override: fixedOwn('Coverage confirmed another way'),
	claim_not_sent: fixedOwn('Claim not sent'),
	claim_send_failed: fixedOwn('Claim could not be sent'),
	claim_file_received: fixedOwn("Payer's answer received for the Claim"),
	claim_status_checked: fixedOwn('Claim checked with the payer'),
	claim_refiled: fixedOwn('Claim made ready to file again'),
	claim_corrected: fixedOwn('Claim opened to correct'),
	claim_line_changed: fixedOwn('A line of the Claim changed'),
	claim_correction_discarded: fixedOwn('Correction of the Claim dropped'),
	claim_voided: fixedOwn('Claim withdrawn'),
	contractor_fee_paid: fixedOwn('Doula paid'),
	contractor_fee_payment_reversed: fixedOwn('Doula payment removed'),

	portal_invite_sent: fixedOwn('Invite to sign in sent'),
	portal_account_provisioned: fixedOwn('Login created'),
	portal_account_linked: fixedOwn('Care added to the login'),
	portal_invite_refused: fixedOwn('Invite refused: another record already has this sign-in'),
	push_notifications_enabled: fixedOwn('Notifications turned on'),
	push_notifications_disabled: fixedOwn('Notifications turned off'),

	coverage_gap_created: fixedOwn('Time a Doula cannot be reached recorded'),
	coverage_gap_updated: fixedOwn('Time a Doula cannot be reached changed'),
	coverage_gap_cleared: fixedOwn('Time a Doula cannot be reached cleared'),
	on_call_narrowing_changed: fixedOwn('Doulas on call changed'),
	on_call_rule_changed: fixedOwn('On-call rule changed')
};

function fixedOwn(words: string): (context: OwnRecordContext) => string {
	return () => words;
}

/**
The Engagement record's own words for a row, or `undefined` for an action that is not one of an Engagement's.
*/
export function ownRecordPhrase(action: string, context: OwnRecordContext = {}): string | undefined {
	return OWN_RECORD_PHRASES[action]?.(context);
}

/**
The table's own keys, for the usage spec alone.
*/
export function ownRecordPhrasedActions(): string[] {
	return Object.keys(OWN_RECORD_PHRASES).toSorted((a, b) => a.localeCompare(b));
}

/**
The first letter up, for a phrase that opens on "the Client".
*/
function sentenceCase(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The words for one row. Throws on an action this table does not hold,
 * the way `clientActivityPhrase` does, rather than printing the raw
 * action: the usage spec is what keeps that from reaching a screen.
 */
export function staffActivityPhrase(action: string, subjectName?: string, visit?: string, move?: VisitMove): string {
	const phrase = STAFF_ACTIVITY_PHRASES[action];
	if (!phrase) throw new Error(`staffActivityPhrases: no Staff wording for activity action "${action}"`); // voice:ignore: a developer-facing error, never rendered
	return sentenceCase(phrase(subjectName || undefined, visit, move));
}

interface OnCallRuleSide {
	startRule: string;
	startWeek: number;
	graceDays: number;
}

function onCallRuleSide(value: unknown): OnCallRuleSide | undefined {
	if (typeof value !== 'object' || value === null) return undefined;
	const { startRule, startWeek, graceDays } = value as Record<string, unknown>;
	if (typeof startRule !== 'string' || typeof startWeek !== 'number' || typeof graceDays !== 'number') return undefined;
	return { startRule, startWeek, graceDays };
}

const GRACE_WORDS = (before: number, after: number) =>
	`on call now runs ${after} ${after === 1 ? 'day' : 'days'} past the due date, not ${before}`;

/**
 * The sentence for a change to the Practice's on-call rule, from the
 * `before` and `after` the BFF recorded. `undefined` when the diff does not
 * carry both sides or nothing a reader can see differs, so the row keeps its
 * fixed words.
 */
export function onCallRuleChangeWords(diff: Record<string, unknown> | undefined): string | undefined {
	const before = onCallRuleSide(diff?.before);
	const after = onCallRuleSide(diff?.after);
	if (!before || !after) return undefined;
	const isWeekRule = after.startRule === 'gestational_week';
	let start: string | undefined;
	if (before.startRule !== after.startRule) {
		start = isWeekRule ? `to start at week ${after.startWeek} of pregnancy` : 'to start on the day a Doula takes the birth';
	} else if (isWeekRule && before.startWeek !== after.startWeek) {
		start = `from week ${before.startWeek} to week ${after.startWeek}`;
	}
	const isGraceChanged = before.graceDays !== after.graceDays;
	const grace = isGraceChanged ? GRACE_WORDS(before.graceDays, after.graceDays) : undefined;
	if (start && grace) return `On-call rule changed ${start}, and ${grace}.`;
	if (start) return `On-call rule changed ${start}.`;
	if (grace) return `On-call rule changed: ${grace}.`;
	return undefined;
}

/**
The table's own keys, sorted, for the usage spec alone.
*/
export function staffActivityPhrasedActions(): string[] {
	return Object.keys(STAFF_ACTIVITY_PHRASES).toSorted((a, b) => a.localeCompare(b));
}
