import { describe, expect, it } from 'vitest';
import { lineWithNoSignal, rowWords, sharedCareRow, tabWords } from './panelRows.js';

describe('rowWords', () => {
	it('holds a row still loading at its name alone', () => {
		expect(rowWords('Invoices', { pending: true })).toEqual({});
	});

	it.each([
		['Visits', 'Visit Dec 20', 'Dec 20'],
		['Visits', 'Last Visit Dec 12', 'Last Dec 12'],
		['Birth Plan', '13 of 15 answered', '13 of 15 answered'],
		['Care Plan', 'No questions', 'No questions'],
		['Contract', 'Signed Oct 22', 'Signed Oct 22'],
		['Contract', 'Sent Dec 3, not signed', 'Sent Dec 3, not signed'],
		['Contract', 'None yet', 'None yet'],
		['Birth Plan', 'Not started', 'Not started'],
		['Invoices', 'Nothing owed', 'Nothing owed'],
		['Invoices', '$500.00 owed', '$500.00 owed'],
		['Invoices', '2 open', '2 open'],
		['Offers', '1 open, sent Dec 3', '1 open'],
		['Doula fees', '1 of 2 paid', '1 of 2 paid'],
		['Payer', 'Private pay', 'Private pay'],
		['On call', 'Starts Dec 20', 'Starts Dec 20'],
		['Kind of care', 'Birth', 'Birth']
	] as const)('%s, %s, says %s', (heading, words, value) => {
		expect(rowWords(heading, { words })).toEqual({ value });
	});

	it('says Paid for an Invoice with nothing owed once there are Invoices', () => {
		expect(rowWords('Invoices', { words: 'Nothing owed' }, true)).toEqual({ value: 'Paid' });
	});

	it('says a birth outcome as a few words, never the answer\'s whole sentence', () => {
		expect(rowWords('Birth outcome', { words: 'The baby was born alive, Nov 26' })).toEqual({ value: 'Born Nov 26' });
		expect(rowWords('Birth outcome', { words: 'Both babies were born alive, Nov 26' })).toEqual({ value: 'Born Nov 26' });
		expect(rowWords('Birth outcome', { words: 'One baby was born alive and one was not, Nov 26' })).toEqual({ value: '1 of 2 born alive' });
		expect(rowWords('Birth outcome', { words: '1 of 3 babies was born alive, Nov 26' })).toEqual({ value: '1 of 3 born alive' });
		expect(rowWords('Birth outcome', { words: 'Not known how the pregnancy ended' })).toEqual({ value: 'Not known' });
	});

	it('carries a tone, and a failed read says so on its own row', () => {
		expect(rowWords('Invoices', { words: '$750.00 overdue', tone: 'error' })).toEqual({ value: '$750.00 overdue', tone: 'overdue' });
		expect(rowWords('On call', { words: 'Nobody on call tonight', tone: 'warning' })).toEqual({ value: 'Nobody on call tonight', tone: 'attention' });
		expect(rowWords('Visits', { words: "Couldn't be read", tone: 'error' })).toEqual({ value: "Couldn't be read", tone: 'overdue' });
	});
});

describe('lineWithNoSignal', () => {
	const failed = { words: "Couldn't be read", tone: 'error' } as const;

	it.each([
		['Contract', { words: 'None yet' }],
		['Invoices', { pending: true }],
		['Invoices', { words: 'Nothing owed' }],
		['Payer', failed],
		['Superbills', failed],
		['Claims', failed],
		['Hours', failed]
	] as const)('says %s has no signal, in place of %o', (heading, state) => {
		expect(lineWithNoSignal(heading, state)).toEqual({ words: 'No signal' });
	});

	it.each([
		['Contract', { words: 'Signed Dec 1' }],
		['Visits', { words: 'None yet' }],
		['Visits', { words: 'Visit Dec 26' }]
	] as const)('keeps what is known of %s', (heading, state) => {
		expect(lineWithNoSignal(heading, state)).toBe(state);
	});
});

describe('tabWords', () => {
	const invoices = { heading: 'Invoices', value: '$500.00' } as const;

	it('says the late part first, in the tab\'s own words where it leads the tab', () => {
		expect(tabWords([{ heading: 'Invoices', value: '$750.00 overdue', tone: 'overdue' }, { heading: 'Claims', value: '2 drafts', tone: 'attention' }])).toEqual({
			value: '$750.00 overdue',
			tone: 'overdue'
		});
	});

	it('names another part that needs someone with its value', () => {
		expect(tabWords([invoices, { heading: 'Claims', value: '2 drafts', tone: 'attention' }])).toEqual({ value: 'Claims 2 drafts', tone: 'attention' });
		expect(tabWords([invoices, { heading: 'Payer', tone: 'attention' }])).toEqual({ value: 'Payer', tone: 'attention' });
		expect(tabWords([{ heading: 'Visits', value: 'Dec 20' }, { heading: 'Hours', value: '2 hours over', tone: 'attention' }])).toEqual({ value: '2 hours over', tone: 'attention' });
	});

	it('is otherwise what the first part says, or nothing', () => {
		expect(tabWords([invoices, { heading: 'Payer', value: 'Private pay' }])).toEqual({ value: '$500.00' });
		expect(tabWords([{ heading: 'Contract' }])).toEqual({});
	});
});

describe('sharedCareRow', () => {
	it.each([
		['invited', true, 'Invited by Client'],
		['expired', false, 'Client invite expired'],
		['accepted', true, 'Can see care and Messages'],
		['accepted', false, 'Can see care']
	] as const)('%s, Messages %s, says %s, with nothing to press', (state, seesMessages, value) => {
		expect(sharedCareRow({ name: 'Alex Rivera', state, seesMessages })).toEqual({ label: 'Alex Rivera', value });
	});
});
