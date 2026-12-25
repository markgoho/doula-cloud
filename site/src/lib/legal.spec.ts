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

const bffFile = (name: string) => {
	const url = new URL(`../../../api/internal/legal/${name}`, import.meta.url);
	return readFileSync(fileURLToPath(url), 'utf8');
};

describe('the shipped histories', () => {
	it('are the ones the BFF embeds', () => {
		const embedded: unknown = JSON.parse(bffFile('history.json'));
		expect({ terms: TERMS.versions, privacy: PRIVACY.versions }).toEqual(embedded);
		expect(bffFile('legal.go')).toContain('//go:embed history.json');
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
