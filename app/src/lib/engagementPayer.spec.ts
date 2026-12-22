import { describe, expect, it, vi } from 'vitest';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import {
	checkEligibility,
	endPayer,
	isCheckedKind,
	isCheckable,
	isInForce,
	loadPayerOffer,
	loadPayerPeriods,
	requiresJurisdiction,
	requiresMemberId,
	payerLabel,
	recordPayer
} from './engagementPayer.js';

const ok = (body: unknown, status = 200) => Response.json(body, { status });

describe('payerLabel', () => {
	it.each([
		[{ kind: 'medicaid_ffs' as const, planName: 'New York Medicaid' }, 'New York Medicaid'],
		[{ kind: 'medicaid_ffs' as const }, 'Medicaid'],
		[{ kind: 'medicaid_managed_care' as const }, 'Medicaid Managed Care'],
		[{ kind: 'tricare' as const }, 'TRICARE'],
		[{ kind: 'commercial' as const }, 'Commercial insurance'],
		[{ kind: 'private_pay' as const }, 'Private pay']
	])('names %o as %s', (item, words) => {
		expect(payerLabel(item)).toBe(words);
	});
});

describe('what each kind asks for', () => {
	it('confirms Medicaid, Managed Care and TRICARE by an Eligibility check, and no other kind', () => {
		expect(['medicaid_ffs', 'medicaid_managed_care', 'tricare', 'commercial', 'private_pay'].map((kind) => isCheckedKind(kind as never))).toEqual([true, true, true, false, false]);
	});

	it('asks a state of the two Medicaid kinds and a member ID of every kind but private pay', () => {
		expect(requiresJurisdiction('medicaid_ffs')).toBe(true);
		expect(requiresJurisdiction('tricare')).toBe(false);
		expect(requiresMemberId('private_pay')).toBe(false);
		expect(requiresMemberId('commercial')).toBe(true);
	});
});

describe('isCheckable', () => {
	it.each([
		['from later this month', { effectiveFrom: '2027-04-30' }, true],
		['from next month', { effectiveFrom: '2027-05-01' }, false],
		['from the same month a year on', { effectiveFrom: '2028-04-01' }, false],
		['ending today', { effectiveFrom: '2027-01-01', effectiveTo: '2027-04-10' }, true],
		['ended yesterday', { effectiveFrom: '2027-01-01', effectiveTo: '2027-04-09' }, false]
	])('%s', (_name, item, expected) => {
		expect(isCheckable(item, '2027-04-10')).toBe(expected);
	});
});

describe('isInForce', () => {
	it.each([
		['before it starts', { effectiveFrom: '2027-03-01' }, '2027-02-28', false],
		['on its first day', { effectiveFrom: '2027-03-01' }, '2027-03-01', true],
		['on its last day', { effectiveFrom: '2027-03-01', effectiveTo: '2027-03-31' }, '2027-03-31', true],
		['after it ends', { effectiveFrom: '2027-03-01', effectiveTo: '2027-03-31' }, '2027-04-01', false]
	])('is for %s', (_name, item, today, expected) => {
		expect(isInForce(item, today)).toBe(expected);
	});
});

describe('the Payer calls', () => {
	it('reads the periods and the offer', async () => {
		const fetcher = vi.fn().mockResolvedValueOnce(ok({ items: [{ id: 'p-1' }] })).mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ offer: { memberId: 'X' } }));

		expect(await loadPayerPeriods(fetcher, 'pr', 'en')).toEqual([{ id: 'p-1' }]);
		expect(await loadPayerOffer(fetcher, 'pr', 'en')).toBeUndefined();
		expect(await loadPayerOffer(fetcher, 'pr', 'en')).toEqual({ memberId: 'X' });
		expect(fetcher.mock.calls[0]?.[0]).toBe('/api/practices/pr/engagements/en/payer-periods');
		expect(fetcher.mock.calls[1]?.[0]).toBe('/api/practices/pr/engagements/en/payer-offer');
	});

	it('posts a Payer and its end', async () => {
		const fetcher = vi.fn().mockImplementation(async () => ok({ id: 'p-1' }, 201));

		await recordPayer(fetcher, 'pr', 'en', { kind: 'tricare', jurisdiction: '', plan: '', memberId: 'M1', sex: 'F', effectiveFrom: '2027-01-02' });
		await endPayer(fetcher, 'pr', 'en', 'p-1', '2027-05-01');

		expect(fetcher.mock.calls[1]?.[0]).toBe('/api/practices/pr/engagements/en/payer-periods/p-1/end');
		expect(sentJson(sentRequests(fetcher)[1]?.[1])).toEqual({ effectiveTo: '2027-05-01' });
	});

	it('asks for an Eligibility check of one period', async () => {
		const fetcher = vi.fn().mockImplementation(async () => ok({ id: 'p-1', lastCheck: { outcome: 'covered', message: 'x' } }));

		const period = await checkEligibility(fetcher, 'pr', 'en', 'p-1');

		expect(period.lastCheck?.outcome).toBe('covered');
		expect(fetcher.mock.calls[0]?.[0]).toBe('/api/practices/pr/engagements/en/payer-periods/p-1/eligibility-check');
		expect(sentRequests(fetcher)[0]?.[1]?.method).toBe('POST');
	});

	it('throws the refusal the server gave', async () => {
		const fetcher = vi.fn().mockImplementation(async () => ok({ code: 'CONFLICT', message: 'Another Payer already covers some of those dates.' }, 409));

		await expect(loadPayerPeriods(fetcher, 'pr', 'en')).rejects.toThrow('Another Payer already covers some of those dates.');
	});
});
