import { describe, expect, it } from 'vitest';
import { fitLabel, forgetMeasured, nameCandidates, repeatedFirstNames, textWidth } from './textFit.js';

describe('fitLabel', () => {
	it('takes the first candidate that fits, longest first', () => {
		expect(fitLabel(['Calla Jankowski', 'Calla'], 200, '')).toBe('Calla Jankowski');
		expect(fitLabel(['Calla Jankowski', 'Calla'], 60, '')).toBe('Calla');
	});

	it('is blank when no candidate fits', () => {
		expect(fitLabel(['Calla Jankowski', 'Calla'], 20, '')).toBe('');
	});

	it('measures a font once per text', () => {
		forgetMeasured();
		expect(textWidth('Away', '')).toBe(36);
	});
});

describe('nameCandidates', () => {
	it('offers the whole name, then the first name', () => {
		expect(nameCandidates('Calla Jankowski', new Set())).toEqual(['Calla Jankowski', 'Calla']);
	});

	it('adds the last initial where a first name repeats', () => {
		expect(nameCandidates('Calla Jankowski', new Set(['Calla']))).toEqual(['Calla Jankowski', 'Calla J.']);
	});

	it('offers a one-word name alone', () => {
		expect(nameCandidates('Madonna', new Set())).toEqual(['Madonna']);
	});
});

describe('repeatedFirstNames', () => {
	it('finds first names shared by different people, not one person twice', () => {
		const repeated = repeatedFirstNames(['Calla Jankowski', 'Calla Jankowski', 'Calla Reyes', 'Morgan Grier']);
		expect([...repeated]).toEqual(['Calla']);
	});
});
