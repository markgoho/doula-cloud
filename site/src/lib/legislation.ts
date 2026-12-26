import { defineSearchPage, sinceLaunch, type SearchPage, type SearchPageSource } from '#lib/searchPage.js';
import { formatUpdated } from '#lib/practicePage.js';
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

export interface HistoryStep {
	date: string;
	action: string;
}

export interface TrackedBill {
	id: number;
	jurisdiction: string;
	number: string;
	session: { title: string; yearStart: number; yearEnd: number; adjourned: boolean; special: boolean };
	title: string;
	description: string;
	stage: Stage;
	stageDate: string | null;
	lastAction: HistoryStep | null;
	// Oldest first, the newest steps only. A snapshot older than format 3 has neither.
	history?: HistoryStep[];
	historyCount?: number;
	sponsors: string[];
	officialUrl: string | null;
	legiscanUrl: string;
	final: boolean;
	// Software's one sentence from the bill's text (#3304); a snapshot older than format 4 has none.
	summary?: { text: string | null; impact?: string | null };
	// Bills LegiScan links to this one (#3315); a snapshot older than format 5 has none.
	companions?: Companion[];
}

export interface Companion {
	kind: 'same-as' | 'replaced-by' | 'replaces';
	id: number;
	number: string;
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

/**
A bill's address segment: its number in lowercase and the session's first year, with the session's
ordinal after "special" for a special session, since a state may file the same number there too.
*/
export function billSlug(bill: Pick<TrackedBill, 'number' | 'session'>): string {
	const number = bill.number
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
	const ordinal = /\b(\d+)(?:st|nd|rd|th) special/i.exec(bill.session.title)?.[1];
	let special = '';
	if (bill.session.special) special = ordinal === undefined ? '-special' : `-special-${ordinal}`;
	return `${number}-${bill.session.yearStart}${special}`;
}

/**
A bill's title as a line reads it, without the legislature's closing punctuation.
*/
export function plainTitle(title: string): string {
	return title.replace(/[.;:,]+$/, '');
}

/**
A tracked bill named on another's line: where it is and, for a replaced bill, the day it was replaced.
*/
export interface RelatedBill {
	number: string;
	path: string;
	date?: string;
}

export interface ListedBill extends Omit<TrackedBill, 'history' | 'historyCount' | 'summary'> {
	note?: string;
	// Shown only when the bill has no note of ours.
	summary?: string;
	// What the bill would mean for doulas there, under the summary.
	impact?: string;
	href: string;
	isAboutDoulas: boolean;
	slug: string;
	path: string;
	// Newest first; how many steps the legislature recorded, which may be more than are kept.
	history: HistoryStep[];
	historyCount: number;
	// Another tracked bill took this one's place: it is no entry of its own on a place's page or
	// in the latest actions, but its own page stays.
	replacedBy?: number;
	// A live same-as companion that is shown with this bill, which has the lower id; set on the other.
	companionOf?: number;
	// The tracked bills this one replaced, and its live same-as companions that are shown with it.
	replaces: RelatedBill[];
	sameAs: RelatedBill[];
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

const CHAMBER_BY_PREFIX: Partial<Record<string, string>> = {
	A: 'Assembly',
	AB: 'Assembly',
	H: 'House',
	HB: 'House',
	HF: 'House',
	S: 'Senate',
	SB: 'Senate',
	SF: 'Senate'
};

/**
Which chamber's version a bill number is, from its letters, when they say: "the Senate's version",
or "The Senate's version" where it starts a sentence.
*/
export function chamberVersion(number: string, isSentenceStart = false): string | undefined {
	const chamber = CHAMBER_BY_PREFIX[/^[A-Z]+/i.exec(number)?.[0].toUpperCase() ?? ''];
	if (chamber === undefined) return undefined;
	return `${isSentenceStart ? 'The' : 'the'} ${chamber}'s version`;
}

function related(bill: ListedBill, date?: string): RelatedBill {
	return { number: bill.number, path: bill.path, date };
}

function finalSurvivor(id: number, next: Map<number, number>): number {
	let current = id;
	for (let following = next.get(current); following !== undefined; following = next.get(current)) current = following;
	return current;
}

function byReplacedDate(a: RelatedBill, b: RelatedBill): number {
	return (a.date ?? '').localeCompare(b.date ?? '') || a.path.localeCompare(b.path);
}

function walk(start: number, next: Map<number, number>, settled: Set<number>): { path: number[]; loop: number[] } {
	const path: number[] = [];
	for (let id: number | undefined = start; id !== undefined && !settled.has(id); id = next.get(id)) {
		const at = path.indexOf(id);
		if (at !== -1) return { path, loop: path.slice(at) };
		path.push(id);
	}
	return { path, loop: [] };
}

/**
A loop in LegiScan's replacement links leaves its bill with the latest last action standing, the
lowest id on a tie, so every bill in the loop still lands under one survivor.
*/
function breakCycles(next: Map<number, number>, byId: Map<number, ListedBill>): void {
	const settled = new Set<number>();
	const winners: number[] = [];
	for (const start of next.keys()) {
		const { path, loop } = walk(start, next, settled);
		const winner = loop
			.map((member) => byId.get(member) as ListedBill)
			.toSorted((a, b) => (b.lastAction?.date ?? '').localeCompare(a.lastAction?.date ?? '') || a.id - b.id)
			.at(0);
		if (winner !== undefined) winners.push(winner.id);
		for (const id of path) settled.add(id);
	}
	for (const id of winners) next.delete(id);
}

/**
Folds a tracked bill into the one that finally replaced it, however many replacements it took, and
a live same-as pair into one entry, by LegiScan's links and never by title. A link to a bill that is
not tracked is ignored.
*/
function relateCompanions(bills: TrackedBill[], byId: Map<number, ListedBill>): void {
	const links = bills.flatMap((bill) =>
		(bill.companions ?? []).flatMap((companion) => {
			const self = byId.get(bill.id);
			const other = byId.get(companion.id);
			return self === undefined || other === undefined ? [] : [{ kind: companion.kind, self, other }];
		})
	);
	const next = new Map<number, number>();
	for (const { kind, self, other } of links) {
		if (kind === 'same-as') continue;
		const [replaced, survivor] = kind === 'replaced-by' ? [self, other] : [other, self];
		if (!next.has(replaced.id)) next.set(replaced.id, survivor.id);
	}
	breakCycles(next, byId);
	for (const id of next.keys()) {
		const replaced = byId.get(id) as ListedBill;
		const survivor = byId.get(finalSurvivor(id, next)) as ListedBill;
		replaced.replacedBy = survivor.id;
		survivor.replaces.push(related(replaced, replaced.lastAction?.date));
	}
	for (const bill of byId.values()) bill.replaces.sort(byReplacedDate);
	for (const { kind, self, other } of links) {
		if (kind !== 'same-as' || self.id < other.id) continue;
		if ([self, other].some((bill) => bill.replacedBy !== undefined || bill.companionOf !== undefined)) continue;
		self.companionOf = other.id;
		other.sameAs.push(related(self));
	}
}

/**
 * The snapshot's bills with the notes applied, grouped by jurisdiction:
 * Congress first, then each state by name. An excluded bill is dropped.
 */
export function jurisdictions(bills: TrackedBill[], notes: Partial<Record<string, BillNote>>): Jurisdiction[] {
	const groups = new Map<string, ListedBill[]>();
	const byId = new Map<number, ListedBill>();
	for (const bill of bills) {
		const entry: BillNote | undefined = notes[noteKey(bill)];
		if (entry?.exclude !== undefined) continue;
		const { history = [], historyCount = history.length, summary, ...rest } = bill;
		const slug = billSlug(bill);
		const listed: ListedBill = {
			...rest,
			...(entry?.note === undefined
				? summary?.text && { summary: summary.text, ...(summary.impact && { impact: summary.impact }) }
				: { note: entry.note }),
			href: withUtm(bill.officialUrl ?? bill.legiscanUrl),
			isAboutDoulas: isAboutDoulas(bill),
			slug,
			path: `${jurisdictionPath(bill.jurisdiction)}/${slug}`,
			history: history.toReversed(),
			historyCount,
			replaces: [],
			sameAs: []
		};
		byId.set(bill.id, listed);
		groups.set(bill.jurisdiction, [...(groups.get(bill.jurisdiction) ?? []), listed]);
	}
	relateCompanions(bills, byId);
	return [...groups]
		.map(([code, list]) => {
			const slugs = new Set<string>();
			for (const bill of list) {
				if (slugs.has(bill.slug)) {
					throw new Error(`${jurisdictionName(code)} has two bills at the address ${bill.slug}.`);
				}
				slugs.add(bill.slug);
			}
			return {
				code,
				name: jurisdictionName(code),
				slug: jurisdictionSlug(code),
				path: jurisdictionPath(code),
				bills: list,
				aboutDoulas: list.filter((bill) => bill.isAboutDoulas).length
			};
		})
		.toSorted((a, b) => Number(b.code === FEDERAL) - Number(a.code === FEDERAL) || a.name.localeCompare(b.name));
}

export interface BillGroups {
	// Not final, furthest along first.
	open: ListedBill[];
	law: ListedBill[];
	// A resolution, memorial or amendment that passed: adopted, not law.
	adopted: ListedBill[];
	// Failed, vetoed, or left at a stage in a session that is archived.
	ended: ListedBill[];
	// Bills that name doulas only in their text, whatever their stage.
	mentions: ListedBill[];
}

// A bill that is open is at one of these, furthest along last.
const OPEN_STAGES: Stage[] = ['prefiled', 'introduced', 'passed-one-chamber', 'passed-both-chambers'];

function stageDateOf(bill: ListedBill): string {
	return bill.stageDate ?? '';
}

function byStageDate(a: ListedBill, b: ListedBill): number {
	return (
		stageDateOf(b).localeCompare(stageDateOf(a)) ||
		b.session.yearStart - a.session.yearStart ||
		a.number.localeCompare(b.number, 'en-US', { numeric: true }) ||
		a.id - b.id
	);
}

function byProgress(a: ListedBill, b: ListedBill): number {
	return OPEN_STAGES.indexOf(b.stage) - OPEN_STAGES.indexOf(a.stage) || byStageDate(a, b);
}

// How far a bill has got on the four steps a page draws: introduced, one
// chamber, both chambers, and law (or adopted, for a resolution). A bill
// that was vetoed or failed is on no step, since how far it got is not kept.
export const STAGE_STEPS = 4;

const STEP_BY_STAGE: Record<Stage, number | undefined> = {
	prefiled: 0,
	introduced: 1,
	'passed-one-chamber': 2,
	'passed-both-chambers': 3,
	law: 4,
	adopted: 4,
	vetoed: undefined,
	failed: undefined
};

export function stageStep(stage: Stage): number | undefined {
	return STEP_BY_STAGE[stage];
}

/**
One jurisdiction's bills sorted into the groups its page shows. A bill that became law or was
adopted stays in that group when its session closes. Any other bill is open until the sync marks it
final, which it does when LegiScan archives its session; LegiScan's "adjourned" flag is not used,
because New York's is set when the legislature leaves for the year with bills still waiting on the governor.
*/
export function groupBills(bills: ListedBill[]): BillGroups {
	const groups: BillGroups = { open: [], law: [], adopted: [], ended: [], mentions: [] };
	for (const bill of bills) {
		if (bill.replacedBy !== undefined || bill.companionOf !== undefined) continue;
		if (!bill.isAboutDoulas) groups.mentions.push(bill);
		else if (bill.stage === 'law') groups.law.push(bill);
		else if (bill.stage === 'adopted') groups.adopted.push(bill);
		else if (bill.final) groups.ended.push(bill);
		else groups.open.push(bill);
	}
	groups.open.sort(byProgress);
	for (const group of [groups.law, groups.adopted, groups.ended, groups.mentions]) group.sort(byStageDate);
	return groups;
}

/**
The most recent last actions across every jurisdiction, newest first. A bill another tracked bill
replaced is left out; a same-as companion keeps its own row.
*/
export function recentActions(list: Jurisdiction[], count: number): ListedBill[] {
	return list
		.flatMap((jurisdiction) => jurisdiction.bills)
		.flatMap((bill) =>
			bill.isAboutDoulas && bill.replacedBy === undefined && bill.lastAction !== null
				? [{ bill, date: bill.lastAction.date }]
				: []
		)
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

/**
What the hub's entry in the page index reads: the date and the source, never the bills,
so a page that ships JavaScript does not carry the snapshot (#3273).
*/
export type SnapshotMeta = Pick<Snapshot, 'checkedOn' | 'source'>;

function legiscanSource(snapshot: SnapshotMeta | undefined): SearchPageSource[] {
	if (snapshot === undefined) return [];
	return [{ url: snapshot.source.url, title: 'LegiScan, the bills and their status', checked: snapshot.checkedOn }];
}

export function hubPage(snapshot: SnapshotMeta | undefined): SearchPage {
	return defineSearchPage({
		path: LEGISLATION_PATH,
		related: ['/tools/medicaid-doula-fees', '/how-many-doulas'],
		title: 'Bills about doulas in Congress and the states',
		description:
			"The bills in Congress and every state legislature that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week.",
		updated: sinceLaunch(snapshot?.checkedOn ?? WRITTEN_ON),
		sources: legiscanSource(snapshot)
	});
}

export function jurisdictionPage(jurisdiction: Jurisdiction, snapshot: Snapshot): SearchPage {
	return defineSearchPage({
		path: jurisdiction.path,
		title: `Bills about doulas in ${jurisdiction.name}`,
		description: `The bills in ${legislatureOf(jurisdiction.code)} that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week.`,
		updated: sinceLaunch(snapshot.checkedOn),
		sources: legiscanSource(snapshot)
	});
}

export function billPage(jurisdiction: Jurisdiction, bill: ListedBill, snapshot: Snapshot): SearchPage {
	const when = bill.stageDate === null ? '' : `, ${formatUpdated(bill.stageDate).text}`;
	return defineSearchPage({
		path: bill.path,
		title: `${jurisdiction.name} ${bill.number}: ${plainTitle(bill.title)}`,
		titleLead: `${jurisdiction.name} ${bill.number}`,
		description: `${STAGE_LABELS[bill.stage]}${when}. History, sponsors, and a link to ${bill.number} on the legislature's site.`,
		updated: sinceLaunch(snapshot.checkedOn),
		sources: legiscanSource(snapshot)
	});
}

/**
The pages the sitemap lists: each place with a bill about doulas, and each of those bills.
*/
export function legislationPages(list: Jurisdiction[], snapshot: Snapshot): SearchPage[] {
	return list.flatMap((place) =>
		place.aboutDoulas === 0
			? []
			: [
					jurisdictionPage(place, snapshot),
					...place.bills.filter((bill) => bill.isAboutDoulas).map((bill) => billPage(place, bill, snapshot))
				]
	);
}

/**
The newest snapshot of a glob, or none when the deploy has not copied one in.
*/
export function snapshotOf(files: Record<string, Snapshot>): Snapshot | undefined {
	const snapshot = Object.values(files).at(0);
	if (snapshot === undefined) return undefined;
	if (!Array.isArray(snapshot.bills) || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.checkedOn)) {
		throw new Error('src/lib/data/legislation.json is not a legislation snapshot.');
	}
	return snapshot;
}
