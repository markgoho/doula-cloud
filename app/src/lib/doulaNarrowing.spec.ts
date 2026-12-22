import { describe, expect, it } from 'vitest';
import { doulaNarrowingOf, doulaNarrowingTo, EVERY_DOULA, isDoulaNamed, isNarrowed, narrowedAddress } from './doulaNarrowing.js';

const doula = { roles: ['doula'], isContractor: false, staffId: 'staff-1', hasOtherDoulas: true, hasMultipleDoulas: true };
const contractor = { ...doula, isContractor: true };
const admin = { ...doula, roles: ['admin'] };

describe('the narrowing an address names', () => {
	it('is mine for a reader who can narrow to it, and one Doula for anyone', () => {
		expect(doulaNarrowingOf(new URLSearchParams('mine=true'), doula)).toEqual({ isMine: true, doula: '' });
		expect(doulaNarrowingOf(new URLSearchParams('mine=true'), contractor)).toEqual(EVERY_DOULA);
		expect(doulaNarrowingOf(new URLSearchParams('mine=1&doula=staff-2'), admin)).toEqual({ isMine: false, doula: 'staff-2' });
		expect(doulaNarrowingOf(new URLSearchParams(), doula)).toEqual(EVERY_DOULA);
	});

	it('is written back with what is chosen beside it', () => {
		expect(narrowedAddress('/invoices', EVERY_DOULA)).toBe('/invoices');
		expect(narrowedAddress('/invoices', { isMine: true, doula: '' }, { invoice: 'a b' })).toBe('/invoices?mine=true&invoice=a+b');
		expect(narrowedAddress('/invoices', { isMine: false, doula: 'staff-2' }, { invoice: undefined })).toBe('/invoices?doula=staff-2');
	});
});

describe('choosing a Doula', () => {
	it('says the reader as mine, and anyone else by id', () => {
		expect(doulaNarrowingTo('staff-1', doula)).toEqual({ isMine: true, doula: '' });
		expect(doulaNarrowingTo('staff-2', doula)).toEqual({ isMine: false, doula: 'staff-2' });
		expect(doulaNarrowingTo('staff-1', admin)).toEqual({ isMine: false, doula: 'staff-1' });
		expect(doulaNarrowingTo('', { ...doula, staffId: undefined })).toEqual(EVERY_DOULA);
	});

	it('narrows by either', () => {
		expect([EVERY_DOULA, { isMine: true, doula: '' }, { isMine: false, doula: 'staff-2' }].map((each) => isNarrowed(each))).toEqual([false, true, true]);
	});
});

describe('isDoulaNamed', () => {
	const mine = [{ doulaIds: ['staff-1'] }, {}];
	const another = [{ doulaIds: ['staff-1', 'staff-9'] }];
	const only = { ...doula, hasMultipleDoulas: false };

	it('names them where there is a choice', () => {
		expect(isDoulaNamed(doula, undefined, [])).toBe(true);
	});

	it('names nobody at a Practice of one Doula, until a row is for someone else', () => {
		expect(isDoulaNamed(only, undefined, mine)).toBe(false);
		expect(isDoulaNamed(only, undefined, another)).toBe(true);
	});

	it('reads the one Doula off the roster for a reader who is not a Doula, once it lands', () => {
		const owner = { ...only, roles: ['owner'], staffId: 'staff-7' };
		const roster = [{ value: 'staff-1', label: 'Priya Raman' }];

		expect(isDoulaNamed(owner, undefined, another)).toBe(false);
		expect(isDoulaNamed(owner, roster, mine)).toBe(false);
		expect(isDoulaNamed(owner, roster, another)).toBe(true);
		expect(isDoulaNamed(owner, [], mine)).toBe(true);
	});
});
