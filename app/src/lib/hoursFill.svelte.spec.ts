import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_PROBLEM, RefusalError } from './formErrors.js';
import { HoursFill } from './hoursFill.svelte.js';
import type { InvoiceHours } from './invoiceHours.js';

const hours: InvoiceHours = {
	visits: [{ visitId: 'v1', kind: 'any', minutes: 240, day: '2026-12-03', doulaName: 'Priya Raman' }],
	missing: [],
	totals: []
};

describe('HoursFill', () => {
	it('reads every hour first, and names the days and the Visits on screen as the choice', async () => {
		const load = vi.fn().mockResolvedValue(hours);
		const fill = new HoursFill(load);

		await fill.read();
		expect(load).toHaveBeenCalledWith({ from: undefined, to: undefined });
		expect(fill.isStale).toBe(false);

		fill.from = '2026-12-01';
		expect(fill.isStale).toBe(true);
		await fill.read();
		expect(fill.isStale).toBe(false);
		expect(fill.choice).toEqual({ from: '2026-12-01', visits: [{ visitId: 'v1', kind: 'any', minutes: 240 }] });
	});

	it.each([
		[new RefusalError('x', { from: 'Bad first day' }), { fromError: 'Bad first day', toError: '', error: '' }],
		[new RefusalError('x', { to: 'Bad last day' }), { fromError: '', toError: 'Bad last day', error: '' }],
		[new TypeError('fetch failed'), { fromError: '', toError: '', error: CONNECTION_PROBLEM }],
		[new Error('down'), { fromError: '', toError: '', error: 'down' }]
	])('says where a refusal belongs: %s', async (refusal, said) => {
		const fill = new HoursFill(vi.fn().mockRejectedValue(refusal));

		await fill.read();

		expect(fill).toMatchObject({ ...said, isLoading: false, hours: undefined });
	});

	it.each([
		[{}, 'All not billed yet'],
		[{ from: '2026-12-01' }, 'From Dec 1, 2026'],
		[{ to: '2026-12-15' }, 'Up to Dec 15, 2026'],
		[{ from: '2026-12-01', to: '2026-12-15' }, 'Dec 1, 2026 to Dec 15, 2026']
	])('puts the days it shows in words: %o', async (days, words) => {
		const fill = new HoursFill(vi.fn().mockResolvedValue(hours));
		Object.assign(fill, days);

		await fill.read();

		expect(fill.shownWords).toBe(words);
	});

	it('drops the answer to a read a later one overtook', async () => {
		const first = Promise.withResolvers<InvoiceHours>();
		const failing = Promise.withResolvers<InvoiceHours>();
		const load = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(failing.promise).mockResolvedValue(hours);
		const fill = new HoursFill(load);

		const overtaken = [fill.read(), fill.read()];
		await fill.read();
		first.resolve({ ...hours, visits: [] });
		failing.reject(new Error('late'));
		await Promise.all(overtaken);

		expect(fill.hours).toEqual(hours);
		expect(fill.error).toBe('');
	});
});
