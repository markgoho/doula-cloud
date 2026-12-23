import type { LegalVersion } from '#lib/legal.js';
import type { SearchPageSource } from '#lib/searchPage.js';

// The day each outside fact on the three comparison pages was read on the
// other tool's own public page (#3085, ADR-0069). Facts are rechecked each
// quarter, and the next recheck is due by RECHECK_DUE.
export const CHECKED = '2026-12-11';
export const RECHECK_DUE = '2027-03-11';

export interface OutsideSource {
	url: string;
	// The page's own name for itself.
	title: string;
}

export interface OutsideFact {
	text: string;
	// A key of the comparison's `sources`.
	source: string;
}

// A flat price the other tool lists, as a year of it.
export interface FlatPrice {
	label: string;
	yearly: number;
	source: string;
}

export interface Comparison {
	// The tool's name, as its own pages write it.
	tool: string;
	sources: Partial<Record<string, OutsideSource>>;
	facts: OutsideFact[];
	flatPrices: FlatPrice[];
	// Paragraphs under "where the tool is the better pick", after the
	// arithmetic and the two lines every page carries.
	better: string[];
	// Paragraphs under "where DoulaCloud may fit", after the price line and
	// before the shared list: where the tool's own pricing page states a fact
	// about teams or users that sits fairly beside DoulaCloud's.
	fit: string[];
}

// One line of the shared list under "where DoulaCloud may fit": a label, a
// sentence or two, and optionally the page that says more.
export interface FitLine {
	label: string;
	text: string;
	more?: { href: string; text: string };
}

// Each line is the home page's own line word for word where it has one
// (docs/copy/home-page.md), and otherwise a fact from contractor-doulas-page.md.
export const FIT_LINES: readonly FitLine[] = [
	{ label: 'Birth plans.', text: 'You write the birth plan. Your client downloads it as a PDF.' },
	{
		label: "Your client's side.",
		text: 'Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.'
	},
	{
		label: 'On call.',
		text: "For each birth, you see who's on call and which days nobody is.",
		more: { href: '/doula-on-call-schedule', text: 'How on-call works' }
	},
	{
		label: 'Working with other doulas.',
		text: 'You can ask another doula in your practice to take a client. That doula accepts or declines.'
	},
	{
		label: 'Contractors.',
		text: "A contractor sees only the births you offered and that contractor accepted, plus the agreed fee. A contractor can't see the price on the client's contract or invoices.",
		more: { href: '/contractor-doulas', text: 'More on working with contractor doulas' }
	},
	{
		label: 'Paying a contractor.',
		text: 'You can record what you paid a contractor, by what method and on what day. DoulaCloud sends no money to a doula.'
	}
];

// DoulaCloud's side, each line a thing trunk shows (docs/copy/home-page.md
// and pricing-page.md). The price is printed by the page.
export const DOULACLOUD_FACTS: readonly string[] = [
	'You write your contract once. Each client signs it online.',
	'You write the birth plan. Your client downloads it as a PDF.',
	'You schedule each visit and keep notes on it.',
	'A client can ask for a visit, and you add it to the schedule.',
	"For each birth, you see who's on call and which days nobody is.",
	'You and your client write to each other in one thread.',
	'Your client pays your invoice by card or from a bank account. The money goes to your own Stripe account. Stripe charges you its fee on each payment.',
	'Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.',
	'You can ask another doula in your practice to take a client. That doula accepts or declines.',
	'You get a link to put on your website. A family uses it to send you a name and an email address, and can add a phone number and a message.',
	"A client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer."
];

// The Terms of this day are the first to carry a business associate
// agreement, so a page built from that day on says so (#3484).
const FIRST_TERMS_WITH_BAA = '2027-01-01';

export function hasBaa(terms: LegalVersion): boolean {
	return terms.effective >= FIRST_TERMS_WITH_BAA;
}

export function baaLine(terms: LegalVersion): string {
	return hasBaa(terms)
		? 'If HIPAA covers your practice, the Terms of Service include a business associate agreement (BAA).'
		: "DoulaCloud doesn't sign a business associate agreement (BAA) and makes no HIPAA claim.";
}

// "$20" or "$20.50" as a number of dollars.
export function dollars(copyPrice: string): number {
	return Number(copyPrice.replaceAll(/[^\d.]/g, ''));
}

// The most clients a year that cost less on DoulaCloud than `yearly` does.
// A client beyond it costs the same or more.
export function cheaperClients(yearly: number, creditDollars: number): number {
	return Math.ceil(yearly / creditDollars) - 1;
}

export function usd(amount: number): string {
	return `$${amount.toLocaleString('en-US')}`;
}

// The sources a comparison cites, as the search page frame lists them.
export function sourcesOf(comparison: Comparison): SearchPageSource[] {
	const keys = new Set([
		...comparison.facts.map(({ source }) => source),
		...comparison.flatPrices.map(({ source }) => source)
	]);
	return [...keys].map((key) => {
		const source = comparison.sources[key];
		if (source === undefined) throw new Error(`${comparison.tool}: no source "${key}"`);
		return { url: source.url, title: source.title, checked: CHECKED };
	});
}
