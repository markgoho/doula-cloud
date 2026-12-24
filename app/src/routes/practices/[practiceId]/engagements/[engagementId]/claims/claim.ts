import { apiFetchWithSession } from '#lib/api.js';
import { refusalError } from '#lib/formErrors.js';
import { isAmbientContractor, isDoula, isOwner, isOwnerOrAdmin, type RoleSession } from '#lib/roles.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { formatCalendarDay } from '#lib/dates.js';
import { addDays } from '#lib/dayRange.js';
import { joinCalendarDay, type DateParts } from '#lib/intakeDate.js';
import { formatMoney } from '#lib/money.js';
import { readRoute, routePath, routeRequest, type RouteParameters } from '#lib/bffRoute.js';
import type {
	ClaimDoulaChange,
	ClaimListResponse,
	ClaimLatePaper,
	ClaimLateReason,
	ClaimLinePaid,
	ClaimMailing,
	ClaimMailingRecord,
	ClaimNamedField,
	ClaimPayerAnswer,
	ClaimSpokenAnswer,
	ClaimReviewChannel,
	ClaimReviewStep,
	ClaimReviewStepKind,
	ClaimState,
	ClaimSummary,
	ClaimView,
	ClaimVisitOption,
	ClaimVisitsResponse,
	PayerratesLimit
} from '#lib/bff.generated.js';

export type {
	ClaimLate,
	ClaimLateForReview,
	ClaimLateReason,
	ClaimLine,
	ClaimMailing,
	ClaimMailingQuestion,
	ClaimMailingRecord,
	ClaimNextPayer,
	ClaimPaperQuestion,
	ClaimProblem,
	ClaimState,
	ClaimSummary,
	ClaimVisitOption
} from '#lib/bff.generated.js';

export type ClaimLimit = PayerratesLimit;
export type NamedField = ClaimNamedField;
export type ClaimDraft = ClaimView;

export function claimBadgeVariant(state: ClaimState): 'success' | 'warning' | 'error' | 'neutral' | 'accent' {
	if (state === 'paid') return 'success';
	if (state === 'paid_in_part' || state === 'not_sent') return 'warning';
	if (['not_accepted', 'not_paid', 'cannot_send_again'].includes(state)) return 'error';
	if (state === 'with_payer') return 'accent';
	return 'neutral';
}



/**
Where a field the payer named is fixed when it is not one a line holds: the send reads each from where it lives.
*/
export const namedFieldHelp: Partial<Record<NamedField, string>> = {
	code: 'The code comes from the rates file for this service, so it changes there, not on the line.',
	rendering: "Add or correct the Doula's NPI on the Doula's Staff account. The send uses what it holds then.",
	serviceDate: 'The date comes from the Visit. Correct the Visit, then update the line from it.',
	client: "Correct the Client's details on the Payer, then send."
};

export const DOULA_ON_NEW_CLAIM = 'Another Doula or NPI goes only on a new Claim. Drop this correction and withdraw the Claim first.';

export function doulaChangeWords({ paidName, paidNpi, nowName, nowNpi }: ClaimDoulaChange, isDraft: boolean): string {
	if (isDraft) return `Paid under: ${paidName}, NPI ${paidNpi}`;
	return `Visit now with: ${nowNpi ? `${nowName}, NPI ${nowNpi}` : nowName}`;
}

const PLACE_OF_SERVICE_NAMES: Record<string, string> = {
	'02': 'video or phone, away from home',
	'10': 'video or phone, at home',
	'11': 'office',
	'12': 'home',
	'21': 'inpatient hospital',
	'22': 'outpatient hospital',
	'25': 'birthing center',
	'99': 'somewhere else'
};

export function placeOfServiceOptions(codes: readonly string[]): { value: string; label: string }[] {
	return codes.map((value) => ({ value, label: [value, PLACE_OF_SERVICE_NAMES[value]].filter(Boolean).join(', ') }));
}

export const diagnoses = ['Z32.2', 'Z32.3'];

export interface ClaimProblemLink {
	href: string;
	label: string;
}

/**
Where a reason a Claim cannot be sent is settled, for a person who may open
it: the server's code says which reason it is, never its words. Only an Owner
accepts the agreement; an Owner or Admin reaches the payer enrollment, the group's Certification Statement and the claim charges; whoever
may record who pays checks eligibility. Whoever opens the Claim may open the Visits and the Birth outcome.
Anyone else gets no link.
*/
export function problemLink(
	code: string,
	session: RoleSession,
	hrefs: { billingSetup: string; claimCharges: string; payer: string; visits: string; birthOutcome: string; telehealthConsent: string; writtenRecommendation: string }
): ClaimProblemLink | undefined {
	if (code === 'claims_agreement_required' && isOwner(session)) return { href: hrefs.billingSetup, label: 'Open Claims' };
	if (['enrollment_not_live', 'remittance_not_live'].includes(code) && isOwnerOrAdmin(session)) return { href: hrefs.billingSetup, label: 'Open payer enrollment' };
	if (code.startsWith('group_') && isOwnerOrAdmin(session)) return { href: hrefs.billingSetup, label: 'Open Claims' };
	if (code === 'no_charge' && isOwnerOrAdmin(session)) return { href: hrefs.claimCharges, label: 'Open Claim charges' };
	if (['not_yet', 'no_start', 'no_length', 'not_birth_day', 'birth_unclear', 'no_place', 'place_not_paid', 'exception_needed'].includes(code)) return { href: hrefs.visits, label: 'Open Visits' };
	if (code === 'telehealth_consent_needed') return { href: hrefs.telehealthConsent, label: 'Open telehealth consent' };
	if (code === 'recommendation_needed') return { href: hrefs.writtenRecommendation, label: 'Open written recommendation' };
	if (code === 'no_birth_day') return { href: hrefs.birthOutcome, label: 'Open Birth outcome' };
	if (code === 'payer_not_confirmed' && !isAmbientContractor(session) && (isOwnerOrAdmin(session) || isDoula(session))) {
		return { href: hrefs.payer, label: 'Check eligibility' };
	}
	return undefined;
}

const LIST = 'GET /api/practices/{practiceId}/engagements/{engagementId}/claims' as const;
const READ = 'GET /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}' as const;
const VISITS = 'GET /api/practices/{practiceId}/engagements/{engagementId}/claims/visits' as const;
const DRAFT = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims' as const;
const DROP = 'DELETE /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}' as const;
const SEND = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/send' as const;
const MAILED = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/mailed' as const;
const MAILED_AGAIN = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/mailed-again' as const;
const CORRECT_MAILING = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/mailings/{mailingId}/correct' as const;
const VOID = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/void' as const;
const PAYER_ANSWER = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/payer-answer' as const;
const PAPER_ANSWER = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/paper-answer' as const;
const REVIEW_REQUEST = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/review-request' as const;
const REVIEW_ANSWER = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/review-answer' as const;
const NEXT_PAYER = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/next-payer' as const;
const REMOVE_VISITS = 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/remove-visits' as const;
const SAVE_LINE = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/lines/{lineId}' as const;
const ATTEST = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/lines/{lineId}/practitioner-attestation' as const;
const STATE_EXCEPTION = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/lines/{lineId}/in-person-exception' as const;
const REFILL = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/lines/{lineId}/from-visit' as const;
const STEPS = {
	'check-status': 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/check-status',
	refile: 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/refile',
	correct: 'POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/correct'
} as const;

export interface ClaimReference {
	practiceId: string;
	engagementId: string;
	claimId: string;
}

export type ClaimStep = keyof typeof STEPS;

/**
What a write on a Claim answers: the Claim as it now stands, or the refusal in words.
*/
export type ClaimResult = { claim: ClaimDraft } | { refusal: string };

type ClaimViewRoute = (typeof STEPS)[ClaimStep] | typeof DRAFT | typeof SEND | typeof MAILED | typeof VOID | typeof NEXT_PAYER | typeof SAVE_LINE | typeof ATTEST | typeof STATE_EXCEPTION | typeof REFILL;

async function change<R extends ClaimViewRoute>(route: R, parameters: RouteParameters<R>, init?: RequestInit): Promise<ClaimResult> {
	const response = await apiFetchWithSession(...routeRequest(route, parameters, init));
	if (!response.ok) return { refusal: await apiErrorMessage(response) };
	return { claim: await readRoute(route, response) };
}

const asJson = (body: unknown): RequestInit => ({
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify(body)
});

export async function loadClaim(practiceId: string, engagementId: string, claimId: string): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(routePath(READ, { practiceId, engagementId, claimId }));
	if (!response.ok) throw await refusalError(response);
	return readRoute(READ, response);
}

export async function loadClaims(practiceId: string, engagementId: string): Promise<ClaimSummary[]> {
	const response = await apiFetchWithSession(routePath(LIST, { practiceId, engagementId }));
	if (!response.ok) throw await refusalError(response);
	const body: ClaimListResponse = await readRoute(LIST, response);
	return body.items;
}

export async function loadClaimVisits(practiceId: string, engagementId: string): Promise<ClaimVisitOption[]> {
	const response = await apiFetchWithSession(routePath(VISITS, { practiceId, engagementId }));
	if (!response.ok) throw await refusalError(response);
	const body: ClaimVisitsResponse = await readRoute(VISITS, response);
	return body.items;
}

export async function draftClaim(practiceId: string, engagementId: string, visitIds: string[]): Promise<ClaimResult> {
	return change(DRAFT, { practiceId, engagementId }, asJson({ visitIds }));
}

/**
Deletes a draft that was never sent: a first draft, or a correction, which leaves the Claim as it stood.
*/
export async function deleteClaimDraft(reference: ClaimReference): Promise<{ refusal: string } | undefined> {
	const response = await apiFetchWithSession(...routeRequest(DROP, reference));
	return response.ok ? undefined : { refusal: await apiErrorMessage(response) };
}

export async function stepClaim(reference: ClaimReference, step: ClaimStep): Promise<ClaimResult> {
	return change(STEPS[step], reference);
}

/**
What the sender states to let a Claim through a check that did not answer, or without a live remittance enrollment.
*/
export interface SendStatements {
	coverageConfirmedElsewhere: boolean;
	paymentTrackedElsewhere: boolean;
	delayReason?: string;
	delayEndedOn?: string;
}

export async function sendClaim(reference: ClaimReference, statements: SendStatements): Promise<ClaimResult> {
	return change(SEND, reference, asJson(statements));
}

/**
Records a late Claim the Practice mailed to its payer itself. It sends nothing.
*/
export async function recordMailing(reference: ClaimReference, mailing: MailingStated): Promise<ClaimResult> {
	return change(MAILED, reference, asJson(mailing));
}

/**
What a person states about one mailing.
*/
export interface MailingStated {
	delayReason: string;
	delayEndedOn: string;
	mailedOn: string;
	reviewCause?: string;
}

async function stateMailing<R extends typeof MAILED | typeof MAILED_AGAIN | typeof CORRECT_MAILING>(
	route: R,
	parameters: RouteParameters<R>,
	mailing: MailingStated
): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(...routeRequest(route, parameters, asJson(mailing)));
	if (!response.ok) throw await refusalError(response);
	return readRoute(route, response);
}

/**
Records a Claim mailed by its last day once that day has passed.
*/
export const recordPastMailing = (reference: ClaimReference, mailing: MailingStated) => stateMailing(MAILED, reference, mailing);

export const recordNextMailing = (reference: ClaimReference, mailing: MailingStated) => stateMailing(MAILED_AGAIN, reference, mailing);

export const correctMailing = (reference: ClaimReference, mailingId: string, mailing: MailingStated) =>
	stateMailing(CORRECT_MAILING, { ...reference, mailingId }, mailing);

function mailingFacts(says: ClaimMailingRecord): { label: string; value: string }[] {
	return [
		{ label: 'Reason it was late', value: says.delayReason },
		...(says.reviewCause
			? [{ label: 'Cause for the review', value: `${says.reviewCause}, ${formatCalendarDay(says.delayEndedOn)}` }]
			: [{ label: 'Delay ended', value: formatCalendarDay(says.delayEndedOn) }])
	];
}

/**
One mailing as it stands, then what its record said before each correction.
*/
export function mailedRows({ says, before = [] }: ClaimMailing): { label: string; value: string }[] {
	const whoAndWhen = (record: ClaimMailingRecord) => `${record.recordedByName}, ${formatCalendarDay(record.recordedOn)}`;
	return [
		{ label: 'Mailed', value: formatCalendarDay(says.mailedOn) },
		...mailingFacts(says),
		{ label: before.length > 0 ? 'Corrected by' : 'Recorded by', value: whoAndWhen(says) },
		...before.flatMap((record, index) => [
			{ label: 'Mailed, before correction', value: formatCalendarDay(record.mailedOn) },
			...mailingFacts(record),
			{ label: index === before.length - 1 ? 'Recorded by' : 'Corrected by', value: whoAndWhen(record) }
		])
	];
}

const inSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/**
A reason on a Claim sent for the payer's review has no days of its own.
*/
export function delayDaysWords({ days, dateLabel, answeredOn, onPaper }: ClaimLateReason): string[] {
	if (!answeredOn && !dateLabel) return onPaper ? ['By mail'] : [];
	const from = answeredOn ? formatCalendarDay(answeredOn) : `the ${inSentence(dateLabel ?? '')}`;
	return [`${onPaper ? 'By mail, to arrive' : 'Send'} within ${days} days of ${from}`];
}

/**
When a mailed Claim has to reach the payer: the day itself once the date it counts from is known.
*/
export function arrivalWords(days: number, countsFrom: string, from: DateParts): string {
	const day = joinCalendarDay(from, countsFrom);
	return day.ok && day.value !== '' ? `By ${formatCalendarDay(addDays(day.value, days))}` : `Within ${days} days of the ${inSentence(countsFrom)}`;
}

/**
What goes in the envelope with a late Claim its payer takes only on paper, in the order it is packed.
*/
export function mailingRows(
	patientControlNumber: string,
	paper: ClaimLatePaper,
	reason: ClaimLateReason,
	arrives: string,
	isChargeClosed = false
): { label: string; value: string }[] {
	return [
		{ label: 'Claim form, on top', value: `${paper.form}, signed` },
		...(isChargeClosed ? [{ label: 'Charges on the form', value: 'Ask an Owner or Admin' }] : []),
		{ label: 'Order the form from', value: paper.orderFrom },
		{ label: `${paper.accountField} on the form`, value: patientControlNumber },
		...(paper.correctsNumber ? [{ label: 'Top right of the form', value: `X in box A, then ${paper.correctsNumber}` }] : []),
		{ label: 'Cover form, behind it', value: `${paper.cover}, box ${reason.code} only` },
		...(reason.numberLabel ? [{ label: reason.numberLabel, value: reason.number ?? "On the payer's remittance" }] : []),
		...(reason.attach ? [{ label: 'Proof, last', value: reason.show }] : []),
		{ label: 'Must arrive', value: arrives },
		...paper.mailTo.map((address, index) => ({ label: index === 0 ? 'Mail to' : 'Or mail to', value: address }))
	];
}

/**
The form that brings the answers to paper Claims into DoulaCloud, which a Practice files once.
*/
export function paperRemittanceRows({ answer }: ClaimLatePaper): { label: string; value: string }[] {
	return [
		{ label: 'Form, sent once', value: answer.form },
		{ label: 'Default ETIN on the form', value: answer.names },
		...answer.sendTo.map((address, index) => ({ label: index === 0 ? 'Send to' : 'Or', value: address }))
	];
}

export async function withdrawClaim(reference: ClaimReference, reason: string): Promise<ClaimResult> {
	return change(VOID, reference, asJson({ reason }));
}

export type PayerAnswer = ClaimPayerAnswer;

export interface ClaimPayerAnswerRequest {
	answer: PayerAnswer;
	spokeTo: string;
	answeredOn: string;
	reference: string;
}

export const spokenAnswerWords: Record<PayerAnswer, string> = {
	denied: 'Denied',
	paid_at_zero: 'Paid at $0.00',
	paid: 'Paid',
	denied_too_late: 'Denied, past the last day this care could be paid for'
};

export interface ClaimPaperAnswer {
	answer: PayerAnswer;
	answeredOn: string;
	paidCents?: number;
	claimNumber?: string;
	reason?: string;
}

/**
What a paper remittance says about a mailed Claim. It stands until the payer sends an answer to DoulaCloud.
*/
export async function recordPaperAnswer(reference: ClaimReference, said: ClaimPaperAnswer): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(...routeRequest(PAPER_ANSWER, reference, asJson(said)));
	if (!response.ok) throw await refusalError(response);
	return readRoute(PAPER_ANSWER, response);
}

export async function recordPayerAnswer(reference: ClaimReference, said: ClaimPayerAnswerRequest): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(...routeRequest(PAYER_ANSWER, reference, asJson(said)));
	if (!response.ok) throw await refusalError(response);
	return readRoute(PAYER_ANSWER, response);
}

const sentByWords: Record<ClaimReviewChannel, string> = { fax: 'Fax', email: 'Email', mail: 'Mail' };

const reviewAnswerWords = { allowed: 'Allowed', not_allowed: 'Not allowed' } as const;

type ReviewAnswerChoice = keyof typeof reviewAnswerWords;

const choicesOf = <Value extends string>(words: Record<Value, string>) => (Object.keys(words) as Value[]).map((value) => ({ value, label: words[value] }));

async function recordReview<R extends typeof REVIEW_REQUEST | typeof REVIEW_ANSWER>(route: R, reference: ClaimReference, said: object): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(...routeRequest(route, reference as RouteParameters<R>, asJson(said)));
	if (!response.ok) throw await refusalError(response);
	return readRoute(route, response);
}

/**
The two things a person records about a payer's review: that it was asked for, and what its letter said.
*/
export const reviewForms = {
	'review-request': {
		summary: 'Record that you asked for the review',
		again: 'Correct the request, or record another',
		dayField: 'askedOn',
		dayLabel: 'Day you asked',
		dayMissing: 'Enter the day you asked',
		choiceField: 'sentBy',
		legend: 'How did you send it?',
		choiceMissing: 'Choose how you sent it',
		choices: choicesOf(sentByWords),
		button: 'Record the request',
		record: (reference: ClaimReference, askedOn: string, sentBy: string) => recordReview(REVIEW_REQUEST, reference, { askedOn, sentBy })
	},
	'review-answer': {
		summary: 'Record what the review answered',
		again: 'Record the answer again',
		dayField: 'answeredOn',
		dayLabel: 'Date on the letter',
		dayMissing: 'Enter the date on the letter',
		choiceField: 'answer',
		legend: 'What did the letter say?',
		choiceMissing: 'Choose what the review answered',
		choices: choicesOf(reviewAnswerWords),
		button: 'Record the answer',
		record: (reference: ClaimReference, answeredOn: string, answer: string) => recordReview(REVIEW_ANSWER, reference, { answer, answeredOn })
	}
};

const isReviewAnswer = (step: ClaimReviewStepKind): step is ReviewAnswerChoice => step !== 'asked';

/**
One step of a review as a Staff member recorded it.
*/
export function reviewStepRows({ step, on, sentBy, recordedByName, recordedOn }: ClaimReviewStep): { label: string; value: string }[] {
	return [
		...(isReviewAnswer(step)
			? [
					{ label: 'Review answered', value: reviewAnswerWords[step] },
					{ label: 'Date on the letter', value: formatCalendarDay(on) }
				]
			: [{ label: 'Review asked for', value: formatCalendarDay(on) }]),
		...(sentBy ? [{ label: 'Sent by', value: sentByWords[sentBy] }] : []),
		{ label: 'Recorded by', value: `${recordedByName}, ${formatCalendarDay(recordedOn)}` }
	];
}

function replacedBy({ givenBy, replaced, sentSince }: ClaimSpokenAnswer): { label: string; value: string }[] {
	if (!replaced) return [];
	if (!sentSince) return [{ label: 'Replaced by', value: givenBy === 'paper' ? 'A later entry' : 'A later call' }];
	const day = formatCalendarDay(sentSince.on);
	if (sentSince.paidCents !== undefined) return [{ label: 'Replaced by payment details', value: `${formatMoney(sentSince.paidCents, 'usd')} paid, ${day}` }];
	if (sentSince.isRemittance) return [{ label: 'Replaced by payment details', value: day }];
	return [{ label: 'Replaced by status answer', value: sentSince.status ? `${sentSince.status}, ${day}` : day }];
}

/**
What a Staff member wrote down from a call or a paper remittance, never shown as an answer the payer sent.
*/
export function spokenAnswerRows(said: ClaimSpokenAnswer): { label: string; value: string }[] {
	const recorded = [{ label: 'Recorded by', value: `${said.recordedByName}, ${formatCalendarDay(said.recordedOn)}` }, ...replacedBy(said)];
	if (said.givenBy === 'paper') {
		return [
			{ label: 'Payer said on paper', value: said.paidCents === undefined ? spokenAnswerWords[said.answer] : `${formatMoney(said.paidCents, 'usd')} paid` },
			...(said.claimNumber ? [{ label: "Payer's claim number", value: said.claimNumber }] : []),
			...(said.reason ? [{ label: 'Reason', value: said.reason }] : []),
			{ label: 'Date on the remittance', value: formatCalendarDay(said.answeredOn) },
			...recorded
		];
	}
	return [
		{ label: 'Payer said by phone', value: spokenAnswerWords[said.answer] },
		said.spokeTo ? { label: 'Spoke to', value: `${said.spokeTo}, ${formatCalendarDay(said.answeredOn)}` } : { label: 'Called', value: formatCalendarDay(said.answeredOn) },
		...(said.reference ? [{ label: 'Call reference', value: said.reference }] : []),
		...recorded
	];
}

/**
Answers with the new Claim, to the Payer that covers the Visits now.
*/
export async function billNextPayer(reference: ClaimReference, payerId: string): Promise<ClaimResult> {
	return change(NEXT_PAYER, reference, asJson({ payerId }));
}

/**
Takes off the Visits no Claim can carry now, which deletes a first draft left with none.
*/
export async function removeClaimVisits(reference: ClaimReference): Promise<{ isClaimDeleted: boolean } | { refusal: string }> {
	const response = await apiFetchWithSession(...routeRequest(REMOVE_VISITS, reference));
	if (!response.ok) return { refusal: await apiErrorMessage(response) };
	const { claimDeleted } = await readRoute(REMOVE_VISITS, response);
	return { isClaimDeleted: claimDeleted };
}

export async function saveClaimLine(
	reference: ClaimReference,
	lineId: string,
	line: { units: number; placeOfService: string; diagnosisCode: string; modifiers: string[] }
): Promise<ClaimResult> {
	return change(SAVE_LINE, { ...reference, lineId }, asJson(line));
}

export async function attestClaimLine(reference: ClaimReference, lineId: string): Promise<ClaimResult> {
	return change(ATTEST, { ...reference, lineId });
}

export async function stateClaimException(reference: ClaimReference, lineId: string, exception: string): Promise<ClaimResult> {
	return change(STATE_EXCEPTION, { ...reference, lineId }, asJson({ exception }));
}

export async function refillClaimLine(reference: ClaimReference, lineId: string): Promise<ClaimResult> {
	return change(REFILL, { ...reference, lineId });
}

/**
The words a line's limits are shown as, from the rates file the API read them from.
*/
export function limitWords(limit: ClaimLimit): string {
	if (limit.kind === 'minimum-minutes') return `At least ${limit.min} minutes`;
	if (limit.length === undefined) return `Up to ${limit.max} per ${limit.per}`;
	return `Up to ${limit.max} in ${limit.length} ${limit.per}${limit.startsAt ? ' from the first claim' : ''}`;
}

function comparedWords({ compared, differenceCents = 0, atLeast }: ClaimLinePaid, isExpectedKnown: boolean): string {
	const difference = formatMoney(differenceCents, 'usd');
	if (compared === 'paid_less') return `${difference} less than expected`;
	if (compared === 'paid_more') return `${atLeast ? 'At least ' : ''}${difference} more than expected`;
	if (compared === 'cannot_tell' && isExpectedKnown) return 'The whole charge, so a higher rate would not show';
	return '';
}

const joinedSentences = (all: string[]) =>
	all
		.filter(Boolean)
		.map((words) => words.replace(/\.$/, ''))
		.join('. ');

export function paidWords(paid: ClaimLinePaid & { paidCents: number }, isExpectedKnown: boolean): { value: string; more?: string } {
	const more = joinedSentences([paid.clientCents === undefined ? '' : `${formatMoney(paid.clientCents, 'usd')} left to the Client`, comparedWords(paid, isExpectedKnown), ...paid.reasons]);
	return { value: `${formatMoney(paid.paidCents, 'usd')} paid`, ...(more && { more }) };
}

/**
What the payer said of a line, for a reader who reads no amount. Absent where it gave no reason.
*/
export function reasonWordsOf({ reasons }: ClaimLinePaid): string | undefined {
	return joinedSentences(reasons) || undefined;
}

export function daysLeftWords(daysLeft: number): string {
	if (daysLeft < 0) return 'Past the filing window';
	if (daysLeft === 0) return 'Last day to send in time is today';
	return `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left to send in time`;
}
