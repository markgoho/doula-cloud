/*
 * What one row of a panel on the Engagement record says (ADR-0077, #3665):
 * a short value after the row's name, or nothing, so a thing with nothing in
 * it yet is its name alone. A fact is never a sentence ("Invoices $500.00",
 * "Contract Signed", "Birth Plan 13 of 15"). Pure: every word comes from the
 * line states the screen already holds.
 */
import type { PanelRow } from '#lib/components/molecules/RecordPanels.types.js';
import type { SupportpersonStaffView } from '#lib/bff.generated.js';
import { FAILED_WORDS, type LineState } from './sectionLines.js';
import type { SectionHeading } from './sectionOrder.js';

export interface RowWords {
	value?: string;
	tone?: 'attention' | 'overdue';
}

/**
The states that say nothing yet, by the row they belong to.
*/
const SAYS_NOTHING: Partial<Record<SectionHeading, readonly string[]>> = {
	Visits: ['None yet', 'None scheduled'],
	Hours: ['None yet'],
	'On call': ['No on-call days'],
	'Birth Plan': ['Not started', 'Not needed now', 'Not for postpartum care'],
	'Care Plan': ['Not started', 'Not needed now', 'Not for postpartum care'],
	'Birth outcome': ['Not recorded'],
	Contract: ['None yet'],
	Invoices: ['After the Contract is signed'],
	Superbills: ['None yet'],
	Claims: ['None yet'],
	Offers: ['None open'],
	'Doula fees': ['Nothing paid yet']
};

function shorten(heading: SectionHeading, words: string, hasInvoices: boolean): string | undefined {
	switch (heading) {
		case 'Visits': {
			return words.replace(/^Visit /, '').replace(/^Last Visit /, 'Last ');
		}
		case 'Birth Plan':
		case 'Care Plan': {
			return words.replace(/ answered$/, '');
		}
		case 'Contract': {
			return words.replace(/^(Signed|Sent|Draft)\b.*$/, '$1');
		}
		case 'Invoices': {
			if (words === 'Nothing owed') return hasInvoices ? 'Paid' : undefined;
			return words.replace(/ owed$/, '');
		}
		case 'Birth outcome': {
			return words
				.replace(/^One baby was born alive and one was not.*$/, '1 of 2 born alive')
				.replace(/^(\d of \d) babies (?:was|were) born alive.*$/, '$1 born alive')
				.replace(/^(?:The baby was|Both babies were|All \d babies were) born alive,? ?/, 'Born ')
				.replace(/^Not known how the pregnancy ended.*$/, 'Not known').trim();
		}
		case 'Offers': {
			return words.replace(/,.*$/, '');
		}
		default: {
			return words;
		}
	}
}

export function rowWords(heading: SectionHeading, state: LineState, hasInvoices = false): RowWords {
	if ('pending' in state) return {};
	const tone = state.tone === 'warning' ? 'attention' : (state.tone === 'error' ? 'overdue' : undefined);
	if (!tone && SAYS_NOTHING[heading]?.includes(state.words)) return {};
	const value = shorten(heading, state.words, hasInvoices);
	return { ...(value && { value }), ...(tone && { tone }) };
}

export const BILLING_HEADINGS: readonly SectionHeading[] = ['Contract', 'Invoices', 'Payer', 'Superbills', 'Claims'];

/**
A line on a record drawn from what the device had. Billing is not kept there, so
a Billing row with nothing to say is not known to have nothing in it, and a read
that failed is no fault.
*/
export function lineWithNoSignal(heading: SectionHeading, state: LineState, hasInvoices?: boolean): LineState {
	const { value } = rowWords(heading, state, hasInvoices);
	const isUnknown = value === undefined ? BILLING_HEADINGS.includes(heading) : value === FAILED_WORDS;
	return isUnknown ? { words: 'No signal' } : state;
}

const SAYS_ITSELF: ReadonlySet<string> = new Set(['Invoices', 'On call', 'Hours']);

/**
What matters most in a panel, in the one line a folded panel shows: the row that is late, else the row that needs someone, else the panel's own `fallback`.
*/
export function gistOf(rows: readonly PanelRow[], fallback?: string): { text: string; tone?: 'attention' | 'overdue' } | undefined {
	const hot = rows.find((row) => row.tone === 'overdue') ?? rows.find((row) => row.tone === 'attention');
	if (hot) {
		const text = hot.value && SAYS_ITSELF.has(hot.name) ? hot.value : `${hot.name}${hot.value ? ` ${hot.value}` : ''}`;
		return { text, tone: hot.tone };
	}
	return fallback ? { text: fallback } : undefined;
}

/**
The folded Care panel's line about Visits, from its row's value: "Visit Sun Dec 27", "Last Visit Sat Dec 5".
*/
export function visitGist(value: string): string {
	return value.startsWith('Last ') ? value.replace('Last ', 'Last Visit ') : `Visit ${value}`;
}

/**
The one other person the Client shares their care with (ADR-0083), as Staff read it: a name and what that person can open. Only the Client changes it.
*/
export function sharedCareRow(person: SupportpersonStaffView): PanelRow {
	const opens = person.seesMessages ? 'Can see care and Messages' : 'Can see care';
	const value = { invited: 'Invited by Client', expired: 'Client invite expired', accepted: opens }[person.state];
	return { name: person.name, icon: 'user', value };
}
