import { describe, expect, it } from 'vitest';
import { PERSON_HUES, hueOfPerson } from './personHue.js';

describe('hueOfPerson', () => {
	it.each([
		['a', 'teal'],
		['b', 'green'],
		['c', 'violet'],
		['e', 'olive'],
		['priya', 'blue'],
		['7f3c1d2e-0000-4000-8000-000000000001', 'teal']
	])('gives %s the hue %s, and always will', (id, hue) => {
		expect(hueOfPerson(id)).toBe(hue);
	});

	it('gives one id the same hue every time, whatever else was asked in between', () => {
		const first = hueOfPerson('priya');
		hueOfPerson('bethany');
		expect(hueOfPerson('priya')).toBe(first);
	});

	it('reaches every hue across a Practice of ids', () => {
		const seen = new Set(Array.from({ length: 200 }, (_, index) => hueOfPerson(`id-${index}`)));
		expect(seen.size).toBe(PERSON_HUES.length);
	});

	it('takes an empty id without failing', () => {
		expect(PERSON_HUES).toContain(hueOfPerson(''));
	});
});
