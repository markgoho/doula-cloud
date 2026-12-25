import { describe, expect, it } from 'vitest';
import { gistOf, lineWithNoSignal, rowWords, sharedCareRow, visitGist } from './panelRows.js';

describe('rowWords', () => {
	it('holds a row still loading at its name alone', () => {
		expect(rowWords('Invoices', { pending: true })).toEqual({});
	});

	it.each([
		['Visits', 'Visit Dec 20', 'Dec 20'],
		['Visits', 'Last Visit Dec 12', 'Last Dec 12'],
		['Birth Plan', '13 of 15 answered', '13 of 15'],
		['Care Plan', 'No questions', 'No questions'],
		['Contract', 'Signed Oct 22', 'Signed'],
		['Contract', 'Sent Dec 3, not signed', 'Sent'],
		['Contract', 'Draft, not sent', 'Draft'],
		['Contract', 'Voided', 'Voided'],
		['Invoices', '$500.00 owed', '$500.00'],
		['Invoices', '2 open', '2 open'],
		['Offers', '1 open, sent Dec 3', '1 open'],
		['Doula fees', '1 of 2 paid', '1 of 2 paid'],
		['Payer', 'Private pay', 'Private pay'],
		['On call', 'Starts Dec 20', 'Starts Dec 20'],
		['Kind of care', 'Birth', 'Birth']
	] as const)('%s, %s, says %s', (heading, words, value) => {
		expect(rowWords(heading, { words })).toEqual({ value });
	});

	it.each([
		['Visits', 'None yet'],
		['Visits', 'None scheduled'],
		['On call', 'No on-call days'],
		['Birth Plan', 'Not started'],
		['Care Plan', 'Not for postpartum care'],
		['Birth outcome', 'Not recorded'],
		['Contract', 'None yet'],
		['Invoices', 'After the Contract is signed'],
		['Invoices', 'Nothing owed'],
		['Superbills', 'None yet'],
		['Claims', 'None yet'],
		['Offers', 'None open'],
		['Doula fees', 'Nothing paid yet']
	] as const)('%s, %s, is its name alone', (heading, words) => {
		expect(rowWords(heading, { words })).toEqual({});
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
		expect(rowWords('Visits', { words: 'Could not be read', tone: 'error' })).toEqual({ value: 'Could not be read', tone: 'overdue' });
	});
});

describe('lineWithNoSignal', () => {
	const failed = { words: 'Could not be read', tone: 'error' } as const;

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

describe('gistOf', () => {
	it('says the late row first, in the row\'s own words for Invoices and On call', () => {
		expect(
			gistOf([
				{ name: 'On call', value: 'Nobody on call tonight', tone: 'attention' },
				{ name: 'Invoices', value: '$750.00 overdue', tone: 'overdue' }
			])
		).toEqual({ text: '$750.00 overdue', tone: 'overdue' });
	});

	it('names another row that needs someone with its value', () => {
		expect(gistOf([{ name: 'Claims', value: '2 drafts', tone: 'attention' }])).toEqual({ text: 'Claims 2 drafts', tone: 'attention' });
		expect(gistOf([{ name: 'Hours', value: '2 hours over', tone: 'attention' }])).toEqual({ text: '2 hours over', tone: 'attention' });
		expect(gistOf([{ name: 'Payer', tone: 'attention' }])).toEqual({ text: 'Payer', tone: 'attention' });
	});

	it('falls back to the panel\'s own line, or says nothing', () => {
		expect(gistOf([{ name: 'Visits' }], 'Visit Dec 20')).toEqual({ text: 'Visit Dec 20' });
		expect(gistOf([{ name: 'Visits' }])).toBeUndefined();
	});
});

describe('sharedCareRow', () => {
	it.each([
		['invited', true, 'Invited by Client'],
		['expired', false, 'Client invite expired'],
		['accepted', true, 'Can see care and Messages'],
		['accepted', false, 'Can see care']
	] as const)('%s, Messages %s, says %s, with nothing to press', (state, seesMessages, value) => {
		expect(sharedCareRow({ name: 'Alex Rivera', state, seesMessages })).toEqual({ name: 'Alex Rivera', icon: 'user', value });
	});
});

describe('visitGist', () => {
	it.each([
		['Sun Dec 27', 'Visit Sun Dec 27'],
		['Last Sat Dec 5', 'Last Visit Sat Dec 5']
	])('says %s as a folded panel reads it', (value, said) => {
		expect(visitGist(value)).toBe(said);
	});
});
