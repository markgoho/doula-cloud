import { describe, expect, it } from 'vitest';
import {
	clampClients,
	contractorCents,
	dollarsToCents,
	EXAMPLE,
	formatCents,
	isFlatOverFee,
	MAX_CLIENTS,
	MAX_FEE_CENTS,
	payPerClient,
	payPerMonth,
	percentToBasisPoints
} from './pay.js';

describe('the contractor pay arithmetic (#3091)', () => {
	it('turns typed dollars into whole cents without float drift', () => {
		expect(dollarsToCents(19.99)).toBe(1999);
		expect(dollarsToCents(1200)).toBe(120_000);
		expect(dollarsToCents(0.1 + 0.2)).toBe(30);
		expect(dollarsToCents(1.005)).toBe(101);
	});

	it('keeps a fee from 0 to the limit and reads a bad entry as 0', () => {
		expect(dollarsToCents(-5)).toBe(0);
		expect(dollarsToCents(NaN)).toBe(0);
		expect(dollarsToCents(Infinity)).toBe(0);
		expect(dollarsToCents(99_999_999_999)).toBe(MAX_FEE_CENTS);
	});

	it('turns a typed percentage into basis points from 0% to 100%', () => {
		expect(percentToBasisPoints(60)).toBe(6000);
		expect(percentToBasisPoints(62.5)).toBe(6250);
		expect(percentToBasisPoints(33.333)).toBe(3333);
		expect(percentToBasisPoints(-1)).toBe(0);
		expect(percentToBasisPoints(250)).toBe(10_000);
		expect(percentToBasisPoints(NaN)).toBe(0);
	});

	it('keeps a client count a whole number from 0 to the limit', () => {
		expect(clampClients(4.9)).toBe(4);
		expect(clampClients(-2)).toBe(0);
		expect(clampClients(NaN)).toBe(0);
		expect(clampClients(5000)).toBe(MAX_CLIENTS);
	});

	it('takes a percentage of the fee, rounding a half cent up', () => {
		expect(contractorCents(120_000, { kind: 'percent', value: 6000 })).toBe(72_000);
		expect(contractorCents(999, { kind: 'percent', value: 5000 })).toBe(500);
		expect(contractorCents(1001, { kind: 'percent', value: 3333 })).toBe(334);
		expect(contractorCents(120_000, { kind: 'percent', value: 0 })).toBe(0);
		expect(contractorCents(120_000, { kind: 'percent', value: 10_000 })).toBe(120_000);
	});

	it('takes a flat amount as it is', () => {
		expect(contractorCents(120_000, { kind: 'flat', value: 50_000 })).toBe(50_000);
	});

	it('leaves the agency what the contractor does not take, to the cent', () => {
		const pay = payPerClient(1001, { kind: 'percent', value: 3333 });
		expect(pay).toEqual({ contractorCents: 334, agencyCents: 667 });
		expect(pay.contractorCents + pay.agencyCents).toBe(1001);
	});

	it('multiplies one client by the number of clients', () => {
		const pay = payPerMonth(EXAMPLE.feeCents, EXAMPLE.split, EXAMPLE.clients);
		expect(pay.perClient).toEqual({ contractorCents: 72_000, agencyCents: 48_000 });
		expect(pay.contractorCents).toBe(360_000);
		expect(pay.agencyCents).toBe(240_000);
		expect(pay.clients).toBe(5);
	});

	it('counts a month of 0 clients as $0 and clamps the count', () => {
		expect(payPerMonth(120_000, { kind: 'flat', value: 50_000 }, 0).contractorCents).toBe(0);
		expect(payPerMonth(120_000, { kind: 'flat', value: 50_000 }, 5000).clients).toBe(MAX_CLIENTS);
	});

	it('says when a flat amount is more than the fee', () => {
		expect(isFlatOverFee(100_000, { kind: 'flat', value: 100_001 })).toBe(true);
		expect(isFlatOverFee(100_000, { kind: 'flat', value: 100_000 })).toBe(false);
		expect(isFlatOverFee(100_000, { kind: 'percent', value: 10_000 })).toBe(false);
		expect(payPerClient(100_000, { kind: 'flat', value: 120_000 }).agencyCents).toBe(-20_000);
	});

	it('prints dollars and cents', () => {
		expect(formatCents(72_000)).toBe('$720.00');
		expect(formatCents(0)).toBe('$0.00');
		expect(formatCents(-20_000)).toBe('-$200.00');
	});
});
