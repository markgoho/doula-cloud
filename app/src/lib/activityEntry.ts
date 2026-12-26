/**
 * What one activity entry shows a Staff reader (#3624): a short title, the
 * thing it is about, its value as a fact or as old and new, and who and
 * when, under it. Never a sentence. The title opens what the server says
 * it opens (`opens`, #3623), and nothing when the server sends nothing, so
 * no entry leads to a refusal.
 */

import { coveredWords, workedWords, type CoveredVisit } from './invoiceHours.js';
import { addedCareWords } from './addedHours.js';
import type { IconName } from './components/atoms/Icon/manifest.js';
import type { Fetcher } from './fetcher.js';
import type { CursorPage } from './paginatedList.svelte.js';
import type { ActivityEntry, ActivityOpens } from './activityLedger.js';
import type { ActivityAction, ActivityGroup } from './bff.generated.js';

import { activityIcon } from './activityLedger.js';
import { assistantName, suggestionTargetLabel } from './assistants.js';
import { actorWords } from './actorWords.js';
import { severalOf } from './severalOf.js';
import { readRoute, routePath } from './bffRoute.js';
import { refusalError } from './formErrors.js';
import { clientsExportedDetail } from './clientExport.js';
import { contractsExportedDetail } from './contractExport.js';
import { invoicesExportedDetail } from './invoiceExport.js';
import { DISMISSAL_REASONS } from './consultationRequest.js';
import { formatPhoneNumber } from './contactDetails.js';
import { formatActivityClock, formatActivityDay, formatCalendarDayThisYear, formatInstantThisYear, formatSavedAt } from './dates.js';
import { engagementStatusText, visitPlaceLabel, visitTypeLabel } from './engagementDetail.js';
import { kindLabel } from './engagementRequest.js';
import { hoursKindLabel } from './hours.js';
import { hoursWords } from './rates.js';
import { formatAmount } from './invoice.js';
import { listWords, storedWords } from './onCallDays.js';
import { weeksWords } from './careLength.js';
import { changeoverWords, onCallStartWords, type OnCallStart } from './onCallRule.js';
import { employmentTypeLabel, roleLabel } from './roles.js';

/**
 * The reasons an entry gives that nobody picked from a list: a withdrawal by a
 * login deletion (#4290), and a name and email that changed together.
 */
const OTHER_REASONS = [
	{ value: 'login_deleted', label: 'Account deleted' },
	{ value: 'name_and_email_changed', label: 'Name and email changed' }
];

/**
The title of every action a write site records: what happened, in a person's words, naming nobody.
*/
const TITLES = {
	engagement_created: 'Care added',
	care_phase_changed: 'Care started',
	engagement_completed: 'Care ended',
	engagement_reopened: 'Care reopened',
	kind_changed: 'Type of care changed',
	due_date_changed: 'Due date changed',
	care_length_changed: 'Length of care changed',
	birth_outcome_recorded: 'Birth recorded',
	doula_attached: 'Doula added',
	doula_taken_off: 'Doula removed',
	doula_cant_do: "Can't do this one",
	doula_cant_do_taken_back: "Can't do, taken back",
	doula_kept_on: 'Doula kept on',

	contract_created: 'Contract drafted',
	contract_sent: 'Contract sent',
	contract_signed: 'Contract signed',
	contract_opened: 'Contract opened',
	contract_reminded: 'Contract reminder sent',
	contract_taken_back: 'Contract taken back',
	contract_voided: 'Contract voided',
	contract_voided_by_erasure: 'Contract voided on erasure',
	contract_edited: 'Contract changed',
	contract_hours_changed: 'Contract hours changed',
	contract_hours_added: 'Added care sent',
	contract_hours_withdrawn: 'Added care withdrawn',
	contract_hours_agreed: 'Added care agreed',
	contract_priced: 'Contract price set',
	contract_amount_overridden: 'Contract price changed',
	contract_amount_repriced: 'Contract price matched to rates',
	contract_void_requested: 'Void asked for',
	contract_void_declined: 'Void declined',

	visit_logged: 'Visit added',
	visit_reassigned: 'Visit given to another doula',
	visit_scheduled: 'Visit moved',
	visit_notes_edited: 'Visit notes changed',
	visit_timing_recorded: 'Visit length recorded',
	visit_type_set: 'Visit type changed',
	visit_hours_kind_set: 'Visit hours changed',
	visit_place_set: 'Visit place changed',
	handoff_note_added: 'Handoff note added',

	visit_list_item_added: 'Visit list item added',
	visit_list_item_changed: 'Visit list item changed',
	visit_list_item_removed: 'Visit list item removed',
	visit_list_item_done: 'Visit list item done',

	support_person_invited: 'Care invite sent',
	support_person_joined: 'Care invite accepted',
	support_person_messages_shared: 'Messages shared',
	support_person_messages_stopped: 'Messages no longer shared',
	support_person_removed: 'Care no longer shared',

	visit_requested: 'Visit requested',
	visit_request_changed: 'Visit request changed',
	visit_request_canceled: 'Visit request canceled',
	visit_request_answered: 'Visit request answered',
	visit_request_closed: 'Visit request closed',

	care_plan_started: 'Care Plan started',
	birth_plan_started: 'Birth Plan started',
	care_plan_edited: 'Care Plan changed',
	birth_plan_edited: 'Birth Plan changed',
	birth_plan_acknowledged: 'Birth Plan read',

	offer_sent: 'Offer sent',
	offer_accepted: 'Offer accepted',
	offer_declined: 'Offer declined',
	offer_superseded: 'Offer replaced',
	offer_withdrawn: 'Offer withdrawn',
	offer_available: 'Doula available',
	offer_no_longer_available: 'Doula no longer available',
	offer_booked: 'Doula booked',
	offer_shown_to_family: 'Doula shown to the family',
	offer_hidden_from_family: 'Doula hidden from the family',
	family_met_doula: 'Family met a Doula',
	family_pick_new_day: 'Family has a new day',
	doula_picked: 'Doula picked by the family',

	invoice_raised: 'Invoice sent',
	invoice_medicaid_override: 'Medicaid check overridden',
	invoice_notice_sent: 'Invoice email sent',
	invoice_reminded: 'Invoice reminder sent',
	invoice_reminders_set: 'Invoice reminders changed',
	invoice_reminders_stopped: 'Invoice reminders stopped',
	invoice_paid: 'Invoice paid',
	invoice_pdf_downloaded: 'Invoice PDF downloaded',
	invoice_receipt_downloaded: 'Payment receipt downloaded',
	invoice_payment_failed: 'Payment failed',
	invoice_payment_processing: 'Payment on its way',
	payment_recorded: 'Payment recorded',
	payment_reversed: 'Payment reversed',
	payment_refunded: 'Refund recorded',
	payment_refund_failed: 'Refund failed',
	invoice_voided: 'Invoice voided',
	invoice_written_off: 'Invoice written off',

	superbill_draft_started: 'Superbill started',
	superbill_draft_deleted: 'Superbill draft deleted',
	superbill_issued: 'Superbill issued',
	superbill_downloaded: 'Superbill downloaded',
	superbill_voided: 'Superbill voided',
	payer_recorded: 'Payer added',
	payer_changed: 'Payer changed',
	payer_ended: 'Payer ended',
	eligibility_checked: 'Eligibility checked',
	claim_drafted: 'Claim drafted',
	claim_draft_deleted: 'Claim draft deleted',
	birth_attestation_recorded: 'Birth attestation recorded',
	claim_submitted: 'Claim sent',
	eligibility_override: 'Coverage confirmed by hand',
	remittance_override: 'Claim sent without payment details',
	delay_reason_given: 'Late Claim reason given',
	claim_mailed: 'Claim mailed on paper',
	claim_mailing_corrected: 'Claim mailing corrected',
	review_cause_stated: 'Late review cause given',
	claim_exception_stated: 'Video or phone reason given',
	claim_not_sent: 'Claim not sent',
	claim_send_failed: 'Claim failed to send',
	claim_send_arrived: 'Failed send had gone through',
	claim_file_received: 'Payer answered',
	claim_status_checked: 'Claim checked',
	claim_payer_answer_recorded: 'Payer answered by phone',
	claim_paper_answer_recorded: 'Payer answer entered from paper',
	claim_review_asked: 'Claim review asked for',
	claim_review_answered: 'Claim review answered',
	claim_refiled: 'Claim ready to file again',
	claim_corrected: 'Claim opened to correct',
	claim_line_changed: 'Claim line changed',
	claim_correction_discarded: 'Claim correction dropped',
	claim_voided: 'Claim withdrawn',
	claim_payer_changed: 'Visits moved to another Payer',
	claim_visits_removed: 'Visits removed from a Claim',

	contractor_fee_paid: 'Doula paid',
	contractor_fee_payment_reversed: 'Doula payment removed',

	portal_invite_sent: 'Invited to sign in',
	portal_account_provisioned: 'Client Account created',
	portal_account_linked: 'Care added to Client Account',
	portal_invite_refused: 'Invite refused',
	portal_access_ended: 'Portal access ended',
	push_notifications_enabled: 'Notifications on',
	push_notifications_disabled: 'Notifications off',

	coverage_gap_created: 'Time away added',
	coverage_gap_updated: 'Time away changed',
	coverage_gap_cleared: 'Time away removed',
	on_call_narrowing_changed: 'Doulas on call changed',
	on_call_rule_changed: 'On-call start changed',

	created: 'Client added',
	updated: 'Details changed',
	merged: 'Records joined',
	absorbed: 'Closed as a duplicate',
	erased: 'Data erased',
	erasure_finished: 'Held records deleted',
	erasure_notice_given: 'Client told about held records',
	note_added: 'Note added',
	note_changed: 'Note changed',
	note_removed: 'Note removed',
	telehealth_consent_recorded: 'Telehealth consent added',
	written_recommendation_recorded: 'Written recommendation added',
	portal_sign_in_address_changed: 'Sign-in address changed',
	portal_sessions_ended: 'Signed out of every device',

	consultation_request_received: 'Consultation request',
	consultation_request_added: 'Consultation request added',
	consultation_request_dismissed: 'Consultation request dismissed',
	consultation_request_expired: 'Consultation request expired',
	consultation_request_replied: 'Consultation request replied',
	consultation_request_reply_undone: 'Consultation request replied mark removed',

	joined: 'Joined',
	color_changed: 'Color changed',
	roles_changed: 'Roles changed',
	employment_type_changed: 'Employment type changed',
	removed: 'Left the Practice',
	sessions_ended: 'Signed out of every device',
	second_factor_cleared: 'Two-factor authentication reset',
	credentials_changed: 'NPI or certification changed',
	program_enrollment_recorded: 'Program enrollment recorded',
	certification_statement_recorded: 'Certification Statement recorded',
	certification_statement_removed: 'Certification Statement removed',
	picture_added: 'Picture added',
	picture_changed: 'Picture changed',
	picture_removed: 'Picture removed',
	phone_added: 'Phone number added',
	phone_changed: 'Phone number changed',
	phone_removed: 'Phone number removed',

	stripe_connect_form_returned: 'Back from Stripe setup',
	stripe_connect_nudge_requested: 'Owners asked to connect Stripe',
	payment_terms_changed: 'Payment terms changed',
	billing_mode_changed: 'Payment setup changed',
	practice_rate_changed: 'Rate changed',
	practice_name_changed: 'Practice name changed',
	practice_website_changed: 'Website changed',
	practice_timezone_changed: 'Time zone changed',
	practice_billing_details_changed: 'Billing details changed',
	practice_claim_charges_changed: 'Claim charges changed',
	practice_on_call_changed: 'On-call rule changed',
	practice_contract_terms_changed: 'Contract terms changed',
	care_plan_questions_changed: 'Care Plan questions changed',
	birth_plan_questions_changed: 'Birth Plan questions changed',
	practice_questions_changed: 'Practice questions changed',
	practice_urgent_calls_changed: 'Number for urgent calls changed',
	practice_care_length_changed: 'Usual length of care changed',
	practice_data_exported: 'Practice data downloaded',
	invoices_exported: 'Invoices downloaded',
	clients_exported: 'Clients downloaded',
	contracts_exported: 'Contracts downloaded',
	practice_deletion_requested: 'Practice set to be deleted',
	practice_deletion_restored: 'Practice deletion canceled',
	practice_deletion_finalized: 'Practice deleted',
	terms_accepted: 'Terms accepted',
	second_factor_refused: 'Stopped for two-factor authentication',
	mfa_required_enabled: 'Two-factor authentication required',
	mfa_required_disabled: 'Two-factor authentication optional',
	welcome_credits_email_sent: 'Welcome credits email sent',
	credits_refunded: 'Credits refunded',
	credit_dispute_opened: 'Credit purchase disputed',
	credit_dispute_won: 'Dispute won',
	credit_dispute_lost: 'Dispute lost',
	founding_grant_issued: 'Founding credits given',
	staff_invited: 'Staff invited',
	staff_invitation_resent: 'Invitation sent again',
	staff_invitation_changed: 'Invitation changed',
	staff_invitation_revoked: 'Invitation revoked',
	request_link_turned_on: 'Request link on',
	request_link_turned_off: 'Request link off',
	assistant_connected: 'AI assistant connected',
	assistant_disconnected: 'AI assistant disconnected',
	assistants_turned_off: 'AI assistants turned off',
	assistants_turned_on: 'AI assistants turned on',
	assistant_suggested: 'Wording suggested',
	assistant_suggestion_discarded: 'Suggested wording discarded',
	baa_accepted: 'Business associate agreement accepted',
	signing_consent_withdrawn: 'Signing consent withdrawn',
	signing_consent_withdrawal_sent: 'Stedi told of consent withdrawal',
	signing_consent_return_sent: 'Stedi told of renewed consent',
	payer_enrollment_requested: 'Payer enrollment asked for',
	payer_enrollment_status_changed: 'Payer enrollment status changed',
	enrollment_task_assigned: 'Enrollment task assigned',
	enrollment_task_uploaded: 'Enrollment form uploaded',
	enrollment_task_closed: 'Enrollment task closed',
	npi_checked: 'NPI checked in the registry',
	npi_check_accepted: 'NPI kept after the check',
	group_certification_statement_recorded: "Group's Certification Statement recorded",
	group_certification_statement_removed: "Group's Certification Statement removed"
} satisfies Record<ActivityAction, string>;

const TITLE_OF: Partial<Record<string, string>> = TITLES;

/**
 * Every action the table words, sorted, for the usage spec and the PR's list.
 * @knipignore the usage spec enumerates the table through it
 */
export function titledActions(): string[] {
	return Object.keys(TITLES).toSorted((a, b) => a.localeCompare(b));
}

/**
The title for an action alone, or the action humanized for one this build has not met.
*/
export function actionTitle(action: string): string {
	return TITLE_OF[action] ?? `${action.charAt(0).toUpperCase()}${action.slice(1).replaceAll('_', ' ')}`;
}

/**
A value an entry carries, by its kind, which decides how it is drawn: `fact` is a short fact (an amount, a
day, a name, a choice from a list), `typed` is words a person typed, and `was` and `now` are a short fact
that changed.
*/
export type ActivityValue = { fact: string } | { typed: string } | { was: string; now: string };

/**
One entry as a screen draws it.
*/
export interface ActivityEntryView {
	id: string;
	at: string;
	icon: IconName;
	title: string;
	/**
	Where the title goes; absent when the entry opens nothing for this reader, or opens the page it is on.
	*/
	href?: string;
	/**
	The Client, Staff member or piece of care it is about, after the title.
	*/
	subject?: string;
	value?: ActivityValue;
	/**
	Who and when, together: "Priya Raman, 9:40am".
	*/
	meta: string;
	isSmall: boolean;
	isAlarm: boolean;
	/**
	Every item the title counted and did not name, each list closed under the entry.
	*/
	lists?: readonly ActivityList[];
}

export interface ActivityList {
	summary: string;
	items: readonly string[];
}

/**
What the page the entries are on already is, so an entry that would open it opens nothing.
*/
export interface ActivityHere {
	practiceId: string;
	clientId?: string;
	engagementId?: string;
}

const SETTINGS_SECTIONS: Record<string, string> = {
	agreement: 'billing-setup',
	'billing-setup': 'billing-setup',
	care_plan: 'plan-templates',
	birth_plan: 'plan-templates?plan=birth_plan'
};

/**
The address an entry opens, built from the target the server sent.
*/
export function opensHref(opens: ActivityOpens, practiceId: string): string | undefined {
	const practice = `/practices/${practiceId}`;
	const care = `${practice}/engagements/${opens.engagementId ?? ''}`;
	switch (opens.kind) {
		case 'engagement': {
			return care;
		}
		case 'contract': {
			return `${care}#contract-${opens.contractId ?? ''}`;
		}
		case 'invoice': {
			return `${care}#invoice-${opens.invoiceId ?? ''}`;
		}
		case 'visit': {
			return `${care}#visit-${opens.visitId ?? ''}`;
		}
		case 'offers': {
			return `${care}#offers`;
		}
		case 'doula_fees': {
			return `${care}#doula-fees`;
		}
		case 'care_plan': {
			return `${care}#care-plan`;
		}
		case 'birth_plan': {
			return `${care}#birth-plan`;
		}
		case 'superbill': {
			return `${care}/superbills/${opens.superbillId ?? ''}`;
		}
		case 'claim': {
			return `${care}/claims/${opens.claimId ?? ''}`;
		}
		case 'client': {
			return `${practice}/clients/${opens.clientId ?? ''}`;
		}
		case 'consultation_request': {
			return `${practice}/consultation-requests/${opens.requestId ?? ''}`;
		}
		case 'staff': {
			return `${practice}/staff/${opens.staffId ?? ''}`;
		}
		case 'settings': {
			const section = opens.section ?? '';
			return `${practice}/settings/${SETTINGS_SECTIONS[section] ?? section}`;
		}
		default: {
			return undefined;
		}
	}
}

function isHere(opens: ActivityOpens, here: ActivityHere): boolean {
	if (opens.kind === 'engagement') return opens.engagementId === here.engagementId;
	if (opens.kind === 'client') return opens.clientId === here.clientId;
	return false;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
const cents = (value: unknown): string | undefined => (typeof value === 'number' ? formatAmount(value) : undefined);

const PAID_BY: Record<string, string> = {
	card: 'by card',
	us_bank_account: 'by bank',
	check: 'by check',
	bank_transfer: 'by bank transfer',
	cash: 'in cash'
};

/**
The Visits an Invoice covers, each with its day and hours (#4285).
*/
function coveredVisits(value: unknown, zone: string): string | undefined {
	const visits = (Array.isArray(value) ? value : []) as (CoveredVisit & { day?: string })[];
	if (visits.length === 0) return undefined;
	const each = visits.map(({ day, minutes, kind }) => `${day ? formatCalendarDayThisYear(day, zone) : 'No date'}, ${workedWords(minutes, kind)}`);
	return `${coveredWords(visits)}: ${each.join('; ')}`;
}

function amountValue(values: Record<string, unknown>, zone: string): string | undefined {
	const amount = (cents(values.amountCents) ?? cents(values.amountCentsAfter) ?? cents(values.totalCents))?.replace(/^-/, '');
	const due = text(values.dueOn);
	const how = PAID_BY[text(values.paymentMethodType) ?? text(values.method) ?? ''];
	const hoursTotal = cents(values.hoursCents);
	const covered = [hoursTotal && hoursTotal !== amount && `hours came to ${hoursTotal}`, coveredVisits(values.visits, zone)];
	const schedule = typeof values.part === 'number' && typeof values.parts === 'number' && `payment schedule, ${values.part} of ${values.parts}`;
	const reminders = REMINDERS[text(values.reminders) ?? ''];
	const where = values.origin === 'stripe_dashboard' && "in this Practice's Stripe account";
	const parts = [amount, due && `due ${formatCalendarDayThisYear(due, zone)}`, ...covered, schedule, reminders && `reminders ${reminders}`, how, where].filter(Boolean);
	return parts.length > 0 ? parts.join(', ') : undefined;
}

type Side = (value: unknown, zone: string) => string | undefined;

const CHANGES: readonly (readonly [key: string, side: Side])[] = [
	['status', (value) => text(value) && engagementStatusText(value as string)],
	['kind', (value) => text(value) && kindLabel(value as string)],
	['dueDate', (value, zone) => text(value) && formatCalendarDayThisYear(value as string, zone)],
	['visitType', (value) => text(value) && visitTypeLabel(value as string)],
	['place', (value) => text(value) && visitPlaceLabel(value as string)],
	['hoursKind', (value) => text(value) && hoursKindLabel(value as string)],
	['amountCents', (value) => cents(value)],
	['reminders', (value) => text(value) && REMINDERS[value as string]],
	['netDays', (value) => (typeof value === 'number' ? `${value} ${value === 1 ? 'day' : 'days'}` : undefined)],
	['name', (value) => text(value)],
	['timezone', (value) => text(value)]
];

const CARE_STARTED_BY: Record<string, string> = {
	visit_logged: 'Visit added',
	visit_scheduled: 'Visit booked'
};

/**
What moved an Engagement from Intake to Active by itself: the Visit write and the Visit's day (#3756).
*/
function careCause(action: string, values: Record<string, unknown>, zone: string): string | undefined {
	const act = action === 'care_phase_changed' ? CARE_STARTED_BY[text(values.causedBy) ?? ''] : undefined;
	const day = text(values.visitScheduledAt);
	return act && day ? `${act} ${formatInstantThisYear(day, zone)}` : undefined;
}

function birthStart(side: unknown): string {
	const { startRule, startWeek } = (side ?? {}) as Partial<OnCallStart>;
	return startRule ? onCallStartWords({ startRule, startWeek }) : "The Practice's rule";
}

const usualWeeks = (birth: unknown, postpartum: unknown): string => `Birth ${weeksWords(Number(birth))}, postpartum ${weeksWords(Number(postpartum))}`;

function urgentCall(phone: unknown, line: unknown): string {
	const number = text(phone);
	return number ? [formatPhoneNumber(number), text(line)].filter(Boolean).join(', ') : 'Not set';
}

const NOTICES: Record<string, string> = { raised: 'New Invoice', payment_received: 'Payment received', reminder: 'Reminder' };

const REMINDERS: Record<string, string> = {
	none: 'None',
	before: '3 days before it is due',
	after: '3 days after it is due',
	both: '3 days before and 3 days after it is due'
};

function onCallDays(values: Record<string, unknown>, zone: string): string {
	const stretches = (Array.isArray(values.after) ? values.after : []) as { from?: string; to?: string }[];
	if (stretches.length > 1) {
		const isWhole = (each: { from?: string; to?: string }): each is { from: string; to: string } => Boolean(each.from && each.to);
		const whole = stretches.filter((each) => isWhole(each));
		return whole.length === stretches.length
			? listWords(whole.map(({ from, to }) => ({ start: from, end: to })))
			: stretches.map((each) => storedWords(each)).join(', ');
	}
	const [{ from, to } = {}] = stretches;
	const day = (value: unknown) => text(value) && formatCalendarDayThisYear(value as string, zone);
	const first = day(from);
	const last = day(to);
	if (first && last) return `${first} to ${last}`;
	if (first) return `from ${first}`;
	return last ? `until ${last}` : 'all on-call days';
}

/**
What an assistant connected or suggested, or that saved wording came through one (ADR-0086).
*/
function assistantFact(action: string, assistant: string, values: Record<string, unknown>): string {
	if (!action.startsWith('assistant_')) return `through ${assistantName(assistant)}`;
	const target = text(values.target);
	if (target) return `${suggestionTargetLabel(target)}, through ${assistantName(assistant)}`;
	const whose = text(values.connectedStaffName);
	return whose ? `${assistantName(assistant)}, connected by ${whose}` : assistantName(assistant);
}

function namedFact(action: string, values: Record<string, unknown>, zone: string): string | undefined {
	if (action === 'on_call_narrowing_changed') {
		const doula = text(values.attachedStaffName);
		return doula && `${doula}, ${onCallDays(values, zone)}`;
	}
	if (action === 'offer_booked') {
		return [text(values.attachedStaffName), values.familyPick === true && "family's pick"].filter(Boolean).join(', ') || undefined;
	}
	if (action === 'family_met_doula') {
		const metOn = text(values.familyMetOnAfter);
		const met = metOn ? formatCalendarDayThisYear(metOn, zone) : 'date removed';
		return [text(values.attachedStaffName), met].filter(Boolean).join(', ');
	}
	const assistant = text(values.assistant);
	if (assistant) return assistantFact(action, assistant, values);
	if (action === 'invoice_notice_sent') return NOTICES[text(values.notice) ?? ''];
	return undefined;
}

const RATE_NAMES: Record<string, string> = {
	birth: 'Birth',
	postpartum: 'Postpartum price',
	postpartum_included: 'Postpartum hours included with a birth',
	postpartum_hourly: 'Postpartum hourly rate',
	postpartum_overnight: 'Postpartum overnight rate'
};

const hours = (value: unknown): string | undefined => (typeof value === 'number' && value > 0 ? hoursWords(value) : undefined);

function rateChange(values: Record<string, unknown>): ActivityValue {
	const name = RATE_NAMES[text(values.kind) ?? ''] ?? 'Rate';
	const was = cents(values.amountCentsBefore) ?? hours(values.minutesBefore);
	const now = cents(values.amountCentsAfter) ?? hours(values.minutesAfter) ?? 'none';
	return was ? { was: `${name} ${was}`, now } : { fact: `${name} ${now}` };
}

function contractHours(values: Record<string, unknown>): ActivityValue {
	const side = (when: 'Before' | 'After') => {
		const daytime = hours(values[`minutes${when}`]);
		const isTold = typeof values[`overnightMinutes${when}`] === 'number';
		const overnight = hours(values[`overnightMinutes${when}`]);
		return isTold ? [daytime && `${daytime} daytime`, overnight && `${overnight} overnight`].filter(Boolean).join(', ') : daytime;
	};
	const was = side('Before');
	const now = side('After') ?? 'none';
	return was ? { was, now } : { fact: now };
}

const ADDED_HOURS_ACTIONS: ReadonlySet<string> = new Set(['contract_hours_added', 'contract_hours_withdrawn', 'contract_hours_agreed']);

// Care added at one price has no hours to name.
const addedHours = ({ minutes, overnightMinutes }: Record<string, unknown>): ActivityValue | undefined =>
	typeof minutes === 'number'
		? { fact: addedCareWords({ minutes, overnightMinutes: typeof overnightMinutes === 'number' ? overnightMinutes : undefined }) }
		: undefined;

function changeValue(action: string, values: Record<string, unknown>, zone: string): ActivityValue | undefined {
	const fact = careCause(action, values, zone) ?? namedFact(action, values, zone);
	if (fact) return { fact };
	if (action === 'invoice_medicaid_override') {
		const service = text(values.service);
		return service ? { typed: `Not covered: ${service}` } : undefined;
	}
	if (action === 'practice_rate_changed') return rateChange(values);
	if (action === 'contract_hours_changed') return contractHours(values);
	if (ADDED_HOURS_ACTIONS.has(action)) return addedHours(values);
	if (action === 'family_pick_new_day') {
		const was = text(values.familyDecidesByBefore);
		const now = text(values.familyDecidesByAfter);
		return was && now ? { was: formatCalendarDayThisYear(was, zone), now: formatCalendarDayThisYear(now, zone) } : undefined;
	}
	if (action === 'on_call_rule_changed') return { was: birthStart(values.before), now: birthStart(values.after) };
	if (action === 'practice_on_call_changed') {
		const [was, now] = [values.before, values.after].map((side) => text((side as { changesAt?: unknown } | undefined)?.changesAt));
		return was && now && was !== now ? { was: `Changes over at ${changeoverWords(was)}`, now: changeoverWords(now) } : undefined;
	}
	if (action === 'care_length_changed') {
		return { was: weeksWords(Number(values.careWeeksBefore)), now: weeksWords(Number(values.careWeeksAfter)) };
	}
	if (action === 'practice_care_length_changed') {
		return {
			was: usualWeeks(values.birthWeeksBefore, values.postpartumWeeksBefore),
			now: usualWeeks(values.birthWeeksAfter, values.postpartumWeeksAfter)
		};
	}
	if (action === 'practice_urgent_calls_changed') {
		return { was: urgentCall(values.phoneBefore, values.lineBefore), now: urgentCall(values.phoneAfter, values.lineAfter) };
	}
	if (action === 'birth_outcome_recorded') {
		const ended = text(values.pregnancyEndedOnAfter);
		if (!ended) return undefined;
		const { babiesAfter: babies, babiesBornAliveAfter: bornAlive } = values;
		const alive = typeof bornAlive === 'number' ? `${bornAlive} of ${babies} babies born alive` : undefined;
		const count = alive ?? (typeof babies === 'number' ? `${babies} babies` : undefined);
		return { fact: [formatCalendarDayThisYear(ended, zone), count].filter(Boolean).join(', ') };
	}
	for (const key of ['roles', 'employmentType'] as const) {
		const change = values[key] as { from?: unknown; to?: unknown } | undefined;
		if (change && typeof change === 'object') {
			const label = key === 'roles' ? (list: string) => list.split(',').map((role) => roleLabel(role)).join(', ') : employmentTypeLabel;
			const was = text(change.from);
			const now = text(change.to);
			if (was && now) return { was: label(was), now: label(now) };
			if (now) return { fact: label(now) };
		}
	}
	if (Object.hasOwn(values, 'scheduledAtBefore') || Object.hasOwn(values, 'scheduledAtAfter')) {
		const now = plannedValue(values.scheduledAtAfter, values.scheduledEndAtAfter, zone);
		const was = plannedValue(values.scheduledAtBefore, values.scheduledEndAtBefore, zone);
		if (was) return { was, now: now ?? 'Not yet scheduled' };
		return now === undefined ? undefined : { fact: now };
	}
	for (const [key, side] of CHANGES) {
		const before = `${key}Before`;
		const after = `${key}After`;
		if (!Object.hasOwn(values, before) && !Object.hasOwn(values, after)) continue;
		const now = side(values[after], zone);
		if (now === undefined) return undefined;
		const was = side(values[before], zone);
		return was ? { was, now } : { fact: now };
	}
	return undefined;
}

function atClock(value: string, zone: string): string {
	return `${formatInstantThisYear(value, zone)}, ${formatActivityClock(value, zone)}`;
}

function spanValue(from: string, to: string, zone: string): string {
	const end = formatInstantThisYear(to, zone) === formatInstantThisYear(from, zone) ? formatActivityClock(to, zone) : atClock(to, zone);
	return `${atClock(from, zone)} to ${end}`;
}

function plannedValue(start: unknown, end: unknown, zone: string): string | undefined {
	const from = text(start);
	if (!from) return undefined;
	const to = text(end);
	return to ? spanValue(from, to, zone) : atClock(from, zone);
}

interface GapSide {
	who?: string;
	said: string;
}

const wholeGap = ({ who, said }: GapSide) => [who, said].filter(Boolean).join(', ');

/**
One side of a time away: who is away, when, and who covers (#2945).
*/
function gapSide(value: unknown, zone: string): GapSide | undefined {
	const side = (value ?? {}) as Record<string, unknown>;
	const from = text(side.startsAt);
	const to = text(side.endsAt);
	if (!from || !to) return undefined;
	const covering = text(side.coveringStaffName);
	return { who: text(side.staffName), said: `${spanValue(from, to, zone)}, ${covering ?? 'nobody'} covering` };
}

function gapValue(values: Record<string, unknown>, zone: string): ActivityValue | undefined {
	const [was, now] = [gapSide(values.before, zone), gapSide(values.after, zone)];
	const last = now ?? was;
	if (!last) return undefined;
	if (!was || !now || wholeGap(was) === wholeGap(now)) return { fact: wholeGap(last) };
	return { was: wholeGap(was), now: was.who === now.who ? now.said : wholeGap(now) };
}

const COVERAGE: Record<string, string> = {
	covered: 'covered',
	not_covered: 'not covered',
	plan_not_enrolled: 'covered, not enrolled',
	failed: 'not confirmed',
	refused: 'not confirmed'
};

function payerValue(values: Record<string, unknown>, zone: string): ActivityValue | undefined {
	const payer = text(values.payer);
	if (!payer) return undefined;
	const from = text(values.effectiveFrom);
	const to = text(values.effectiveTo);
	const fact = [
		payer,
		from && `from ${formatCalendarDayThisYear(from, zone)}`,
		to && `last day ${formatCalendarDayThisYear(to, zone)}`,
		COVERAGE[text(values.outcome) ?? '']
	]
		.filter(Boolean)
		.join(', ');
	const was = text(values.payerBefore);
	return was && was !== payer ? { was, now: fact } : { fact };
}

/**
One side of a corrected mailing: only what the correction changed.
*/
function mailingSide(values: Record<string, unknown>, side: 'Before' | 'After', zone: string): string {
	const day = (key: string) => {
		const value = text(values[`${key}${side}`]);
		return value && formatCalendarDayThisYear(value, zone);
	};
	const mailedOn = day('mailedOn');
	const delayEndedOn = day('delayEndedOn');
	const parts = [mailedOn && `mailed ${mailedOn}`, text(values[`delayReason${side}`]), text(values[`reviewCause${side}`]), delayEndedOn && `delay ended ${delayEndedOn}`];
	return parts.filter(Boolean).join(', ') || 'no cause for the review';
}

const EXPORTS: Record<string, (values: Record<string, unknown>) => string | undefined> = {
	invoices_exported: invoicesExportedDetail,
	clients_exported: clientsExportedDetail,
	contracts_exported: contractsExportedDetail
};

/**
The value an entry carries, from the facts the server gave it.
*/
export function entryValue(entry: ActivityEntry, zone: string): ActivityValue | undefined {
	const value = factsValue(entry, zone);
	const values = entry.facts?.values;
	const notes = [
		addedTogetherText(values?.visitsAddedTogether),
		values?.overlapAllowed === true && OVERLAPPED,
		values?.clientEmailed === true && 'Client emailed',
		values?.overridden === true && '8-week limit overridden'
	].filter(Boolean);
	if (!value || 'typed' in value || notes.length === 0) return value;
	const noted = (said: string) => [said, ...notes].join(', ');
	return 'fact' in value ? { fact: noted(value.fact) } : { was: value.was, now: noted(value.now) };
}

const addedTogetherText = (count: unknown) => typeof count === 'number' && `one of ${count} added together`;

const OVERLAPPED = 'overlapped another Visit';

function factsValue(entry: ActivityEntry, zone: string): ActivityValue | undefined {
	const facts = entry.facts;
	if (!facts) return undefined;
	const { values } = facts;
	switch (facts.kind) {
		case 'amount': {
			const fact = amountValue(values, zone);
			return fact ? { fact } : undefined;
		}
		case 'change': {
			return changeValue(entry.action, values, zone);
		}
		case 'doula': {
			const was = text(values.assignedStaffNameBefore);
			const now = text(values.assignedStaffNameAfter);
			if (was && now) return { was, now };
			const booked = plannedValue(values.visitScheduledAt, values.visitScheduledEndAt, zone);
			if (booked) return { fact: booked };
			const fact = text(values.attachedStaffName) ?? text(values.assignedStaffName);
			return fact ? { fact } : undefined;
		}
		case 'care': {
			const kind = text(values.kind);
			return kind ? { fact: kindLabel(kind) } : undefined;
		}
		case 'reason': {
			const voided = text(values.voidReason);
			if (voided) return { typed: `Reason: ${voided}` };
			const known = [...DISMISSAL_REASONS, ...OTHER_REASONS].find((one) => one.value === values.reason)?.label;
			return known ? { fact: known } : undefined;
		}
		case 'decline': {
			const reason = text(values.reason);
			return reason ? { typed: reason } : undefined;
		}
		case 'support_person': {
			const fact = [text(values.supportPersonName), values.seesMessages === true && 'can see Messages'].filter(Boolean).join(', ');
			return { fact };
		}
		case 'payer': {
			return payerValue(values, zone);
		}
		case 'mailing': {
			return { was: mailingSide(values, 'Before', zone), now: mailingSide(values, 'After', zone) };
		}
		case 'gap': {
			return gapValue(values, zone);
		}
		default: {
			const fact = EXPORTS[entry.action]?.(values);
			return fact ? { fact } : undefined;
		}
	}
}

function titleOf(entry: ActivityEntry): string {
	let title = actionTitle(entry.action);
	if (entry.action === 'birth_outcome_recorded' && entry.facts?.values.birthOutcomeAfter === 'loss') title = 'Pregnancy ended';
	if (entry.action === 'visit_scheduled' && entry.facts && !text(entry.facts.values.scheduledAtBefore)) title = 'Visit booked';
	const count = entry.count ?? 1;
	if (count === 2) return `${title} twice`;
	return count > 2 ? `${title} ${count} times` : title;
}

/**
When, in a few words: the clock for today, the day otherwise.
*/
export function entryWhen(at: string, zone: string, isClockOnly: boolean, now: Date = new Date()): string {
	const day = formatActivityDay(at, zone, now);
	if (isClockOnly) return formatActivityClock(at, zone);
	return day === 'today' ? `today, ${formatActivityClock(at, zone)}` : day;
}

/**
Who and when as one line: the actor left out where the Client did it herself, since the entry already names her.
*/
function metaOf(entry: ActivityEntry, zone: string, viewerId: string | undefined, isClockOnly: boolean, now: Date): string {
	const who = entry.actorKind === 'client' ? undefined : actorWords(entry.actorName, entry.actorStaffId, viewerId);
	const when = entryWhen(entry.createdAt, zone, isClockOnly, now);
	const meta = who ? `${who}, ${when}` : `${when.charAt(0).toUpperCase()}${when.slice(1)}`;
	// A claim of the device it was written on, so it stands beside the service's own time.
	return entry.writtenAt === undefined ? meta : `${meta}. Written ${formatSavedAt(Date.parse(entry.writtenAt), zone, now)}`;
}

export interface ViewOptions {
	here: ActivityHere;
	zone: string;
	viewerId?: string;
	/**
	The subject after the title: the person, for a list across the Practice.
	*/
	subjectOf?: (entry: ActivityEntry) => string | undefined;
	/**
	The clock alone, for a list already under its day's heading.
	*/
	isClockOnly?: boolean;
	now?: Date;
}

const ALARMS: ReadonlySet<string> = new Set(['invoice_payment_failed', 'payment_refund_failed', 'claim_send_failed']);

/**
One entry as a screen draws it.
*/
export function entryView(entry: ActivityEntry, options: ViewOptions): ActivityEntryView {
	const opens = entry.opens && !isHere(entry.opens, options.here) ? entry.opens : undefined;
	const value = entryValue(entry, options.zone);
	return {
		id: entry.id ?? `${entry.action}-${entry.createdAt}`,
		at: entry.createdAt,
		icon: activityIcon(entry.action),
		title: titleOf(entry),
		...(opens && { href: opensHref(opens, options.here.practiceId) }),
		...(options.subjectOf?.(entry) && { subject: options.subjectOf(entry) }),
		...(value && { value }),
		meta: metaOf(entry, options.zone, options.viewerId, options.isClockOnly ?? false, options.now ?? new Date()),
		isSmall: entry.small ?? false,
		isAlarm: ALARMS.has(entry.action)
	};
}

/**
What the Practice's activity is narrowed to: a kind, a person, one Client, one piece of care.
*/
export interface ActivityNarrowing {
	/**
	 * `ActivityGroup`s, joined by commas; empty for every kind.
	 */
	kind?: string;
	/**
	 * Staff ids and `CLIENTS_ACTED`, joined by commas; empty for anyone.
	 */
	person?: string;
	client?: string;
	engagement?: string;
}

/**
What a narrowing's `person` holds for everything Clients did.
*/
export const CLIENTS_ACTED = 'clients';

/**
The kinds an address names, among those offered.
*/
export function activityKindsOf(named: string | null, offered: readonly { kind: ActivityGroup }[] = ACTIVITY_GROUPS): ActivityGroup[] {
	const kinds = severalOf(named ?? '');
	return offered.map((group) => group.kind).filter((kind) => kinds.includes(kind));
}

/**
The query a narrowing reads, in the address and on the wire alike.
*/
export function narrowingQuery(narrowing: ActivityNarrowing, cursor = ''): string {
	const query = narrowingSearch(narrowing, cursor).toString();
	return query ? `?${query}` : '';
}

function narrowingSearch(narrowing: ActivityNarrowing, cursor: string): URLSearchParams {
	const parameters = new URLSearchParams();
	if (narrowing.kind) parameters.set('kind', narrowing.kind);
	if (narrowing.person) parameters.set('person', narrowing.person);
	if (narrowing.client) parameters.set('client', narrowing.client);
	if (narrowing.engagement) parameters.set('engagement', narrowing.engagement);
	if (cursor) parameters.set('cursor', cursor);
	return parameters;
}

/**
One page of the Practice's activity, narrowed.
*/
export async function loadActivityPage(
	fetcher: Fetcher,
	practiceId: string,
	narrowing: ActivityNarrowing,
	cursor = ''
): Promise<CursorPage<ActivityEntry>> {
	const route = 'GET /api/practices/{practiceId}/activity';
	const response = await fetcher(routePath(route, { practiceId }, narrowingSearch(narrowing, cursor)));
	if (!response.ok) throw await refusalError(response);
	return readRoute(route, response);
}

/**
A Client's three latest moments across all of her care.
*/
export async function loadClientMoments(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ActivityEntry[]> {
	const route = 'GET /api/practices/{practiceId}/clients/{clientId}/moments';
	const response = await fetcher(routePath(route, { practiceId, clientId }));
	if (!response.ok) throw await refusalError(response);
	const page = await readRoute(route, response);
	return page.items;
}

/**
The kinds a list narrows by, in the words its pills show.
*/
export const ACTIVITY_GROUPS: readonly { kind: ActivityGroup; label: string }[] = [
	{ kind: 'care', label: 'Care' },
	{ kind: 'money', label: 'Money' },
	{ kind: 'doulas', label: 'Doulas' },
	{ kind: 'practice', label: 'Practice' }
];
