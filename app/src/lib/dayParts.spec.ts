import { describe, expect, it } from 'vitest';
import { dayParts } from './dayParts.js';

describe('dayParts', () => {
	it('splits a day into year, month and date numbers', () => {
		expect(dayParts('2027-01-04')).toEqual([2027, 1, 4]);
	});

	it('gives NaN for a part a short value does not have', () => {
		expect(dayParts('2027-01')).toEqual([2027, 1, NaN]);
		expect(dayParts('')).toEqual([0, NaN, NaN]);
	});
});
