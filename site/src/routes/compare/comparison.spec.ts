import { describe, expect, it } from 'vitest';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { cheaperClients, dollars } from './comparison.js';

describe('the arithmetic on the comparison pages (#3085)', () => {
	it('reads dollars out of the price as the copy writes it', () => {
		expect(dollars('$20')).toBe(20);
		expect(dollars('$20.50')).toBe(20.5);
		const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
		expect(dollars(price)).toBeGreaterThan(0);
	});

	it('counts the births a year that cost less than a flat price', () => {
		expect(cheaperClients(348, 20)).toBe(17);
		expect(cheaperClients(525, 20)).toBe(26);
		expect(cheaperClients(228, 20)).toBe(11);
	});

	it('does not count the birth whose Credits cost exactly the flat price', () => {
		expect(cheaperClients(340, 20)).toBe(16);
	});
});
