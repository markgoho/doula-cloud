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
	// What the tool's own pages say about sending claims.
	claims: string;
	// The line that says what DoulaCloud is, for a reader and a search answer.
	alternative: string;
	needs: { heading: string; intro?: string; points: readonly Point[] };
	// How the tool charges, in a sentence or two.
	charges: string;
	// The tool's own fact about teams, set beside what another doula costs here.
	team: string;
	// What the tool says about refunds, where that differs.
	refund?: string;
}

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
