import {
	groupBills,
	jurisdictionName,
	jurisdictionSlug,
	jurisdictionPath,
	type Jurisdiction,
	type ListedBill
} from '#lib/legislation.js';
import { defineSearchPage, type SearchPage, type SearchPageSource } from '#lib/searchPage.js';
import { STATE_NAMES } from '#lib/states.js';

/**
 * What each state's Medicaid program pays a doula (#3326), the general form of the New York tool
 * (#3086). A state's fees are a list of services, each paid per visit, per birth or per unit of
 * time, with a cap and a rate for each region the state prices by, so one table and one calculator
 * serve every state. Money is whole cents. The figures are in medicaidFeeStates.ts.
 */

export const MEDICAID_FEES_PATH = '/tools/medicaid-doula-fees';

/**
 * Where a state stands. `fee-schedule`: Medicaid pays doulas and the state publishes the rate.
 * `managed-care`: Medicaid pays doulas, but through its health plans at rates they set, or at a rate
 * the state does not publish. `not-yet-live`: a law or plan amendment says Medicaid will pay, and
 * it does not yet. `no-benefit`: Medicaid does not pay doulas. `unconfirmed`: the state's own
 * documents did not settle it.
 */
export type FeeStatus = 'fee-schedule' | 'managed-care' | 'not-yet-live' | 'no-benefit' | 'unconfirmed';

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
	// The rate by region id.
	cents: Record<string, number>;
}

export interface FeeSection {
	heading: string;
	paragraphs: string[];
}

export interface StateFees {
	code: string;
	status: FeeStatus;
	// What the program is called there, when it has its own name.
	program?: string;
	// The opening paragraphs, plain facts.
	intro: string[];
	// A notice above the table, such as what a managed care plan pays.
	notice?: string;
	regions: Region[];
	services: FeeService[];
	// The day the rates took effect, as a page prints it.
	effectiveDate?: string;
	// Any other section the state needs, such as which counties are New York City.
	sections?: FeeSection[];
	// The legislature's own page for finding a member.
	findLegislator?: { url: string; name: string };
	sources: SearchPageSource[];
	updated: string;
}

export const ONE_REGION: Region[] = [{ id: 'all', label: 'Rate' }];

// The order the hub groups states in.
export const STATUS_ORDER: FeeStatus[] = ['fee-schedule', 'managed-care', 'not-yet-live', 'no-benefit', 'unconfirmed'];

export const STATUS_HEADINGS: Record<FeeStatus, string> = {
	'fee-schedule': 'Medicaid pays doulas, at a rate the state publishes',
	'managed-care': 'Medicaid pays doulas through its health plans',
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
	return status === 'fee-schedule' || status === 'managed-care';
}

// A typed or pasted count, as a whole number from 0 to the service's cap.
export function clampCount(service: FeeService, count: number): number {
	if (!Number.isFinite(count)) return 0;
	const whole = Math.max(0, Math.trunc(count));
	return service.max === undefined ? whole : Math.min(service.max, whole);
}

export function lineCents(service: FeeService, region: string, count: number): number {
	return clampCount(service, count) * (service.cents[region] ?? 0);
}

export function totalCents(fees: StateFees, region: string, counts: Record<string, number>): number {
	return fees.services.reduce((sum, service) => sum + lineCents(service, region, counts[service.id] ?? 0), 0);
}

// The most one pregnancy can pay, or nothing when a service has no cap.
export function maximumCents(fees: StateFees, region: string): number | undefined {
	if (fees.services.length === 0 || fees.services.some((service) => service.max === undefined)) return undefined;
	return totalCents(fees, region, Object.fromEntries(fees.services.map((service) => [service.id, service.max ?? 0])));
}

const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatCents(cents: number): string {
	return DOLLARS.format(cents / 100);
}

/**
 * Throws when a state's figures cannot be printed: a fee-schedule state with no service, a service
 * with no rate for a region, or a state outside the list. A mistake fails the build.
 */
export function checkStates(list: StateFees[]): StateFees[] {
	const seen = new Set<string>();
	for (const fees of list) {
		if (STATE_NAMES[fees.code] === undefined) throw new Error(`Medicaid fees: ${fees.code} is not a state.`);
		if (seen.has(fees.code)) throw new Error(`Medicaid fees: ${fees.code} is listed twice.`);
		seen.add(fees.code);
		if (fees.status === 'fee-schedule' && fees.services.length === 0) {
			throw new Error(`Medicaid fees: ${fees.code} has a fee schedule and no service.`);
		}
		for (const service of fees.services) {
			for (const region of fees.regions) {
				if (!Number.isInteger(service.cents[region.id])) {
					throw new Error(`Medicaid fees: ${fees.code} ${service.id} has no rate for ${region.id}.`);
				}
			}
		}
	}
	return list.toSorted((a, b) => stateName(a.code).localeCompare(stateName(b.code)));
}

function titleOf(fees: StateFees): string {
	const name = stateName(fees.code);
	if (fees.status === 'fee-schedule') return `How much ${name} Medicaid pays a doula`;
	if (fees.status === 'managed-care') return `How ${name} Medicaid pays a doula`;
	if (fees.status === 'not-yet-live') return `When ${name} Medicaid starts paying doulas`;
	return `Does ${name} Medicaid pay for a doula?`;
}

function descriptionOf(fees: StateFees): string {
	const name = stateName(fees.code);
	if (fees.status === 'fee-schedule') {
		return `What ${name} Medicaid's fee-for-service schedule pays a doula, from the state's own documents, with a calculator. You can use it without signing up.`;
	}
	if (fees.status === 'managed-care') {
		return `How ${name} Medicaid pays a doula through its health plans, from the state's own documents.`;
	}
	return `Whether ${name} Medicaid pays for doula care, the bills about doulas in ${name}, and who to write to.`;
}

export function statePage(fees: StateFees): SearchPage {
	return defineSearchPage({
		path: statePath(fees.code),
		related: [MEDICAID_FEES_PATH, jurisdictionPath(fees.code)],
		title: titleOf(fees),
		description: descriptionOf(fees),
		updated: fees.updated,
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
		list.toSorted((a, b) => Number(namesMedicaid(b)) - Number(namesMedicaid(a)));
	return [...medicaidFirst(groups.open), ...medicaidFirst(groups.law)].slice(0, count);
}

export function namesMedicaid(bill: Pick<ListedBill, 'title' | 'description'>): boolean {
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
	return `I'm a doula in [your town], and I'm writing to ask you to sponsor a bill that has ${name} Medicaid pay for doula care. Medicaid in ${where} already pays for it. A doula is with a family through pregnancy, the birth and the weeks after, and a family on Medicaid in ${name} has to pay for that out of pocket now. I'd be glad to talk about what it would take. Thank you for reading.`;
}
