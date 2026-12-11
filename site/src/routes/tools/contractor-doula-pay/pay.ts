/**
 * The contractor pay arithmetic (#3091), in one place. The fixed worked
 * example and the calculator both read it, so no figure is typed twice.
 * Money is whole cents in integers, and a percentage is whole basis points
 * (hundredths of a percent), so nothing is ever a float.
 */

export type SplitKind = 'percent' | 'flat';

// Entries past these are counted as the limit, so a pasted number cannot overflow.
export const MAX_FEE_CENTS = 100_000_000;
export const MAX_CLIENTS = 1000;
const BASIS_POINTS_IN_WHOLE = 10_000;

export interface Split {
	kind: SplitKind;
	// Basis points of the fee when `kind` is "percent", cents when it is "flat".
	value: number;
}

export interface Pay {
	contractorCents: number;
	agencyCents: number;
}

export interface MonthlyPay extends Pay {
	clients: number;
	perClient: Pay;
}

// A typed amount times 100, rounded to a whole number. The product is
// trimmed to 15 digits first, so 1.005 * 100 reads as 100.5 and not 100.49999.
function hundredths(typed: number): number {
	const product = Number((typed * 100).toPrecision(15));
	return Math.round(product);
}

// Dollars as typed, rounded to the nearest cent and kept from 0 to the limit.
export function dollarsToCents(dollars: number): number {
	if (!Number.isFinite(dollars)) return 0;
	return Math.min(MAX_FEE_CENTS, Math.max(0, hundredths(dollars)));
}

// A percentage as typed, in basis points, kept from 0% to 100%.
export function percentToBasisPoints(percent: number): number {
	if (!Number.isFinite(percent)) return 0;
	return Math.min(BASIS_POINTS_IN_WHOLE, Math.max(0, hundredths(percent)));
}

// A count as typed, a whole number from 0 to the limit.
export function clampClients(count: number): number {
	if (!Number.isFinite(count)) return 0;
	return Math.min(MAX_CLIENTS, Math.max(0, Math.trunc(count)));
}

// What the contractor is paid on one client's fee. A half cent rounds up.
export function contractorCents(feeCents: number, split: Split): number {
	if (split.kind === 'flat') return split.value;
	return Math.floor((feeCents * split.value + BASIS_POINTS_IN_WHOLE / 2) / BASIS_POINTS_IN_WHOLE);
}

export function payPerClient(feeCents: number, split: Split): Pay {
	const contractor = contractorCents(feeCents, split);
	return { contractorCents: contractor, agencyCents: feeCents - contractor };
}

export function payPerMonth(feeCents: number, split: Split, clients: number): MonthlyPay {
	const count = clampClients(clients);
	const perClient = payPerClient(feeCents, split);
	return {
		clients: count,
		perClient,
		contractorCents: perClient.contractorCents * count,
		agencyCents: perClient.agencyCents * count
	};
}

// True when a flat amount is more than the fee, so the agency is out of pocket.
export function isFlatOverFee(feeCents: number, split: Split): boolean {
	return split.kind === 'flat' && split.value > feeCents;
}

// The fixed example the page prints with the script off.
export const EXAMPLE = {
	feeCents: 120_000,
	split: { kind: 'percent', value: 6000 } satisfies Split,
	clients: 5
} as const;

const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatCents(cents: number): string {
	return DOLLARS.format(cents / 100);
}
