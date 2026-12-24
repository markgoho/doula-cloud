import { describe, expect, it, vi } from 'vitest';
import { coveredWords, hasHoursToBill, loadInvoiceHours, workedWords } from './invoiceHours.js';
import { jsonResponse } from './testResponse.js';

const reference = { practiceId: 'p1', engagementId: 'e1' };
const nothing = { visits: [], missing: [], totals: [] };

describe('loadInvoiceHours', () => {
	it('sends the days in the body and returns what the BFF filled in', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(nothing));

		await expect(loadInvoiceHours(fetcher, reference, { from: '2026-12-01' })).resolves.toEqual(nothing);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/p1/engagements/e1/contract/invoices/hours', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ from: '2026-12-01' })
		});
	});

	it('throws the refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ code: 'FAILED_PRECONDITION', message: 'Not by the hour' }, 409));

		await expect(loadInvoiceHours(fetcher, reference, {})).rejects.toThrow('Not by the hour');
	});
});

describe('hasHoursToBill', () => {
	it.each([
		[{ ...nothing, hoursCents: 100 }, true],
		[{ ...nothing, hoursCents: 0 }, false],
		[{ ...nothing, hoursCents: -100 }, false],
		[{ ...nothing, totals: [{ kind: 'any' as const, minutes: 60, overMinutes: 0 }] }, true],
		[{ ...nothing, totals: [{ kind: 'any' as const, minutes: 0, overMinutes: 60 }] }, false]
	])('%o: %s', (hours, has) => {
		expect(hasHoursToBill(hours)).toBe(has);
	});
});

describe('workedWords', () => {
	it.each([
		[480, 'daytime', '8 hours, daytime'],
		[600, 'overnight', '10 hours overnight'],
		[60, 'any', '1 hour'],
		[-120, 'any', '2 hours less'],
		[-120, 'overnight', '2 hours less overnight'],
		[-30, 'daytime', '30 minutes less, daytime']
	] as const)('%i minutes, %s: %s', (minutes, kind, words) => {
		expect(workedWords(minutes, kind)).toBe(words);
	});
});

describe('coveredWords', () => {
	it('counts a Visit once however many lines it has, and adds up its hours', () => {
		expect(coveredWords([{ visitId: 'a', kind: 'any', minutes: 60 }])).toBe('1 Visit, 1 hour');
		expect(
			coveredWords([
				{ visitId: 'a', kind: 'daytime', minutes: -240 },
				{ visitId: 'a', kind: 'overnight', minutes: 240 },
				{ visitId: 'b', kind: 'overnight', minutes: 480 }
			])
		).toBe('2 Visits, 8 hours');
	});
});
