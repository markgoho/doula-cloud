import { defineSearchPage, type SearchPage, type SearchPageSource } from '#lib/searchPage.js';
import { STATE_NAMES } from '#lib/states.js';

/**
 * The bills that mention doulas (#3242), as scripts/legislation.ts writes
 * them each week to the `data/legislation` branch. The site deploy copies the
 * newest snapshot to src/lib/data/legislation.json before it builds; a build
 * without one, such as a pull request's, has no bills and says so.
 */

export const LEGISLATION_PATH = '/doula-legislation';
export const FEDERAL = 'US';

export type Stage =
	| 'prefiled'
	| 'introduced'
	| 'passed-one-chamber'
	| 'passed-both-chambers'
	| 'law'
	| 'adopted'
	| 'vetoed'
	| 'failed';

export interface TrackedBill {
	id: number;
	jurisdiction: string;
	number: string;
	session: { title: string; yearStart: number; yearEnd: number; adjourned: boolean; special: boolean };
	title: string;
	description: string;
	stage: Stage;
	stageDate: string | null;
	lastAction: { date: string; action: string } | null;
	sponsors: string[];
	officialUrl: string | null;
	legiscanUrl: string;
	final: boolean;
}

export interface Snapshot {
	checkedOn: string;
	source: { name: string; url: string; license: string; licenseUrl: string };
	bills: TrackedBill[];
}

/**
A plain-English note on one bill, or the reason it is left off.
*/
export interface BillNote {
	note?: string;
	exclude?: string;
}

export const STAGE_LABELS: Record<Stage, string> = {
	prefiled: 'Filed before the session',
	introduced: 'Introduced',
	'passed-one-chamber': 'Passed one chamber',
	'passed-both-chambers': 'Passed both chambers, not yet law',
	law: 'Became law',
	adopted: 'Adopted',
	vetoed: 'Vetoed',
	failed: 'Failed'
};

const UTM = { utm_source: 'doula.cloud', utm_medium: 'referral' };

/**
The key a note is filed under: jurisdiction, bill number and the session's first year.
*/
export function noteKey(bill: Pick<TrackedBill, 'jurisdiction' | 'number' | 'session'>): string {
	return `${bill.jurisdiction} ${bill.number} ${bill.session.yearStart}`;
}

export function jurisdictionName(code: string): string {
	if (code === FEDERAL) return 'Congress';
	return STATE_NAMES[code] ?? code;
}

export function jurisdictionSlug(code: string): string {
	if (code === FEDERAL) return 'federal';
	return jurisdictionName(code)
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
}

export function jurisdictionPath(code: string): string {
	return `${LEGISLATION_PATH}/${jurisdictionSlug(code)}`;
}

/**
Whether the bill's own title or summary names doulas, rather than only its text.
*/
export function isAboutDoulas(bill: Pick<TrackedBill, 'title' | 'description'>): boolean {
	return /\bdoula/i.test(`${bill.title} ${bill.description}`);
}

/**
An outside link with the site's referral tag, kept beside the link's own query.
*/
export function withUtm(href: string): string {
	const url = new URL(href);
	for (const [name, value] of Object.entries(UTM)) url.searchParams.set(name, value);
	return url.href;
}

export interface ListedBill extends TrackedBill {
	note?: string;
	href: string;
	isAboutDoulas: boolean;
}

export interface Jurisdiction {
	code: string;
	name: string;
	slug: string;
	path: string;
	bills: ListedBill[];
	// How many name doulas in their title or summary.
	aboutDoulas: number;
}

/**
 * The snapshot's bills with the notes applied, grouped by jurisdiction:
 * Congress first, then each state by name. An excluded bill is dropped.
 */
export function jurisdictions(bills: TrackedBill[], notes: Record<string, BillNote>): Jurisdiction[] {
	const groups = new Map<string, ListedBill[]>();
	for (const bill of bills) {
		const entry = notes[noteKey(bill)];
		if (entry?.exclude !== undefined) continue;
		const listed: ListedBill = {
			...bill,
			...(entry?.note !== undefined && { note: entry.note }),
			href: withUtm(bill.officialUrl ?? bill.legiscanUrl),
			isAboutDoulas: isAboutDoulas(bill)
		};
		groups.set(bill.jurisdiction, [...(groups.get(bill.jurisdiction) ?? []), listed]);
	}
	return [...groups]
		.map(([code, list]) => ({
			code,
			name: jurisdictionName(code),
			slug: jurisdictionSlug(code),
			path: jurisdictionPath(code),
			bills: list,
			aboutDoulas: list.filter((bill) => bill.isAboutDoulas).length
		}))
		.toSorted((a, b) => Number(b.code === FEDERAL) - Number(a.code === FEDERAL) || a.name.localeCompare(b.name));
}

function count(n: number, one: string, many: string): string {
	return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/**
What the hub says beside a place: its bills about doulas, then the ones that only mention them.
*/
export function placeSummary(place: { bills: readonly unknown[]; aboutDoulas: number }): string {
	const mentions = place.bills.length - place.aboutDoulas;
	if (place.aboutDoulas === 0) return count(mentions, 'bill that only mentions doulas', 'bills that only mention doulas');
	const about = count(place.aboutDoulas, 'bill about doulas', 'bills about doulas');
	if (mentions === 0) return about;
	return `${about}, ${count(mentions, 'more that only mentions them', 'more that only mention them')}`;
}

export interface SessionGroup {
	title: string;
	adjourned: boolean;
	about: ListedBill[];
	mentions: ListedBill[];
}

/**
One jurisdiction's bills by session, newest first, each split by whether it names doulas.
*/
export function sessions(bills: ListedBill[]): SessionGroup[] {
	const groups = new Map<string, { yearStart: number; group: SessionGroup }>();
	for (const bill of bills) {
		const found = groups.get(bill.session.title) ?? {
			yearStart: bill.session.yearStart,
			group: { title: bill.session.title, adjourned: bill.session.adjourned, about: [], mentions: [] }
		};
		(bill.isAboutDoulas ? found.group.about : found.group.mentions).push(bill);
		groups.set(bill.session.title, found);
	}
	return groups
		.values()
		.toArray()
		.toSorted((a, b) => b.yearStart - a.yearStart || a.group.title.localeCompare(b.group.title))
		.map(({ group }) => group);
}

/**
The most recent last actions across every jurisdiction, newest first.
*/
export function recentActions(list: Jurisdiction[], count: number): ListedBill[] {
	return list
		.flatMap((jurisdiction) => jurisdiction.bills)
		.flatMap((bill) => (bill.isAboutDoulas && bill.lastAction !== null ? [{ bill, date: bill.lastAction.date }] : []))
		.toSorted((a, b) => b.date.localeCompare(a.date) || a.bill.id - b.bill.id)
		.slice(0, count)
		.map(({ bill }) => bill);
}

/**
The states, DC and territories with no bill on the list, by name.
*/
export function quietJurisdictions(list: Jurisdiction[]): string[] {
	const listed = new Set(list.map((jurisdiction) => jurisdiction.code));
	return Object.entries(STATE_NAMES)
		.filter(([code]) => !listed.has(code))
		.map(([, name]) => name)
		.toSorted((a, b) => a.localeCompare(b));
}

/**
The body a jurisdiction's bills come from, as a sentence names it.
*/
export function legislatureOf(code: string): string {
	if (code === FEDERAL) return 'Congress';
	if (code === 'DC') return 'the DC Council';
	return `the ${jurisdictionName(code)} legislature`;
}

// The day the hub was first written, its `updated` until a snapshot exists.
const WRITTEN_ON = '2026-12-12';

function legiscanSource(snapshot: Snapshot | undefined): SearchPageSource[] {
	if (snapshot === undefined) return [];
	return [{ url: snapshot.source.url, title: 'LegiScan, the bills and their status', checked: snapshot.checkedOn }];
}

export function hubPage(snapshot: Snapshot | undefined): SearchPage {
	return defineSearchPage({
		path: LEGISLATION_PATH,
		related: ['/tools/ny-medicaid-doula-fees', '/how-many-doulas'],
		title: 'Bills about doulas in Congress and the states',
		description:
			"The bills in Congress and every state legislature that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week.",
		updated: snapshot?.checkedOn ?? WRITTEN_ON,
		sources: legiscanSource(snapshot)
	});
}

export function jurisdictionPage(jurisdiction: Jurisdiction, snapshot: Snapshot): SearchPage {
	return defineSearchPage({
		path: jurisdiction.path,
		title: `Bills about doulas in ${jurisdiction.name}`,
		description: `The bills in ${legislatureOf(jurisdiction.code)} that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week.`,
		updated: snapshot.checkedOn,
		sources: legiscanSource(snapshot)
	});
}

/**
The newest snapshot of a glob, or none when the deploy has not copied one in.
*/
export function snapshotOf(files: Record<string, Snapshot>): Snapshot | undefined {
	const snapshot = Object.values(files)[0];
	if (snapshot === undefined) return undefined;
	if (!Array.isArray(snapshot.bills) || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.checkedOn)) {
		throw new Error('src/lib/data/legislation.json is not a legislation snapshot.');
	}
	return snapshot;
}
