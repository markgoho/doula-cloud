/*
 * What one row on a Client's Summary says (ADR-0089, #3665):
 * a short value under the row's name. A fact is never a sentence ("Invoices
 * $500.00", "Contract Signed Oct 22", "Birth Plan 13 of 15"). Pure: every word comes from the
 * line states the screen already holds.
 */
import type { LinkRow } from '#lib/components/molecules/LinkRows.types.js';
import type { SupportpersonStaffView } from '#lib/bff.generated.js';
import { FAILED_WORDS, type LineState } from './sectionLines.js';
import type { LineHeading } from './sectionOrder.js';

export interface RowWords {
	value?: string;
	tone?: 'attention' | 'overdue';
}

function shorten(heading: LineHeading, words: string, hasInvoices: boolean): string {
	switch (heading) {
		case 'Visits': {
			return words.replace(/^Visit /, '').replace(/^Last Visit /, 'Last ');
		}
		case 'Birth Plan':
		case 'Care Plan': {
			return words.replace(/ answered$/, '');
		}
		case 'Invoices': {
			if (words === 'Nothing owed') return hasInvoices ? 'Paid' : words;
			return words;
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

export function rowWords(heading: LineHeading, state: LineState, hasInvoices = false): RowWords {
	if ('pending' in state) return {};
	const tone = state.tone === 'warning' ? 'attention' : (state.tone === 'error' ? 'overdue' : undefined);
	return { value: shorten(heading, state.words, hasInvoices), ...(tone && { tone }) };
}

/**
What a Billing row says when nothing is known of it. Billing is not kept on the device, so with no signal these are not known to be true.
*/
const NOTHING_KNOWN: Partial<Record<LineHeading, readonly string[]>> = {
	Contract: ['None yet'],
	Invoices: ['After the Contract is signed', 'Nothing owed'],
	Payer: [],
	Superbills: ['None yet'],
	Claims: ['None yet']
};

/**
A line on a record drawn from what the device had: a read that failed is no fault there.
*/
export function lineWithNoSignal(heading: LineHeading, state: LineState): LineState {
	const nothing = NOTHING_KNOWN[heading];
	const isUnknown = 'pending' in state ? nothing !== undefined : state.words === FAILED_WORDS || nothing?.includes(state.words);
	return isUnknown ? { words: 'No signal' } : state;
}

/**
What a tab says for every section in it: the section that is late, else the one that needs someone, else the one that leads the tab. A section other than the lead says its own name, unless its value already does.
*/
export function tabWords(sections: readonly ({ heading: LineHeading } & RowWords)[]): RowWords {
	const lead = sections[0]!;
	const hot = sections.find((section) => section.tone === 'overdue') ?? sections.find((section) => section.tone === 'attention') ?? lead;
	const isNamed = hot !== lead && hot.heading !== 'Hours';
	const value = [isNamed ? hot.heading : '', hot.value].filter(Boolean).join(' ');
	return { ...(value && { value }), ...(hot.tone && { tone: hot.tone }) };
}

/**
The one other person the Client shares their care with (ADR-0083), as Staff read it: a name and what that person can open. Only the Client changes it.
*/
export function sharedCareRow(person: SupportpersonStaffView): LinkRow {
	const opens = person.seesMessages ? 'Can see care and Messages' : 'Can see care';
	const value = { invited: 'Invited by Client', expired: 'Client invite expired', accepted: opens }[person.state];
	return { label: person.name, value };
}
