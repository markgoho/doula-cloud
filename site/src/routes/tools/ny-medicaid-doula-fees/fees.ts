/**
 * New York Medicaid's fee-for-service doula schedule (#3086), in one place.
 * The fixed table and the calculator both read it, so no figure is typed
 * twice. Money is whole cents in integers.
 *
 * Read from the eMedNY Doula fee schedule on 2026-12-10, effective March 1,
 * 2024. The limits are from the Doula Services Policy Manual, section 14.
 */

export type Region = 'nyc' | 'rest-of-state';

export const REGIONS: readonly { id: Region; label: string }[] = [
	{ id: 'nyc', label: 'New York City' },
	{ id: 'rest-of-state', label: 'Rest of State' }
];

export const PERINATAL_CODE = 'T1032';
export const BIRTH_CODE = 'T1033';

// The day the fee-for-service schedule took effect, as the page prints it.
export const EFFECTIVE_DATE = 'March 1, 2024';

// A perinatal visit is paid only at this length or longer.
export const MIN_VISIT_MINUTES = 30;

// Per pregnancy.
export const MAX_PERINATAL_VISITS = 8;
export const MAX_BIRTHS = 1;

export const RATES_IN_CENTS: Record<Region, { perinatalVisit: number; birth: number }> = {
	nyc: { perinatalVisit: 9375, birth: 75_000 },
	'rest-of-state': { perinatalVisit: 8437, birth: 67_500 }
};

// A typed or pasted count, as a whole number from 0 to the schedule's limit.
export function clampVisits(count: number): number {
	if (!Number.isFinite(count)) return 0;
	return Math.min(MAX_PERINATAL_VISITS, Math.max(0, Math.trunc(count)));
}

export function perinatalCents(region: Region, visits: number): number {
	return clampVisits(visits) * RATES_IN_CENTS[region].perinatalVisit;
}

export function birthCents(region: Region, wasAtBirth: boolean): number {
	return wasAtBirth ? MAX_BIRTHS * RATES_IN_CENTS[region].birth : 0;
}

export function totalCents(region: Region, visits: number, wasAtBirth: boolean): number {
	return perinatalCents(region, visits) + birthCents(region, wasAtBirth);
}

// The most one pregnancy can pay: every visit and the birth.
export function maximumCents(region: Region): number {
	return totalCents(region, MAX_PERINATAL_VISITS, true);
}

const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatCents(cents: number): string {
	return DOLLARS.format(cents / 100);
}
