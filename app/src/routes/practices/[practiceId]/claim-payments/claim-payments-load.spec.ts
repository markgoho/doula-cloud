import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '#lib/testResponse.js';
import { loadedValue } from '#lib/testStreamedRead.js';
import { claimPaymentsPath, claimStateWords, depositsSummary, formatPayment, loadClaimPayments } from '#lib/claimPayments.js';
import { load } from './+page.js';

afterEach(() => {
	vi.unstubAllGlobals();
});

const empty = { items: [], hasMore: false, totalCents: 0, depositCount: 0, payers: [] };

describe('claim-payments/+page.ts load', () => {
	it('reads the Practice claim payments and hands over the page', async () => {
		const fetchMock = vi.fn(async () => jsonResponse(empty));
		vi.stubGlobal('fetch', fetchMock);

		const data = load({ depends: () => {}, params: { practiceId: 'practice-1' }, url: new URL('https://example.test/practices/practice-1/claim-payments') } as Parameters<typeof load>[0]);

		expect(fetchMock).toHaveBeenCalledWith('/api/practices/practice-1/claim-payments', expect.objectContaining({ credentials: 'include' }));
		await expect(loadedValue(data)).resolves.toEqual(empty);
	});
});

describe('claimPayments.ts', () => {
	it('names the path with and without a cursor', () => {
		expect(claimPaymentsPath('p1')).toBe('/api/practices/p1/claim-payments');
		expect(claimPaymentsPath('p1', 'a b')).toBe('/api/practices/p1/claim-payments?cursor=a+b');
	});

	it('loads a page and throws the refusal in words when the read fails', async () => {
		await expect(loadClaimPayments(async () => jsonResponse(empty), 'p1')).resolves.toEqual(empty);
		await expect(loadClaimPayments(async () => jsonResponse({ error: 'Nope.' }, 403), 'p1')).rejects.toThrow();
	});

	it('words states, amounts and the count line', () => {
		expect(claimStateWords('paid')).toBe('Paid');
		expect(claimStateWords('paid_in_part')).toBe('Paid in part');
		expect(claimStateWords('reversed')).toBe('Taken back');
		expect(formatPayment(9375)).toBe('$93.75');
		expect(formatPayment(-4375)).toBe('−$43.75');
		expect(depositsSummary(1, 1)).toBe('1 deposit from 1 payer');
		expect(depositsSummary(3, 2)).toBe('3 deposits from 2 payers');
	});
});
