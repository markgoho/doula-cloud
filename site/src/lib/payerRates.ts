import file from './payerRates.json';

/**
 * The facts about what a payer pays a doula for (ADR-0074, #3462): the payer and its jurisdiction, each
 * service's codes and modifiers, its rates in cents by region and effective date, its limits, and the
 * sources with the date each was read. The BFF owns the file (api/internal/payerrates/rates.json) and
 * payerRates.json is a generated copy; payerRates.spec.ts fails the build when the two differ.
 */

export interface RateRow {
	region: string;
	cents: number;
	effectiveFrom: string;
	effectiveTo?: string;
}

// How long a limit counts over: a pregnancy, a calendar year, a day, or a run of days or months.
export type RateSpan =
	| { per: 'pregnancy' | 'year' | 'day' }
	| { per: 'days' | 'months'; length: number; startsAt?: 'first-claim' };

export type RateLimit =
	| ({ kind: 'count'; max: number } & RateSpan)
	| { kind: 'minimum-minutes'; min: number };

export interface RateService {
	id: string;
	codes: string[];
	modifiers: string[];
	unit: string;
	limits: RateLimit[];
	rates: RateRow[];
}

// A shared cap: so many of the services, or so much paid for them.
export type RatePool = { id: string; serviceIds: string[] } & ({ max: number } | { maxCents: number }) & RateSpan;

export interface RateSource {
	url: string;
	title: string;
	checked: string;
}

export interface Payer {
	id: string;
	name: string;
	kind: 'medicaid' | 'commercial' | 'managed-care';
	jurisdiction?: string;
	status: string;
	regions: string[];
	services: RateService[];
	pools: RatePool[];
	sources: RateSource[];
	checkedOn: string;
	recheckBy: string;
}

export const PAYERS: Payer[] = (file as { payers: Payer[] }).payers;

export function medicaidPayer(jurisdiction: string): Payer | undefined {
	return PAYERS.find((payer) => payer.kind === 'medicaid' && payer.jurisdiction === jurisdiction);
}

// The rate in force for a region on a date of service (an ISO date): a superseded row stays in the
// file, and the row whose dates hold the day answers.
export function rateOn(service: RateService, region: string, date: string): number | undefined {
	return service.rates.find(
		(rate) => rate.region === region && rate.effectiveFrom <= date && (rate.effectiveTo === undefined || date <= rate.effectiveTo)
	)?.cents;
}

// The codes as a person says them: one code, or "59409, 59514 or 59612", then the modifiers.
export function codeOf(service: Pick<RateService, 'codes' | 'modifiers'>): string | undefined {
	const { codes, modifiers } = service;
	if (codes.length === 0) return undefined;
	const joined = codes.length === 1 ? codes[0] : `${codes.slice(0, -1).join(', ')} or ${codes.at(-1)}`;
	if (modifiers.length === 0) return joined;
	return codes.length > 1 ? `${joined} with ${modifiers.join(' ')}` : `${joined} ${modifiers.join(' ')}`;
}

// The most a service pays in one pregnancy or year, when the file names a count limit. A day's limit is not that.
export function countLimit(service: Pick<RateService, 'limits'>): number | undefined {
	for (const limit of service.limits) if (limit.kind === 'count' && limit.per !== 'day') return limit.max;
	return undefined;
}

export function pastRecheck(date: string): string[] {
	return PAYERS.filter((payer) => payer.recheckBy < date).map((payer) => payer.id);
}
