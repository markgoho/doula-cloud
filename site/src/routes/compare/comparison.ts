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
	sources: Record<string, OutsideSource>;
	facts: OutsideFact[];
	flatPrices: FlatPrice[];
	// Paragraphs under "where the tool is the better pick", after the
	// arithmetic and the two lines every page carries.
	better: string[];
	// Paragraphs under "where DoulaCloud may fit", after the shared lines.
	fit: string[];
}

// DoulaCloud's side, each line a thing trunk shows (docs/copy/home-page.md
// and pricing-page.md). The price is printed by the page.
export const DOULACLOUD_FACTS: readonly string[] = [
	'You write your contract once, and each client signs it online.',
	'You write the birth plan, and your client downloads it as a PDF.',
	'You schedule each visit and keep notes on it.',
	"For each birth, you see who's on call and which days nobody is.",
	'You and your client write to each other in one thread.',
	'Your client pays your invoice by card, and the money goes to your own Stripe account. Stripe charges you its fee on each payment.',
	'Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.',
	'You can ask another doula in your practice to take a client, and that doula accepts or declines.',
	"A client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.",
	'DoulaCloud signs no business associate agreement (BAA), and it makes no HIPAA claim.'
];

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
