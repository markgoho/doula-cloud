import { describe, expect, it } from 'vitest';
import { isSearchShown, SEARCH_PAST_ITEMS } from './listSearch.js';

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
