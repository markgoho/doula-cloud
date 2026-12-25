/*
 * #768. "Overdue" is derived, never stored. Since #1965 the BFF derives
 * it: an Invoice is late from the start of the day after its `dueOn` in
 * the Practice's own timezone, and each row of the Practice-wide list
 * carries `daysOverdue`, counted at the same instant as the page's
 * overdue figure. The screen prints what it was sent.
 *
 * Its own file rather than more of `invoice.spec.ts`: that file is the
 * Invoice module's request surface, and this is what the screen makes of
 * what comes back from it.
 */
import { describe, expect, it, vi } from 'vitest';
import {
	loadPaymentTerms,
	loadPracticeInvoices,
	overdueWords,
	setPaymentTerms
} from './invoice.js';

import { jsonResponse } from './testResponse.js';

describe('overdueWords', () => {
	it('says how late an unpaid invoice is, in the plural it earns', () => {
		expect(overdueWords(1)).toBe('1 day overdue');
		expect(overdueWords(3)).toBe('3 days overdue');
	});
});

describe('loadPracticeInvoices with a view', () => {
	it('asks for the narrowing in the address of the first page, and in the body beside a cursor', async () => {
		const fetcher = vi.fn().mockImplementation(async () => jsonResponse({ items: [], hasMore: false }));
		await loadPracticeInvoices(fetcher, 'practice-1', undefined, 'overdue');
		await loadPracticeInvoices(fetcher, 'practice-1', 'cursor-1', 'unpaid');
		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/practices/practice-1/invoices?overdue=true');
		expect(fetcher).toHaveBeenNthCalledWith(
			2,
			'/api/practices/practice-1/invoices/list',
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ view: 'unpaid', search: '', cursor: 'cursor-1' }) })
		);
	});
});

describe('payment terms', () => {
	it("reads a practice's terms, and whether they are the default", async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ netDays: 30, isDefault: true }));

		const terms = await loadPaymentTerms(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/payment-terms');
		expect(terms).toEqual({ netDays: 30, isDefault: true });
	});

	it('throws with the response body text when the read is refused', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not permitted to read this', 403));

		await expect(loadPaymentTerms(fetcher, 'practice-1')).rejects.toThrow('not permitted to read this');
	});

	it("sets a practice's terms and returns what the BFF stored", async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ netDays: 45, isDefault: false }));

		const terms = await setPaymentTerms(fetcher, 'practice-1', 45);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/payment-terms', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ netDays: 45 })
		});
		expect(terms).toEqual({ netDays: 45, isDefault: false });
	});

	it('throws with the response body text when the BFF refuses', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse('Days to pay must be a whole number of days from 1 to 365', 400));

		await expect(setPaymentTerms(fetcher, 'practice-1', 0)).rejects.toThrow('Days to pay must be');
	});
});
