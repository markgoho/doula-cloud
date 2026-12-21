import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '#lib/testResponse.js';
import { loadedValue } from '#lib/testStreamedRead.js';
import { claimStateWords, depositsSummary, formatPayment, loadClaimPayments, paidPeriodOf, paidPeriodQuery } from '#lib/claimPayments.js';
import { load } from './+page.js';

afterEach(() => {
	vi.unstubAllGlobals();
});

const empty = { items: [], hasMore: false, totalCents: 0, depositCount: 0, payers: [] };

function setup(query = '') {
	const fetchMock = vi.fn(async () => jsonResponse(empty));
	vi.stubGlobal('fetch', fetchMock);
	const url = new URL(`https://example.test/practices/practice-1/claim-payments${query}`);
	const data = load({ depends: () => {}, params: { practiceId: 'practice-1' }, url } as Parameters<typeof load>[0]);
	return { fetchMock, data };
}

describe('claim-payments/+page.ts load', () => {
	it('reads the Practice claim payments and hands over the page', async () => {
		const { fetchMock, data } = setup();

		expect(fetchMock).toHaveBeenCalledWith('/api/practices/practice-1/claim-payments', expect.objectContaining({ credentials: 'include' }));
		await expect(loadedValue(data)).resolves.toEqual(empty);
	});

	it('asks the BFF for the days in the address (#3477)', async () => {
		const { fetchMock, data } = setup('?from=2027-03-01&to=2027-03-31');

		await loadedValue(data);
		expect(fetchMock).toHaveBeenCalledWith('/api/practices/practice-1/claim-payments?paidFrom=2027-03-01&paidTo=2027-03-31', expect.anything());
	});
});

describe('paid period (#3477)', () => {
	it('reads two days that are not a range as no period', () => {
		expect(paidPeriodOf(new URLSearchParams('from=2027-03-31&to=2027-03-01'))).toBeUndefined();
		expect(paidPeriodOf(new URLSearchParams('from=2027-03-01'))).toBeUndefined();
		expect(paidPeriodOf(new URLSearchParams('from=2027-03-01&to=2027-03-31'))).toEqual({ from: '2027-03-01', to: '2027-03-31' });
		expect(paidPeriodQuery({ from: '2027-03-01', to: '2027-03-31' })).toBe('?from=2027-03-01&to=2027-03-31');
		expect(paidPeriodQuery(undefined)).toBe('');
	});
});

describe('claimPayments.ts', () => {
	it('asks for the path with and without a cursor', async () => {
		const asked: string[] = [];
		const fetcher = async (path: string) => {
			asked.push(path);
			return jsonResponse(empty);
		};
		await loadClaimPayments(fetcher, 'p1');
		await loadClaimPayments(fetcher, 'p1', 'a b');
		expect(asked).toEqual(['/api/practices/p1/claim-payments', '/api/practices/p1/claim-payments?cursor=a+b']);
	});

	it('loads a page and throws the refusal in words when the read fails', async () => {
		await expect(loadClaimPayments(async () => jsonResponse(empty), 'p1')).resolves.toEqual(empty);
		await expect(loadClaimPayments(async () => jsonResponse({ error: 'Nope.' }, 403), 'p1')).rejects.toThrow('Nope.');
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
