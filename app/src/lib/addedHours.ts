/**
 * Care added to a signed Contract: hours (#4284), or care at one price
 * (ADR-0090). Staff add it, the Client agrees to it in the portal, and each
 * agreed part has its own signed PDF.
 */
import type { ContractsAddedHours } from './bff.generated.js';
import { fetchBlob } from './blobDownload.js';
import { readRoute, readRouteAlso, routePath, routeRequest } from './bffRoute.js';
import { CONTRACT_CHANGED, type Contract } from './contract.js';
import type { EngagementReference } from './engagementDetail.js';
import type { Fetcher } from './fetcher.js';
import { RefusalError, refusalError, type FormError } from './formErrors.js';
import { balanceLine, type EngagementHours, type HoursBalance } from './hours.js';
import { hoursPriceCents, hoursToMinutes, minutesToHours } from './rates.js';

export type AddedHours = ContractsAddedHours;

const ADD = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/added-hours' as const;
const WITHDRAW = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/added-hours/{addedHoursId}/withdraw' as const;
const PDF = 'GET /api/practices/{practiceId}/engagements/{engagementId}/contract/added-hours/{addedHoursId}/pdf' as const;
const CLIENT_SIGN = 'POST /api/portal/engagements/{engagementId}/contract/added-hours/sign' as const;
const CLIENT_PDF = 'GET /api/portal/engagements/{engagementId}/contract/added-hours/{addedHoursId}/pdf' as const;

export const ADDED_HOURS_FIELD_IDS = { minutes: 'added-hours', overnightMinutes: 'added-overnight-hours' } as const;

export interface AskedHours {
	minutes?: number;
	overnightMinutes?: number;
}

/**
What is sent to be added: hours at the Contract's own rates, hours at rates of their own, or a description at one price.
*/
export interface AskedCare extends AskedHours {
	description?: string;
	amountCents?: number;
	hourlyCents?: number;
	overnightHourlyCents?: number;
}

/**
Refused because the Contract moved under the form. It carries the Contract as it is now.
*/
export class ContractMoved extends RefusalError {
	readonly contract: Contract;

	constructor(refusal: RefusalError, contract: Contract) {
		super(refusal.message, refusal.details, refusal.status, refusal.code);
		this.contract = contract;
	}
}

/**
What was added, as a person says it: its description, or its hours, "10 more hours", and where there are two rates "10 more hours, daytime" and "8 hours overnight".
*/
export function addedCareWords({ description, minutes = 0, overnightMinutes }: Pick<AddedHours, 'description' | 'minutes' | 'overnightMinutes'>): string {
	if (description) return description;
	const more = `${minutesToHours(minutes)} more ${minutes === 60 ? 'hour' : 'hours'}`;
	if (overnightMinutes === undefined) return more;
	const overnight = minutes === 0 ? 'more ' : '';
	const words = `${minutesToHours(overnightMinutes)} ${overnight}${overnightMinutes === 60 ? 'hour' : 'hours'} overnight`;
	return [minutes > 0 ? `${more}, daytime` : '', overnightMinutes > 0 ? words : ''].filter(Boolean).join(', and ');
}

export function waitingHours(contract: Contract | undefined | null): AddedHours | undefined {
	return contract?.addedHours?.find((added) => added.state === 'waiting');
}

export function agreedHours(contract: Contract | undefined | null): AddedHours[] {
	return (contract?.addedHours ?? []).filter((added) => added.state === 'agreed');
}

/**
What the hours asked for add to the price, worked the way the BFF works it: the difference between two totals.
*/
export function addedPriceCents(asked: AskedHours, contract: Contract, balances: EngagementHours['balances']): number {
	const { hourlyCents = 0, overnightHourlyCents = 0 } = contract.postpartumHours ?? {};
	const more = (kinds: readonly string[], minutes: number, cents: number) => {
		const bought = balances.find((balance) => kinds.includes(balance.kind))?.boughtMinutes ?? 0;
		return hoursPriceCents(bought + minutes, cents) - hoursPriceCents(bought, cents);
	};
	return more(['any', 'daytime'], asked.minutes ?? 0, hourlyCents) + more(['overnight'], asked.overnightMinutes ?? 0, overnightHourlyCents);
}

/**
What is left of each kind of hours asked for, once these are agreed: "Overnight: 64 hours left".
*/
export function leftWithThese(asked: AskedHours, balances: readonly HoursBalance[]): string {
	return balances
		.flatMap((balance) => {
			const more = (balance.kind === 'overnight' ? asked.overnightMinutes : asked.minutes) ?? 0;
			const left = balance.leftMinutes - balance.overMinutes + more;
			return more === 0 ? [] : [balanceLine({ ...balance, leftMinutes: Math.max(left, 0), overMinutes: Math.max(-left, 0) })];
		})
		.join(', ');
}

const isBlank = (typed: string) => Number(typed) === 0;

export function askedHours(typed: { hours: string; overnightHours: string }, hasOvernight: boolean): AskedHours | FormError[] {
	const asked: AskedHours = { minutes: hoursToMinutes(typed.hours), overnightMinutes: hasOvernight ? hoursToMinutes(typed.overnightHours) : undefined };
	const errors: FormError[] = [];
	if (asked.minutes === undefined && (!hasOvernight || !isBlank(typed.hours) || isBlank(typed.overnightHours))) {
		errors.push({ message: 'Enter the hours, to the nearest quarter of an hour', targetId: ADDED_HOURS_FIELD_IDS.minutes });
	}
	if (hasOvernight && asked.overnightMinutes === undefined && !isBlank(typed.overnightHours)) {
		errors.push({ message: 'Enter the overnight hours, to the nearest quarter of an hour', targetId: ADDED_HOURS_FIELD_IDS.overnightMinutes });
	}
	return errors.length > 0 ? errors : asked;
}

export async function addHours(fetcher: Fetcher, reference: EngagementReference, asked: AskedCare, contractAmountCents: number): Promise<Contract> {
	const response = await fetcher(
		...routeRequest(ADD, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ...asked, contractAmountCents })
		})
	);
	if (response.ok) return readRoute(ADD, response);
	const refusal = await refusalError(response.clone());
	if (refusal.code !== CONTRACT_CHANGED) throw refusal;
	const { conflict } = await readRouteAlso(ADD, response);
	throw new ContractMoved(refusal, conflict);
}

export async function withdrawHours(fetcher: Fetcher, reference: EngagementReference, addedHoursId: string): Promise<Contract> {
	const response = await fetcher(...routeRequest(WITHDRAW, { ...reference, addedHoursId }));
	if (!response.ok) throw await refusalError(response);
	return readRoute(WITHDRAW, response);
}

export function downloadAddedHoursPdf(fetcher: Fetcher, reference: EngagementReference, addedHoursId: string): Promise<Blob> {
	return fetchBlob(fetcher, routePath(PDF, { ...reference, addedHoursId }));
}

export function downloadClientAddedHoursPdf(fetcher: Fetcher, engagementId: string, addedHoursId: string): Promise<Blob> {
	return fetchBlob(fetcher, routePath(CLIENT_PDF, { engagementId, addedHoursId }));
}

export async function signAddedHours(
	fetcher: Fetcher,
	engagementId: string,
	addedHoursId: string,
	fullLegalName: string,
	isAttestation: boolean
): Promise<{ hasChanged: boolean; contract: Contract }> {
	const response = await fetcher(
		...routeRequest(CLIENT_SIGN, { engagementId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ fullLegalName, attestation: isAttestation, addedHoursId })
		})
	);
	if (response.ok) return { hasChanged: false, contract: await readRoute(CLIENT_SIGN, response) };
	const refusal = await refusalError(response.clone());
	if (refusal.code !== CONTRACT_CHANGED) throw refusal;
	const { conflict } = await readRouteAlso(CLIENT_SIGN, response);
	return { hasChanged: true, contract: conflict };
}
