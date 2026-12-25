import { describe, expect, it } from 'vitest';
import { centsToDollars, dollarsToCents, dollarsToCentsOrZero, formatMoney } from './money.js';

describe('formatMoney', () => {
	it('renders a two-decimal currency from its minor-unit cents', () => {
		expect(formatMoney(2000, 'usd')).toBe('$20.00');
	});

	it('renders a partial-dollar amount', () => {
		expect(formatMoney(550, 'usd')).toBe('$5.50');
	});

	it('accepts an uppercase currency code the same as lowercase', () => {
		expect(formatMoney(2000, 'USD')).toBe(formatMoney(2000, 'usd'));
	});

	it('renders a zero-decimal currency without dividing by 100', () => {
		expect(formatMoney(2000, 'jpy')).toBe('¥2,000');
	});
});

describe('dollars typed into a field', () => {
	it.each([
		['19.99', 1999],
		['150', 15_000],
		['50.5', 5050],
		['.50', 50],
		['5.', 500],
		['150.005', 15_001],
		[' $1,250.50 ', 125_050],
		['1,000,000', 100_000_000]
	])('reads %j as %i cents', (typed, cents) => {
		expect(dollarsToCents(typed)).toBe(cents);
		expect(dollarsToCentsOrZero(typed)).toBe(cents);
	});

	it.each(['', ' ', '$', '.', '-5', 'abc', '1e5', '1,50', '$1,0', '12 34', '1.2.3', '99999999999999999999'])('refuses %j', (typed) => {
		expect(dollarsToCents(typed)).toBeUndefined();
		expect(dollarsToCentsOrZero(typed)).toBeUndefined();
	});

	it('takes zero only where nothing is an answer', () => {
		expect(dollarsToCents('0.00')).toBeUndefined();
		expect(dollarsToCentsOrZero('0.00')).toBe(0);
	});

	it('writes cents back as a field shows them', () => {
		expect([centsToDollars(15_000), centsToDollars(15_050)]).toEqual(['150.00', '150.50']);
	});
});
