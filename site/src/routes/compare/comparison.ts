// The day the other tools' own public pages were last read for these pages
// (#3085, ADR-0069). Facts are rechecked each quarter, next by 2027-03-25.
// Each fact and the page it was read on: docs/copy/compare-<tool>.md. No
// address is written here, because a comparison page links to no other tool.
export const CHECKED = '2026-12-25';

// One thing DoulaCloud does for a birth, and optionally the page that says more.
export interface Point {
	lead: string;
	text: string;
	more?: { href: string; text: string };
}

export interface Comparison {
	// The tool's name, as its own pages write it.
	tool: string;
	// The first screen, under the headline.
	opening: readonly string[];
	needs: { heading: string; intro?: string; points: readonly Point[] };
	// The least a year of the tool costs, which the break-even is counted from.
	yearly: number;
	// How the tool charges, in a sentence or two.
	charges: string;
	// The tool's own fact about teams, set beside what another doula costs here.
	team: string;
	// Whether what a year costs comes before what a birth needs.
	isPriceFirst?: boolean;
	// What the tool says about refunds, where that differs.
	refund?: string;
	// What the tool has and DoulaCloud doesn't, for a reader who needs it.
	better: string;
	// What else DoulaCloud doesn't do, less anything `better` already said.
	missing: string;
}

export const MISSING = 'send texts, remind a client about a late invoice, or sync with your calendar';

export const BACKUP_SCREEN: Point = {
	lead: 'Your backup has one screen to read:',
	text: "your client's phone number, new messages, your notes from the last visit, and the birth plan.",
	more: { href: '/doula-on-call-schedule', text: 'On call and backups' }
};

export const WHO_IS_ON_CALL: Point = {
	lead: "You see who's on call",
	text: 'for each birth, and which days nobody is.'
};

export const PAID_BY_THE_WEEK: Point = {
	lead: 'Payments follow the pregnancy.',
	text: 'You can make the retainer due now and the rest due at 36 weeks. DoulaCloud works out the day from the due date.',
	more: { href: '/doula-payment-schedule', text: 'Getting paid' }
};

export const ONE_RECORD: Point = {
	lead: 'Everything for one birth is together:',
	text: 'the contract your client signs online, the birth plan, your visit notes, the messages and the invoices.'
};

// "$20" or "$20.50" as a number of dollars.
export function dollars(copyPrice: string): number {
	return Number(copyPrice.replaceAll(/[^\d.]/g, ''));
}

// The most births a year that cost less on DoulaCloud than `yearly` does.
// A birth beyond it costs the same or more.
export function cheaperClients(yearly: number, creditDollars: number): number {
	return Math.ceil(yearly / creditDollars) - 1;
}
