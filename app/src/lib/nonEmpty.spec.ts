import { describe, expect, it } from 'vitest';
import { firstWord, soleOf } from './nonEmpty.js';

describe('soleOf', () => {
	it('gives the one item of a list of one', () => {
		expect(soleOf(['a'])).toBe('a');
	});

	it('gives nothing for an empty list or a longer one', () => {
		expect(soleOf([])).toBeUndefined();
		expect(soleOf(['a', 'b'])).toBeUndefined();
	});
});

describe('firstWord', () => {
	it('gives the first word of a trimmed text', () => {
		expect(firstWord('  Rowan  Petrosyan ')).toBe('Rowan');
		expect(firstWord('')).toBe('');
	});
});
