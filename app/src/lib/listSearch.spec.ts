import { describe, expect, it } from 'vitest';
import { drawerRows, isSearchShown, SEARCH_PAST_ITEMS, searchResultWords } from './listSearch.js';

describe('isSearchShown', () => {
	it('names ten as the number a list must pass', () => {
		expect(SEARCH_PAST_ITEMS).toBe(10);
	});

	it('is not shown for a list of ten or fewer', () => {
		expect(isSearchShown({ count: 0 })).toBe(false);
		expect(isSearchShown({ count: 3 })).toBe(false);
		expect(isSearchShown({ count: 10 })).toBe(false);
	});

	it('is shown for a list of eleven', () => {
		expect(isSearchShown({ count: 11 })).toBe(true);
	});

	it('is shown for a short page with a next page, since the list is long', () => {
		expect(isSearchShown({ count: 3, hasNextPage: true })).toBe(true);
	});

	it('stays while a search is applied, though it found few', () => {
		expect(isSearchShown({ count: 1, isSearching: true })).toBe(true);
		expect(isSearchShown({ count: 0, isSearching: true })).toBe(true);
	});
});

describe('searchResultWords', () => {
	const visits = { one: 'Visit', many: 'Visits', none: 'No Visits match' };

	it('says nothing was found in the list\'s own words', () => {
		expect(searchResultWords({ ...visits, count: 0 })).toBe('No Visits match');
	});

	it('counts one and many', () => {
		expect(searchResultWords({ ...visits, count: 1 })).toBe('1 Visit');
		expect(searchResultWords({ ...visits, count: 12 })).toBe('12 Visits');
	});

	it('claims no total for a page of a longer list, one with nothing on it included', () => {
		expect(searchResultWords({ ...visits, count: 30, hasMore: true })).toBe('30 Visits shown');
		expect(searchResultWords({ ...visits, count: 0, hasMore: true })).toBe('0 Visits shown');
	});
});

describe('drawerRows', () => {
	it.each([
		{ found: 5, hasNextPage: false, drawn: 5, hasMore: false },
		{ found: 6, hasNextPage: false, drawn: 5, hasMore: true },
		{ found: 2, hasNextPage: true, drawn: 2, hasMore: true }
	])('draws $drawn of $found, more: $hasMore', ({ found, hasNextPage, drawn, hasMore }) => {
		const rows = drawerRows(
			Array.from({ length: found }, (_, index) => index),
			hasNextPage
		);
		expect(rows.choices).toHaveLength(drawn);
		expect(rows.hasMore).toBe(hasMore);
	});
});
