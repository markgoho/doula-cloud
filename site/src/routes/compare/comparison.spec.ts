import { describe, expect, it } from 'vitest';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { CHECKED, baaLine, cheaperClients, dollars, sourcesOf, usd, type Comparison } from './comparison.js';
import { insuranceLine } from './doulado/comparison.js';

describe('the arithmetic on the comparison pages (#3085)', () => {
	it('reads dollars out of the price as the copy writes it', () => {
		expect(dollars('$20')).toBe(20);
		expect(dollars('$20.50')).toBe(20.5);
		const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
		expect(dollars(price)).toBeGreaterThan(0);
	});

	it('counts the clients a year that cost less than a flat price', () => {
		expect(cheaperClients(348, 20)).toBe(17);
		expect(cheaperClients(525, 20)).toBe(26);
		expect(cheaperClients(228, 20)).toBe(11);
	});

	it('does not count the client whose Credits cost exactly the flat price', () => {
		expect(cheaperClients(340, 20)).toBe(16);
	});

	it('writes a whole-dollar amount with a thousands separator', () => {
		expect(usd(1200)).toBe('$1,200');
		expect(usd(348)).toBe('$348');
	});
});

describe('the business associate agreement (#3484)', () => {
	const before = versionInForce(TERMS, new Date('2026-12-31T12:00:00Z'));
	const after = versionInForce(TERMS, new Date('2027-01-01T12:00:00Z'));

	it('is not offered on the last day of the Terms that carry none', () => {
		expect(baaLine(before)).toContain("doesn't sign a business associate agreement");
		expect(insuranceLine(before)).toContain("DoulaCloud doesn't sign a BAA or submit claims.");
	});

	it('is stated from the first day of the Terms that carry one', () => {
		expect(baaLine(after)).toContain('the Terms of Service include a business associate agreement (BAA).');
		expect(insuranceLine(after)).toContain("DoulaCloud's Terms of Service include a BAA if HIPAA covers your practice.");
	});
});

describe('the sources a comparison cites (#3085)', () => {
	const comparison: Comparison = {
		tool: 'A tool',
		sources: { a: { url: 'https://example.com/a', title: 'A page' } },
		facts: [
			{ text: 'one', source: 'a' },
			{ text: 'two', source: 'a' }
		],
		flatPrices: [{ label: 'Plan', yearly: 100, source: 'a' }],
		billing: '',
		better: [],
		team: ''
	};

	it('lists each once, with the day it was read', () => {
		expect(sourcesOf(comparison)).toEqual([{ url: 'https://example.com/a', title: 'A page', checked: CHECKED }]);
	});

	it('refuses a fact whose source is not declared', () => {
		const broken = { ...comparison, facts: [{ text: 'three', source: 'missing' }] };
		expect(() => sourcesOf(broken)).toThrow('no source "missing"');
	});
});
