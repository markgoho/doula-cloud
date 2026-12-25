import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { PRIVACY, TERMS, type LegalDocument, type LegalVersion, creditPrice, versionInForce } from './legal.js';
import { textDates, versionWithText, versionsWithText, textOf } from './legalTexts.js';

describe('the text of each version (#1816)', () => {
	it.each([TERMS, PRIVACY])('the $name: every text is a version in the history', (legalDocument) => {
		const history = new Set(legalDocument.versions.map(({ effective }) => effective));
		expect(textDates(legalDocument).filter((date) => !history.has(date))).toEqual([]);
	});

	// So a coming version always has a page, and a text is never dropped
	// from the middle of the history.
	it.each([TERMS, PRIVACY])('the $name: every version from the first text on has one', (legalDocument) => {
		const texted = versionsWithText(legalDocument);
		const [firstTexted] = texted;
		expect(firstTexted).toBeDefined();
		const fromFirstText = legalDocument.versions.indexOf(firstTexted as LegalVersion); // defined by the line above
		expect(texted).toEqual(legalDocument.versions.slice(fromFirstText));
	});

	it.each([TERMS, PRIVACY])('the $name: the version in force today has a text', (legalDocument) => {
		const inForce = versionInForce(legalDocument, new Date());
		expect(textOf(legalDocument, inForce)).toBeDefined();
	});

	// A version's text is the words a Practice agreed to, so it is typed,
	// not printed from the history; this holds the two to one price, so a
	// new version that changes `creditPriceCents` and not its text, or the
	// other way round, fails here (#1841).
	it.each(versionsWithText(TERMS))('the Terms of $effective state the price of a Credit their version carries', async (version) => {
		const { container } = await render(textOf(TERMS, version), { effective: version.effective });
		expect(container.textContent).toContain(`A Credit costs ${creditPrice(version)},`);
	});

	it('finds the version a page names, and no version without a text', () => {
		for (const date of ['2026-10-03', '2026-12-26']) {
			expect(versionWithText(TERMS, date)).toBe(TERMS.versions.find(({ effective }) => effective === date));
		}
		expect(versionWithText(TERMS, '2026-09-29')).toBeUndefined();
		expect(versionWithText(TERMS, 'not-a-date')).toBeUndefined();
	});

	it('refuses a version with no text, and a document it does not hold', () => {
		const unknown: LegalDocument = { name: 'Cookie Policy', path: '/cookies', versions: [] };
		expect(() => textOf(TERMS, { effective: '2026-09-29', material: false, change: 'First version.' })).toThrow('the Terms of Service has no text for 2026-09-29');
		expect(() => textOf(unknown, { effective: '2026-10-01', material: false, change: 'First version.' })).toThrow(
			'the Cookie Policy has no text for 2026-10-01'
		);
		expect(versionsWithText(unknown)).toEqual([]);
		expect(textDates(unknown)).toEqual([]);
	});
});
