import { SERVICE_PROBLEM } from './formErrors.js';
import { describe, expect, it, vi } from 'vitest';
import {
	centsToDollars,
	dollarsToCents,
	hourlyToCents,
	hoursPriceCents,
	hoursToMinutes,
	hoursWords,
	loadRates,
	removeRate,
	savePostpartumHours,
	saveRate
} from './rates.js';
import { jsonResponse } from './testResponse.js';

describe('loadRates', () => {
	it('fetches the practice path and returns the decoded rates', async () => {
		const rates = {
			rates: [
				{ kind: 'birth', amountCents: 15_000 },
				{ kind: 'postpartum' }
			]
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(rates));

		const result = await loadRates(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/rates');
		expect(result).toEqual(rates);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('internal error', 500));

		await expect(loadRates(fetcher, 'practice-1')).rejects.toThrow(SERVICE_PROBLEM);
	});
});

describe('saveRate', () => {
	it('PUTs amountCents as JSON to the practice/kind path', async () => {
		const saved = { kind: 'birth', amountCents: 15_000 };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(saved));

		const result = await saveRate(fetcher, 'practice-1', 'birth', 15_000);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/rates/birth', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ amountCents: 15_000 })
		});
		expect(result).toEqual(saved);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('only a Practice Owner or Admin can do that', 403));

		await expect(saveRate(fetcher, 'practice-1', 'birth', 15_000)).rejects.toThrow(
			'only a Practice Owner or Admin can do that'
		);
	});
});

describe('removeRate', () => {
	it('DELETEs the practice/kind path and returns the kind with no rate', async () => {
		const removed = { kind: 'postpartum' };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(removed));

		const result = await removeRate(fetcher, 'practice-1', 'postpartum');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/rates/postpartum', { method: 'DELETE' });
		expect(result).toEqual(removed);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('only a Practice Owner or Admin can do that', 403));

		await expect(removeRate(fetcher, 'practice-1', 'postpartum')).rejects.toThrow(
			'only a Practice Owner or Admin can do that'
		);
	});
});

describe('savePostpartumHours', () => {
	it('PUTs the whole card, a part not sold left out', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ hourlyCents: 4500 }));

		const saved = await savePostpartumHours(fetcher, 'practice-1', { includedMinutes: undefined, hourlyCents: 4500 });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/rates/postpartum-hours', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: '{"hourlyCents":4500}'
		});
		expect(saved).toEqual({ hourlyCents: 4500 });
	});

	it('throws the refusal with the field it names', async () => {
		const refusal = { code: 'INVALID_ARGUMENT', message: 'refused', details: { hourlyCents: 'Enter an hourly rate' } };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(refusal, 400));

		await expect(savePostpartumHours(fetcher, 'practice-1', {})).rejects.toMatchObject({ details: refusal.details });
	});
});

describe('hours', () => {
	it.each([
		['24', 1440],
		['0.25', 15],
		['10000', 600_000],
		['10000.25', undefined],
		['1.1', undefined],
		['0', undefined],
		['-1', undefined],
		['', undefined],
		['a few', undefined]
	])('reads %j as minutes', (typed, minutes) => {
		expect(hoursToMinutes(typed)).toBe(minutes);
	});

	it('says one hour and any other number as a person does', () => {
		expect(hoursWords(60)).toBe('1 hour');
		expect(hoursWords(750)).toBe('12.5 hours');
		expect(hoursWords(95)).toBe('1.58 hours');
	});

	it.each([
		['45', 4500],
		['1', 100],
		['0.99', undefined],
		['100000.01', undefined],
		['', undefined]
	])('reads %j as an hourly rate', (typed, cents) => {
		expect(hourlyToCents(typed)).toBe(cents);
	});

	it.each([
		[1440, 4500, 108_000],
		[30, 4501, 2251],
		[15, 4501, 1125]
	])('prices %i minutes at %i cents, half a cent up', (minutes, rate, cents) => {
		expect(hoursPriceCents(minutes, rate)).toBe(cents);
	});
});

describe('dollarsToCents', () => {
	it('converts a whole-dollar string to cents', () => {
		expect(dollarsToCents('150')).toBe(15_000);
	});

	it('converts a fractional-dollar string to cents, rounding', () => {
		expect(dollarsToCents('150.005')).toBe(15_001);
	});

	it('rejects zero', () => {
		expect(dollarsToCents('0')).toBeUndefined();
	});

	it('rejects a negative amount', () => {
		expect(dollarsToCents('-5')).toBeUndefined();
	});

	it('rejects a non-numeric string', () => {
		expect(dollarsToCents('not a number')).toBeUndefined();
	});
});

describe('centsToDollars', () => {
	it('renders a whole-dollar amount with two decimal places', () => {
		expect(centsToDollars(15_000)).toBe('150.00');
	});

	it('renders a fractional-dollar amount', () => {
		expect(centsToDollars(15_050)).toBe('150.50');
	});
});
