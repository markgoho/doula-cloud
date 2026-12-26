import {
	groupBills,
	jurisdictionName,
	jurisdictionSlug,
	jurisdictionPath,
	type Jurisdiction,
	type ListedBill
} from '#lib/legislation.js';
import { defineSearchPage, sinceLaunch, type SearchPage, type SearchPageSource } from '#lib/searchPage.js';
import { STATE_NAMES } from '#lib/states.js';

/**
 * What each state's Medicaid program pays a doula (#3326), the general form of the New York tool
 * (#3086). A state's fees are a list of services, each paid per visit, per birth or per unit of
 * time, with a cap and a rate for each region the state prices by, so one table and one calculator
 * serve every state. Money is whole cents. The figures are in medicaidFeeStates.ts.
 */

export const MEDICAID_FEES_PATH = '/tools/medicaid-doula-fees';

/**
 * Where a state stands. `fee-schedule`: Medicaid pays doulas and the rate is printed here, read from
 * the state's own documents. `covered`: Medicaid pays doulas, and the rate is not printed here,
 * because the state's plans set it or its schedule could not be read. `not-yet-live`: a law or plan
 * amendment says Medicaid will pay, and it does not yet. `no-benefit`: Medicaid does not pay
 * doulas. `unconfirmed`: the sources did not settle it.
 */
export type FeeStatus = 'fee-schedule' | 'covered' | 'not-yet-live' | 'no-benefit' | 'unconfirmed';

export interface Region {
	id: string;
	label: string;
}

export interface FeeService {
	// The calculator's field id, unique within the state.
	id: string;
	label: string;
	// The billing code, with a modifier when the schedule names one.
	code?: string;
	// A line under the label: how long, where, and how many.
	detail?: string;
	// What one is called in the calculator's sum, one and many. A service paid at most once is a
	// checkbox, "Include the <unit>".
	unit: string;
	units: string;
	// The calculator's label for a count, and a hint under it, when the label alone is not enough.
	countLabel?: string;
	countHint?: string;
	// The most the schedule pays in one pregnancy. Absent when it names no cap.
	max?: number;
	// False for a row the table shows and the calculator leaves out, such as an alternative to a
	// package the calculator adds up.
	isCounted?: boolean;
	// The rate by region id.
	cents: Record<string, number>;
}

// A cap shared by several services, such as eight visits before and after the birth together.
export interface Pool {
	ids: string[];
	max: number;
	units: string;
}

export interface FeeSection {
	heading: string;
	paragraphs: string[];
}

export interface StateFees {
	code: string;
	status: FeeStatus;
	// The opening paragraphs, plain facts.
	intro: string[];
	// A notice above the table, such as what a managed care plan pays.
	notice?: string;
	regions: Region[];
	services: FeeService[];
	pools?: Pool[];
	// False where the services are alternatives a sum would get wrong: the table alone is shown.
	hasCalculator?: boolean;
	// The table's last row, the most one pregnancy pays, with this label. Absent, there is no such row.
	maximumLabel?: string;
	// The table's caption.
	caption?: string;
	// Any other section the state needs, such as which counties are New York City.
	sections?: FeeSection[];
	// The legislature's own page for finding a member.
	findLegislator?: { url: string; name: string };
	sources: SearchPageSource[];
	updated: string;
}

export const ONE_REGION: Region[] = [{ id: 'all', label: 'Rate' }];

// The order the hub groups states in.
export const STATUS_ORDER: FeeStatus[] = ['fee-schedule', 'covered', 'not-yet-live', 'no-benefit', 'unconfirmed'];

export const STATUS_HEADINGS: Record<FeeStatus, string> = {
	'fee-schedule': 'Medicaid pays doulas, and the rate is here',
	covered: "Medicaid pays doulas, and the rate isn't shown here",
	'not-yet-live': "A law says Medicaid will pay doulas, and it doesn't yet",
	'no-benefit': "Medicaid doesn't pay doulas",
	unconfirmed: 'Not settled yet'
};

export function stateName(code: string): string {
	return jurisdictionName(code);
}

export function statePath(code: string): string {
	return `${MEDICAID_FEES_PATH}/${jurisdictionSlug(code)}`;
}

export function isPaying(status: FeeStatus): boolean {
	return status === 'fee-schedule' || status === 'covered';
}

export function hasCalculator(fees: StateFees): boolean {
	return fees.services.length > 0 && fees.hasCalculator !== false;
}

export function countedServices(fees: StateFees): FeeService[] {
	return fees.services.filter((service) => service.isCounted !== false);
}

// A typed or pasted count, as a whole number from 0 to the service's cap.
export function clampCount(service: FeeService, count: number): number {
	if (!Number.isFinite(count)) return 0;
	const whole = Math.max(0, Math.trunc(count));
	return service.max === undefined ? whole : Math.min(service.max, whole);
}

/**
 * Every counted service's count, each held to its own cap, and then to the caps it shares: a pool's
 * services take what is left of it in the order the table lists them.
 */
export function clampCounts(fees: StateFees, typed: Record<string, number>): Record<string, number> {
	return Object.fromEntries(clampedEntries(fees, typed).map((entry) => [entry.service.id, entry.count]));
}

function clampedEntries(fees: StateFees, typed: Record<string, number>): { service: FeeService; count: number }[] {
	const entries = countedServices(fees).map((service) => ({ service, count: clampCount(service, typed[service.id] ?? 0) }));
	const pools = fees.pools ?? [];
	for (const pool of pools) fillPool(pool, entries);
	return entries;
}

function fillPool(pool: Pool, entries: { service: FeeService; count: number }[]): void {
	let left = pool.max;
	for (const entry of entries) {
		if (!pool.ids.includes(entry.service.id)) continue;
		entry.count = Math.min(entry.count, left);
		left -= entry.count;
	}
}

// The pool whose cap a typed set of counts still goes over with each held to its own, if any.
export function overflowingPool(fees: StateFees, typed: Record<string, number>): Pool | undefined {
	return (fees.pools ?? []).find(
		(pool) =>
			countedServices(fees)
				.filter((service) => pool.ids.includes(service.id))
				.reduce((sum, service) => sum + clampCount(service, typed[service.id] ?? 0), 0) > pool.max
	);
}

export function lineCents(service: FeeService, region: string, count: number): number {
	return count * (service.cents[region] ?? 0);
}

export function totalCents(fees: StateFees, region: string, typed: Record<string, number>): number {
	return clampedEntries(fees, typed).reduce((sum, entry) => sum + lineCents(entry.service, region, entry.count), 0);
}

// The most one pregnancy can pay: every counted service at its cap, a pool filled with its best-paid
// services first. Nothing when a counted service has no cap.
export function maximumCents(fees: StateFees, region: string): number | undefined {
	const services = countedServices(fees);
	if (services.length === 0 || services.some((service) => service.max === undefined)) return undefined;
	const byRate = services.toSorted((a, b) => lineCents(b, region, 1) - lineCents(a, region, 1));
	return totalCents({ ...fees, services: byRate }, region, Object.fromEntries(services.map((service) => [service.id, Number.MAX_SAFE_INTEGER])));
}

const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatCents(cents: number): string {
	return DOLLARS.format(cents / 100);
}

/**
 * Throws when a state cannot be printed: one outside the list or listed twice, one with no source, a
 * fee-schedule state with no service, a service with no rate for a region, a pool naming a service
 * the state does not have, or a maximum row with no maximum. A mistake fails the build.
 */
/**
 * Refuses a list the pages cannot print, and sorts it by name. `calculatorSlugs` is the hand list the
 * route matcher reads (medicaidCalculatorStates.ts), which has to name exactly the states with a calculator.
 */
export function checkStates(list: StateFees[], calculatorSlugs: readonly string[]): StateFees[] {
	const seen = new Set<string>();
	for (const fees of list) {
		if (!Object.hasOwn(STATE_NAMES, fees.code)) throw new Error(`Medicaid fees: ${fees.code} is not a state.`);
		if (seen.has(fees.code)) throw new Error(`Medicaid fees: ${fees.code} is listed twice.`);
		seen.add(fees.code);
		if (fees.status !== 'unconfirmed' && fees.sources.length === 0) throw new Error(`Medicaid fees: ${fees.code} names no source.`);
		if (fees.status === 'fee-schedule' && fees.services.length === 0) {
			throw new Error(`Medicaid fees: ${fees.code} has a fee schedule and no service.`);
		}
		for (const service of fees.services) {
			for (const region of fees.regions) {
				if (!Number.isSafeInteger(service.cents[region.id])) {
					throw new TypeError(`Medicaid fees: ${fees.code} ${service.id} has no rate for ${region.id}.`);
				}
			}
		}
		const ids = new Set(fees.services.map((service) => service.id));
		const pools = fees.pools ?? [];
		for (const pool of pools) {
			const missing = pool.ids.find((id) => !ids.has(id));
			if (missing !== undefined) throw new Error(`Medicaid fees: ${fees.code} pools ${missing}, which it does not list.`);
		}
		if (fees.maximumLabel !== undefined && fees.regions.some((region) => maximumCents(fees, region.id) === undefined)) {
			throw new Error(`Medicaid fees: ${fees.code} has a maximum row and an uncapped service.`);
		}
	}
	const withCalculator = list.filter((fees) => hasCalculator(fees)).map((fees) => jurisdictionSlug(fees.code));
	if (withCalculator.toSorted((a, b) => a.localeCompare(b)).join(',') !== [...calculatorSlugs].toSorted((a, b) => a.localeCompare(b)).join(',')) {
		throw new Error(
			`Medicaid fees: the calculator route lists ${calculatorSlugs.join(', ')}, and the states with a calculator are ${withCalculator.join(', ')}.`
		);
	}
	return list.toSorted((a, b) => stateName(a.code).localeCompare(stateName(b.code)));
}

function titleOf(fees: StateFees): string {
	const name = stateName(fees.code);
	if (fees.status === 'fee-schedule') return `How much ${name} Medicaid pays a doula`;
	if (fees.status === 'covered') return `How ${name} Medicaid pays a doula`;
	if (fees.status === 'not-yet-live') return `When ${name} Medicaid starts paying doulas`;
	return `Does ${name} Medicaid pay for a doula?`;
}

function descriptionOf(fees: StateFees): string {
	const name = stateName(fees.code);
	if (fees.status === 'fee-schedule') {
		return hasCalculator(fees)
			? `What ${name} Medicaid pays a doula, read from the state's own documents, with a calculator. You can use it without signing up.`
			: `What ${name} Medicaid pays a doula, read from the state's own documents.`;
	}
	if (fees.status === 'covered') return `How ${name} Medicaid pays a doula, and where the state publishes the rate.`;
	if (fees.status === 'not-yet-live') return `When ${name} Medicaid starts paying doulas, and the law that says it will.`;
	if (fees.status === 'unconfirmed') return `Whether ${name} Medicaid pays for doula care, and the bills about doulas in ${name}.`;
	return `Whether ${name} Medicaid pays for doula care, the bills about doulas in ${name}, and who to write to.`;
}

export function statePage(fees: StateFees): SearchPage {
	return defineSearchPage({
		path: statePath(fees.code),
		related: [MEDICAID_FEES_PATH, jurisdictionPath(fees.code)],
		title: titleOf(fees),
		description: descriptionOf(fees),
		updated: sinceLaunch(fees.updated),
		sources: fees.sources
	});
}

/**
 * A state's bills about doulas from the weekly snapshot that a reader can still do something about:
 * the open ones, then those that became law, the ones that name Medicaid first in each.
 */
export function billsToShow(place: Jurisdiction | undefined, count = 5): ListedBill[] {
	if (place === undefined) return [];
	const groups = groupBills(place.bills);
	const medicaidFirst = (list: ListedBill[]): ListedBill[] =>
		list.toSorted((a, b) => Number(isAboutMedicaid(b)) - Number(isAboutMedicaid(a)));
	return [...medicaidFirst(groups.open), ...medicaidFirst(groups.law)].slice(0, count);
}

export function isAboutMedicaid(bill: Pick<ListedBill, 'title' | 'description'>): boolean {
	return /medicaid|medical assistance|medi-cal|masshealth/i.test(`${bill.title} ${bill.description}`);
}

/**
 * The note a reader in a state that does not pay doulas can send a legislator. The count is of the
 * states this tool lists as paying, so the note says nothing the pages do not.
 */
export function legislatorNote(code: string, paying: string[]): string {
	const name = stateName(code);
	const states = paying.filter((other) => other !== 'DC').length;
	const where = `${states} ${states === 1 ? 'state' : 'states'}${paying.includes('DC') ? ' and DC' : ''}`;
	return `I'm a doula in [your town], and I'm writing to ask you to sponsor a bill that has ${name} Medicaid pay for doula care. Medicaid in ${where} already pays for it. A doula is with a family through pregnancy, the birth and the weeks after, and Medicaid in ${name} doesn't pay for it now. I'd be glad to talk about what it would take. Thank you for reading.`;
}
