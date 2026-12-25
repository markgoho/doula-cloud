import type { LegalVersion } from '#lib/legal.js';
import type { SearchPageSource } from '#lib/searchPage.js';

// The day each outside fact on the three comparison pages was read on the
// other tool's own public page (#3085, ADR-0069). Facts are rechecked each
// quarter, and the next recheck is due by RECHECK_DUE.
export const CHECKED = '2026-12-25';
export const RECHECK_DUE = '2027-03-25';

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
	// The page's first sentence: how the tool charges.
	billing: string;
	// Who should pick the tool: what its own pages offer and DoulaCloud
	// doesn't, each a line under "Pick <tool> if".
	better: string[];
	// The tool's own fact about teams or users, beside what another doula
	// costs on DoulaCloud.
	team: string;
}

// Who should pick DoulaCloud: a job, and optionally the page that says more.
export interface FitLine {
	text: string;
	more?: { href: string; text: string };
}

// Each is a page's own job (docs/copy/), so a reader who has it can go on.
export const FIT_LINES: readonly FitLine[] = [
	{
		text: "You have a backup, and you want to see who's on call for each birth and which days nobody is.",
		more: { href: '/doula-on-call-schedule', text: 'On call and backups' }
	},
	{
		text: 'You want payments due by the week of pregnancy, such as a retainer now and the rest at 36 weeks.',
		more: { href: '/doula-payment-schedule', text: 'Getting paid' }
	},
	{
		text: 'You want the birth plan on the same record as the contract, your visit notes, the messages and the invoices.'
	},
	{
		text: 'You send births to contractors, and you want each contractor to see the fee in writing before accepting.',
		more: { href: '/contractor-doulas', text: 'Working with contractors' }
	}
];

// DoulaCloud's side, each line a thing trunk shows (docs/copy/home-page.md
// and pricing-page.md). The price is printed by the page.
export const DOULACLOUD_FACTS: readonly string[] = [
	'You write your contract once. Each client signs it online.',
	'You write the birth plan. Your client downloads it as a PDF.',
	'You set every payment for a birth at once. Each is due on a date or in a week of pregnancy.',
	'You schedule each visit and keep notes on it.',
	'A client can ask for a visit, and you add it to the schedule.',
	"For each birth, you see who's on call and which days nobody is.",
	'You and your client write to each other in one thread.',
	'Your client pays your invoice by card or from a bank account. The money goes to your own Stripe account. Stripe charges you its fee on each payment.',
	'Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.',
	'You can ask another doula in your practice to take a client. That doula accepts or declines.',
	'You get a link to put on your website. A family uses it to send you a name and an email address, and can add a phone number and a message.',
	'You sell postpartum care by the hour, and you and your client both see how many hours are left.'
];

// What it leaves out, said as plainly (docs/copy/home-page.md).
export const DOULACLOUD_LIMITS: readonly string[] = [
	"DoulaCloud doesn't send texts, remind a client about a late invoice, or sync with your calendar.",
	"A client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.",
	"You can't import clients from another tool. Start with your next client."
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
