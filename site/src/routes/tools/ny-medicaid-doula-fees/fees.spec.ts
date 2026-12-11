import { describe, expect, it } from 'vitest';
import {
	clampVisits,
	formatCents,
	maximumCents,
	RATES_IN_CENTS,
	totalCents,
	birthCents,
	perinatalCents
} from './fees.js';

describe('the fee schedule (#3086)', () => {
	it('holds the rates as read on 2026-12-10, in cents', () => {
		expect(RATES_IN_CENTS.nyc).toEqual({ perinatalVisit: 9375, birth: 75_000 });
		expect(RATES_IN_CENTS['rest-of-state']).toEqual({ perinatalVisit: 8437, birth: 67_500 });
	});

	it('pays the per-pregnancy maximum the schedule implies', () => {
		expect(maximumCents('nyc')).toBe(150_000);
		expect(maximumCents('rest-of-state')).toBe(134_996);
	});

	it('multiplies visits by the rate', () => {
		expect(perinatalCents('nyc', 3)).toBe(28_125);
		expect(perinatalCents('rest-of-state', 3)).toBe(25_311);
		expect(perinatalCents('nyc', 0)).toBe(0);
	});

	it('pays the birth once, and only when attended', () => {
		expect(birthCents('nyc', true)).toBe(75_000);
		expect(birthCents('rest-of-state', true)).toBe(67_500);
		expect(birthCents('nyc', false)).toBe(0);
	});

	it('adds visits and the birth', () => {
		expect(totalCents('nyc', 2, true)).toBe(18_750 + 75_000);
		expect(totalCents('rest-of-state', 2, false)).toBe(16_874);
	});

	it('stops at 8 visits', () => {
		expect(totalCents('nyc', 9, false)).toBe(totalCents('nyc', 8, false));
		expect(totalCents('nyc', 500, true)).toBe(150_000);
		expect(totalCents('rest-of-state', 12, true)).toBe(134_996);
	});

	it('clamps a count to a whole number from 0 to 8', () => {
		expect(clampVisits(-3)).toBe(0);
		expect(clampVisits(2.9)).toBe(2);
		expect(clampVisits(8)).toBe(8);
		expect(clampVisits(9)).toBe(8);
		expect(clampVisits(NaN)).toBe(0);
		expect(clampVisits(Infinity)).toBe(0);
	});

	it('prints dollars and cents', () => {
		expect(formatCents(9375)).toBe('$93.75');
		expect(formatCents(150_000)).toBe('$1,500.00');
		expect(formatCents(0)).toBe('$0.00');
	});
});
