/**
 * Who pays for an Engagement's care (#3466): the reads and writes behind the
 * Payer section of the Engagement record. The server is the authority on
 * every rule here; the refusals come back keyed to the field they name.
 */
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import type { ReadonlyNonEmpty } from './nonEmpty.js';
import { readJson } from './readJson.js';

export type PayerKind = 'private_pay' | 'medicaid_ffs' | 'medicaid_managed_care' | 'tricare' | 'commercial';
export type PayerSex = 'F' | 'M' | 'U';

export type EligibilityOutcome = 'covered' | 'not_covered' | 'plan_not_enrolled' | 'failed' | 'refused';

/**
What the last Eligibility check said, in the server's plain words, with the next step. The raw response is never sent.
*/
export interface EligibilityResult {
	outcome: EligibilityOutcome;
	reason?: string;
	message: string;
	planName?: string;
	coverageFrom?: string;
	coverageThrough?: string;
	checkedAt?: string;
}

export interface PayerPeriod {
	id: string;
	kind: PayerKind;
	jurisdiction?: string;
	plan?: string;
	planName?: string;
	memberId?: string;
	sex?: PayerSex;
	effectiveFrom: string;
	effectiveTo?: string;
	confirmed: boolean;
	/**
	When the check that confirmed it ran, RFC 3339; absent while it is not confirmed.
	*/
	confirmedAt?: string;
	lastCheck?: EligibilityResult;
}

export interface PayerRequest {
	kind: PayerKind;
	jurisdiction: string;
	plan: string;
	memberId: string;
	sex: string;
	effectiveFrom: string;
}

export interface PayerOffer {
	kind: PayerKind;
	jurisdiction?: string;
	plan?: string;
	planName?: string;
	memberId: string;
	sex?: PayerSex;
}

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

export function payerPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/payer-periods`;
}

async function readJSON<Body>(response: Response): Promise<Body> {
	if (!response.ok) throw await refusalError(response);
	return readJson(response);
}

export async function loadPayerPeriods(fetcher: Fetcher, practiceId: string, engagementId: string): Promise<PayerPeriod[]> {
	const body = await readJSON<{ items: PayerPeriod[] }>(await fetcher(payerPath(practiceId, engagementId)));
	return body.items;
}

/**
What the last Payer of the same Client's earlier work could be copied from, or undefined for nothing.
*/
export async function loadPayerOffer(fetcher: Fetcher, practiceId: string, engagementId: string): Promise<PayerOffer | undefined> {
	const body = await readJSON<{ offer?: PayerOffer }>(
		await fetcher(`/api/practices/${practiceId}/engagements/${engagementId}/payer-offer`)
	);
	return body.offer;
}

export async function recordPayer(fetcher: Fetcher, practiceId: string, engagementId: string, request: PayerRequest): Promise<PayerPeriod> {
	return readJSON(
		await fetcher(payerPath(practiceId, engagementId), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(request)
		})
	);
}

export async function endPayer(fetcher: Fetcher, practiceId: string, engagementId: string, periodId: string, effectiveTo: string): Promise<PayerPeriod> {
	return readJSON(
		await fetcher(`${payerPath(practiceId, engagementId)}/${periodId}/end`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ effectiveTo })
		})
	);
}

/**
Asks the payer, now, whether the Client is covered. The answer, including a payer that could not be reached, comes back on the period; a refusal to ask at all (no agreement accepted, no NPI) is thrown with its message.
*/
export async function checkEligibility(fetcher: Fetcher, practiceId: string, engagementId: string, periodId: string): Promise<PayerPeriod> {
	return readJSON(await fetcher(`${payerPath(practiceId, engagementId)}/${periodId}/eligibility-check`, { method: 'POST' }));
}
