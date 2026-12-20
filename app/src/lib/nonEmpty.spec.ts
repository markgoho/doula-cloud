import { describe, expect, it } from 'vitest';
import { firstWord, nonEmptyOf, soleOf, wrapAt } from './nonEmpty.js';

describe('soleOf', () => {
	it('gives the one item of a list of one', () => {
		expect(soleOf(['a'])).toBe('a');
	});

	it('gives nothing for an empty list or a longer one', () => {
		expect(soleOf([])).toBeUndefined();
		expect(soleOf(['a', 'b'])).toBeUndefined();
	});
});

describe('nonEmptyOf', () => {
	it('gives a list that has an item back as one that is known to', () => {
		expect(nonEmptyOf(['a', 'b'])).toEqual(['a', 'b']);
	});

	it('gives nothing for an empty list', () => {
		expect(nonEmptyOf([])).toBeUndefined();
	});
});

describe('wrapAt', () => {
	it('reads the item at an index, coming back to the start past the end', () => {
		expect(wrapAt(['a', 'b', 'c'], 1)).toBe('b');
		expect(wrapAt(['a', 'b', 'c'], 3)).toBe('a');
		expect(wrapAt(['a', 'b', 'c'], 7)).toBe('b');
	});
});

describe('firstWord', () => {
	it('gives the first word of a trimmed text', () => {
		expect(firstWord('  Rowan  Petrosyan ')).toBe('Rowan');
		expect(firstWord('')).toBe('');
	});
});
