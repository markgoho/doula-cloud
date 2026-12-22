/**
 * Who pays for an Engagement's care (#3466): the reads and writes behind the
 * Payer section of the Engagement record. The server is the authority on
 * every rule here; the refusals come back keyed to the field they name.
 */
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import type { ReadonlyNonEmpty } from './nonEmpty.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type {
	EngagementEligibilityOutcome,
	EngagementEligibilityStatus,
	EngagementPayerKind,
	EngagementPayerOffer,
	EngagementPayerPeriod,
	EngagementPayerSex
} from './bff.generated.js';

export type PayerKind = EngagementPayerKind;
export type PayerSex = EngagementPayerSex;

export type EligibilityOutcome = EngagementEligibilityStatus;

/**
What the last Eligibility check said, in the server's plain words, with the next step. The raw response is never sent.
*/
export type EligibilityResult = EngagementEligibilityOutcome;

/**
`confirmedAt` is when the check that confirmed it ran, RFC 3339; absent while it is not confirmed.
*/
export type PayerPeriod = EngagementPayerPeriod;

export interface PayerRequest {
	kind: PayerKind;
	jurisdiction: string;
	plan: string;
	memberId: string;
	sex: string;
	effectiveFrom: string;
}

export type PayerOffer = EngagementPayerOffer;

export const PAYER_KIND_OPTIONS: ReadonlyNonEmpty<{ value: PayerKind; label: string; description?: string }> = [
	{ value: 'medicaid_ffs', label: 'Medicaid', description: 'The state pays directly, not through a plan.' },
	{ value: 'medicaid_managed_care', label: 'Medicaid Managed Care', description: 'A plan runs the Client’s Medicaid. The check names the plan.' },
	{ value: 'tricare', label: 'TRICARE' },
	{ value: 'commercial', label: 'Commercial insurance' },
	{ value: 'private_pay', label: 'Private pay', description: 'The Client pays, from this date.' }
];

export const PAYER_SEX_OPTIONS: ReadonlyNonEmpty<{ value: PayerSex; label: string }> = [
	{ value: 'F', label: 'Female' },
	{ value: 'M', label: 'Male' },
	{ value: 'U', label: 'Unknown' }
];

const KIND_WORDS: Record<PayerKind, string> = {
	private_pay: 'Private pay',
	medicaid_ffs: 'Medicaid',
	medicaid_managed_care: 'Medicaid Managed Care',
	tricare: 'TRICARE',
	commercial: 'Commercial insurance'
};

/**
The payer in words: the plan's own name where the period has one, else the kind.
*/
export function payerLabel(item: { kind: PayerKind; planName?: string }): string {
	return item.planName || KIND_WORDS[item.kind];
}

const NEEDS_CHECK: ReadonlySet<PayerKind> = new Set(['medicaid_ffs', 'medicaid_managed_care', 'tricare']);

/**
Medicaid, Managed Care and TRICARE are the kinds an Eligibility check confirms.
*/
export function isCheckedKind(kind: PayerKind): boolean {
	return NEEDS_CHECK.has(kind);
}

export function requiresMemberId(kind: PayerKind): boolean {
	return kind !== 'private_pay';
}

export function requiresJurisdiction(kind: PayerKind): boolean {
	return kind === 'medicaid_ffs' || kind === 'medicaid_managed_care';
}

/**
Whether the period covers `today`: it has begun and has not ended.
*/
export function isInForce(item: { effectiveFrom: string; effectiveTo?: string }, today: string): boolean {
	return item.effectiveFrom <= today && (item.effectiveTo === undefined || item.effectiveTo >= today);
}

export function isCheckable(item: { effectiveFrom: string; effectiveTo?: string }, today: string): boolean {
	return item.effectiveFrom.slice(0, 7) <= today.slice(0, 7) && (item.effectiveTo === undefined || item.effectiveTo >= today);
}

const LIST = 'GET /api/practices/{practiceId}/engagements/{engagementId}/payer-periods' as const;
const OFFER = 'GET /api/practices/{practiceId}/engagements/{engagementId}/payer-offer' as const;
const RECORD = 'POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods' as const;
const END = 'POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods/{periodId}/end' as const;
const CHECK = 'POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods/{periodId}/eligibility-check' as const;

async function ensureOk(response: Response): Promise<void> {
	if (!response.ok) throw await refusalError(response);
}

export async function loadPayerPeriods(fetcher: Fetcher, practiceId: string, engagementId: string): Promise<PayerPeriod[]> {
	const response = await fetcher(...routeRequest(LIST, { practiceId, engagementId }));
	await ensureOk(response);
	const list = await readRoute(LIST, response);
	return list.items;
}

/**
What the last Payer of the same Client's earlier work could be copied from, or undefined for nothing.
*/
export async function loadPayerOffer(fetcher: Fetcher, practiceId: string, engagementId: string): Promise<PayerOffer | undefined> {
	const response = await fetcher(...routeRequest(OFFER, { practiceId, engagementId }));
	await ensureOk(response);
	const body = await readRoute(OFFER, response);
	return body.offer;
}

export async function recordPayer(fetcher: Fetcher, practiceId: string, engagementId: string, request: PayerRequest): Promise<PayerPeriod> {
	const response = await fetcher(
		...routeRequest(RECORD, { practiceId, engagementId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) })
	);
	await ensureOk(response);
	return readRoute(RECORD, response);
}

export async function endPayer(fetcher: Fetcher, practiceId: string, engagementId: string, periodId: string, effectiveTo: string): Promise<PayerPeriod> {
	const response = await fetcher(
		...routeRequest(END, { practiceId, engagementId, periodId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ effectiveTo }) })
	);
	await ensureOk(response);
	return readRoute(END, response);
}

/**
Asks the payer, now, whether the Client is covered. The answer, including a payer that could not be reached, comes back on the period; a refusal to ask at all (no agreement accepted, no NPI) is thrown with its message.
*/
export async function checkEligibility(fetcher: Fetcher, practiceId: string, engagementId: string, periodId: string): Promise<PayerPeriod> {
	const response = await fetcher(...routeRequest(CHECK, { practiceId, engagementId, periodId }));
	await ensureOk(response);
	return readRoute(CHECK, response);
}
