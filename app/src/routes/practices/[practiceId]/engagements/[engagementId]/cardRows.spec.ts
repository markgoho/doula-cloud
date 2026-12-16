import { describe, expect, it } from 'vitest';
import { cardRowWords } from './cardRows.js';

describe('cardRowWords', () => {
	it.each([
		['Offers', 'None open'],
		['Payer', 'Private pay'],
		['Birth outcome', 'Not recorded'],
		['Doula fees', 'Nothing paid yet'],
		['Visits', 'None yet'],
		['Invoices', 'Nothing owed'],
		['Superbills', 'None yet'],
		['Claims', 'None yet']
	] as const)('keeps %s, %s behind More, since it says nothing yet', (heading, words) => {
		expect(cardRowWords(heading, { words }).isQuiet).toBe(true);
	});

	it('keeps Details behind More whatever the Client has given', () => {
		expect(cardRowWords('Details', { words: '(585) 555-0142' })).toEqual({ value: 'Details', isQuiet: true });
	});

	it('never hides a row that needs someone or could not be read', () => {
		expect(cardRowWords('Offers', { words: 'None open', tone: 'warning' }).isQuiet).toBe(false);
		expect(cardRowWords('Details', { words: 'Could not be read', label: 'could not be read', tone: 'error' })).toEqual({
			value: 'Details, could not be read',
			isQuiet: false
		});
		expect(cardRowWords('Payer', { words: 'Private pay' }).isQuiet).toBe(true);
		expect(cardRowWords('Payer', { words: 'Medicaid, not confirmed', tone: 'warning' }).isQuiet).toBe(false);
	});

	it('keeps the capitals of a Payer name and lowers the other words', () => {
		expect(cardRowWords('Payer', { words: 'New York Medicaid, confirmed' }).value).toBe('Payer, New York Medicaid, confirmed');
		expect(cardRowWords('Payer', { words: 'Private pay' }).value).toBe('Payer, private pay');
		expect(cardRowWords('Contract', { words: 'Signed Oct 20' }).value).toBe('Contract, signed Oct 20');
	});

	it('does not move a row while its read is in flight', () => {
		expect(cardRowWords('Offers', { pending: true })).toEqual({ value: 'Offers', isQuiet: false });
	});

	it('says a visit or an invoice by its words alone, and the rest by their name first', () => {
		expect(cardRowWords('Invoices', { words: '$750.00 owed', label: '$750.00 owed, due Dec 29' }).value).toBe('$750.00 owed, due Dec 29');
		expect(cardRowWords('Visits', { words: 'Visit Sat Dec 19', label: 'Visit Sat Dec 19, 10:00am' }).value).toBe('Visit Sat Dec 19, 10:00am');
		expect(cardRowWords('Contract', { words: 'Signed Oct 20' }).value).toBe('Contract, signed Oct 20');
	});

	it('names a plan alone until it has progress', () => {
		expect(cardRowWords('Birth Plan', { words: 'Not started' }).value).toBe('Birth Plan');
		expect(cardRowWords('Care Plan', { words: '7 of 9 answered' }).value).toBe('Care Plan, 7 of 9 answered');
	});
});
