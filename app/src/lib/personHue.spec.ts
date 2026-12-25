import { beforeEach, describe, expect, it } from 'vitest';
import {
	AUTOMATIC_HUES,
	HUE_NAMES,
	PERSON_HUES,
	automaticHue,
	forgetColors,
	hueEdge,
	hueFill,
	hueOfPerson,
	hueText,
	rememberDoulaColors,
	rememberPracticeColors
} from './personHue.js';

beforeEach(forgetColors);

describe('automaticHue', () => {
	it.each([
		['a', 'teal'],
		['b', 'green'],
		['c', 'violet'],
		['e', 'olive'],
		['priya', 'blue'],
		['7f3c1d2e-0000-4000-8000-000000000001', 'teal']
	])('gives %s the hue %s, and always will', (id, hue) => {
		expect(automaticHue(id)).toBe(hue);
	});

	it('gives one id the same hue every time, whatever else was asked in between', () => {
		const first = automaticHue('priya');
		automaticHue('bethany');
		expect(automaticHue('priya')).toBe(first);
	});

	it('reaches every automatic hue across a Practice of ids, and no other', () => {
		const seen = new Set(Array.from({ length: 200 }, (_, index) => automaticHue(`id-${index}`)));
		expect([...seen].toSorted((a, b) => a.localeCompare(b))).toEqual([...AUTOMATIC_HUES].toSorted((a, b) => a.localeCompare(b)));
	});

	it('takes an empty id without failing', () => {
		expect(AUTOMATIC_HUES).toContain(automaticHue(''));
	});
});

describe('the colors there are', () => {
	it('gives each of a 14-Doula Practice a color of their own, with a name of its own', () => {
		expect(PERSON_HUES).toHaveLength(14);
		expect(new Set(Object.values(HUE_NAMES)).size).toBe(14);
	});
});

describe('hueOfPerson', () => {
	it('is the color a Practice picked, and the automatic one for everybody else', () => {
		rememberPracticeColors([{ staffId: 'priya', color: 'plum' }]);

		expect(hueOfPerson('priya')).toBe('plum');
		expect(hueOfPerson('a')).toBe('teal');
	});

	it('goes back to automatic when the session is read again without the color', () => {
		rememberPracticeColors([{ staffId: 'priya', color: 'plum' }]);
		rememberPracticeColors();

		expect(hueOfPerson('priya')).toBe('blue');
	});

	it("follows what a Client's reads say of the Doulas they name", () => {
		rememberDoulaColors([{ name: 'Priya Raman', color: 'slate' }, { name: 'Lena Vasquez' }]);
		expect(hueOfPerson('Priya Raman')).toBe('slate');
		expect(hueOfPerson('Lena Vasquez')).toBe(automaticHue('Lena Vasquez'));

		rememberDoulaColors([{ name: 'Priya Raman' }]);
		expect(hueOfPerson('Priya Raman')).toBe(automaticHue('Priya Raman'));
	});
});

describe('how a hue is drawn', () => {
	it('is a fill, the text on it, and an edge that stands out from the page', () => {
		expect([hueFill('plum'), hueText('plum'), hueEdge('plum')]).toEqual(['var(--color-person-plum)', 'var(--color-on-person-plum)', 'var(--color-on-person-plum)']);
		expect(hueEdge('bold-teal')).toBe('var(--color-person-bold-teal)');
	});
});
