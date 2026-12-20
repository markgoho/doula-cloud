import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	PRIVACY,
	TERMS,
	creditPrice,
	creditPriceForCopy,
	laterVersions,
	type LegalDocument,
	type LegalVersion,
	versionInForce,
	versionPath
} from './legal.js';

/*
 * The version agreement (#1556's third seam). The BFF records which
 * version of each document an Owner agreed to (ADR-0053, #1547), and this
 * site prints the text of that version. The two histories are a mirrored
 * pair, like SITE_ORIGIN and website.SiteBaseURL, so this spec reads the
 * Go source the BFF compiles -- the same move app/'s spelling spec makes
 * -- and fails when the two disagree about any version: its date, its
 * material flag, or its line of what changed.
 */
const goSource = readFileSync(
	fileURLToPath(new URL('../../../api/internal/legal/legal.go', import.meta.url)),
	'utf8'
);

// A version of the Terms carries the price of a Credit, CreditPriceCents,
// after Change (#1834). A version that raises it carries one more field,
// PriceRise, last; one that does not leaves it out, and so does its
// mirror here.
function goHistory(variable: string, source = goSource): LegalVersion[] {
	const block = new RegExp(String.raw`^var ${variable} = Document\{\n([\s\S]*?)^\}`, 'm').exec(source);
	if (!block) throw new Error(`api/internal/legal/legal.go declares no ${variable}`);
	return (block[1] ?? '')
		.matchAll(
			/\{Effective: "([^"]+)", Material: (true|false), Change: "([^"]+)"(?:, CreditPriceCents: (\d+))?(?:, PriceRise: "([^"]+)")?\}/g
		)
		.map((match) => {
			const effective = match.at(1) ?? '';
			const material = match.at(2);
			const change = match.at(3) ?? '';
			const creditPriceCents = match.at(4);
			const priceRise = match.at(5);
			return {
				effective,
				material: material === 'true',
				change,
				...(creditPriceCents !== undefined && { creditPriceCents: Number(creditPriceCents) }),
				...(priceRise !== undefined && { priceRise })
			};
		})
		.toArray();
}

describe('the version of each document, on the site and in the BFF', () => {
	it.each([
		['Terms', TERMS],
		['Privacy', PRIVACY]
	] as const)('%s: both hold the same history', (variable, legalDocument: LegalDocument) => {
		const bff = goHistory(variable);
		expect(bff.length).toBeGreaterThan(0);
		expect(legalDocument.versions).toEqual(bff);
	});

	// No shipped version raises the price yet, so a Go literal stands in
	// for the first one that will.
	it('reads the reason for a rise in the price of a Credit', () => {
		const source = [
			'var Terms = Document{',
			'\t\t{Effective: "2026-09-29", Material: false, Change: "First version.", CreditPriceCents: 2000},',
			'\t\t{Effective: "2027-03-01", Material: true, Change: "A Credit costs $50.", CreditPriceCents: 5000, PriceRise: "Card fees went up."},',
			'}'
		].join('\n');
		expect(goHistory('Terms', source)).toEqual([
			{ effective: '2026-09-29', material: false, change: 'First version.', creditPriceCents: 2000 },
			{
				effective: '2027-03-01',
				material: true,
				change: 'A Credit costs $50.',
				creditPriceCents: 5000,
				priceRise: 'Card fees went up.'
			}
		]);
	});

	it('finds nothing to compare for a variable the Go file does not declare', () => {
		expect(() => goHistory('Nothing')).toThrow('declares no Nothing');
	});
});

// A history with a version in force and a material one still to come:
// the 30 days of notice (#1816).
const HISTORY: LegalDocument = {
	name: 'Terms of Service',
	path: '/terms',
	versions: [
		{ effective: '2026-09-29', material: false, change: 'First version.' },
		{ effective: '2026-10-03', material: false, change: 'Writes the name of the product as one word.' },
		{ effective: '2026-11-01', material: true, change: 'The price of a Credit changes.' }
	]
};

function versionAt(legalDocument: LegalDocument, index: number): LegalVersion {
	const version = legalDocument.versions.at(index);
	if (version === undefined) throw new Error(`no version at ${index}`);
	return version;
}

describe('versionInForce', () => {
	it('is the newest version that has started, not the newest version', () => {
		expect(versionInForce(HISTORY, new Date('2026-10-20T12:00:00Z')).effective).toBe('2026-10-03');
	});

	// The reading the BFF gives the same date: midnight UTC, which is the
	// evening before in New York.
	it('starts a version at midnight UTC on its date', () => {
		expect(versionInForce(HISTORY, new Date('2026-10-31T23:59:59.999Z')).effective).toBe('2026-10-03');
		expect(versionInForce(HISTORY, new Date('2026-11-01T00:00:00Z')).effective).toBe('2026-11-01');
		expect(versionInForce(HISTORY, new Date('2026-10-31T21:00:00-04:00')).effective).toBe('2026-11-01');
	});

	it('refuses a date before the first version, which no page can print', () => {
		expect(() => versionInForce(HISTORY, new Date('2026-09-01T00:00:00Z'))).toThrow(
			'no version of the Terms of Service is in force on 2026-09-01'
		);
	});

	it.each([TERMS, PRIVACY])('finds a version of the $name in force today', (legalDocument) => {
		expect(versionInForce(legalDocument, new Date())).toBeDefined();
	});
});

describe('laterVersions', () => {
	it('is every version after the one given, oldest first, whatever the date', () => {
		expect(laterVersions(HISTORY, versionAt(HISTORY, 1)).map(({ effective }) => effective)).toEqual(['2026-11-01']);
		expect(laterVersions(HISTORY, versionAt(HISTORY, 2))).toEqual([]);
	});
});

describe('versionPath', () => {
	// The BFF's email links this address (api/internal/legalnotice).
	it('is the document address and the date the version takes effect', () => {
		expect(versionPath(HISTORY, versionAt(HISTORY, 2))).toBe('/terms/2026-11-01');
	});
});

describe('creditPrice', () => {
	// In dollars and cents, the way a version of the Terms writes it, and
	// the same on every build machine whatever its locale (#1841).
	it('is the price a version of the Terms states, as the Terms write it', () => {
		expect(creditPrice({ effective: '2026-09-29', material: false, change: 'First version.', creditPriceCents: 2000 })).toBe(
			'$20.00'
		);
		expect(creditPrice({ effective: '2027-03-01', material: true, change: 'A rise.', creditPriceCents: 125_050 })).toBe(
			'$1,250.50'
		);
	});

	it('refuses a version that states no price, such as one of the Privacy Policy', () => {
		expect(() => creditPrice(versionAt(PRIVACY, 0))).toThrow('the version of 2026-09-29 states no price of a Credit');
	});
});

describe('creditPriceForCopy', () => {
	const version = { effective: '2026-09-29', material: false, change: 'First version.', creditPriceCents: 2000 };

	it('writes a whole-dollar price with no cents, and a count of Credits as a multiple of it', () => {
		expect(creditPriceForCopy(version)).toBe('$20');
		expect(creditPriceForCopy(version, 2)).toBe('$40');
	});

	it('keeps the cents of a price that is not whole dollars', () => {
		expect(creditPriceForCopy({ ...version, creditPriceCents: 2050 })).toBe('$20.50');
	});

	it('refuses a version that states no price', () => {
		expect(() => creditPriceForCopy(versionAt(PRIVACY, 0))).toThrow('states no price of a Credit');
	});
});
