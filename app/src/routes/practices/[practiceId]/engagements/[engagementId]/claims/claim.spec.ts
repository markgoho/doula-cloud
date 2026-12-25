import { describe, expect, it } from 'vitest';
import { claimBadgeVariant, type ClaimState, limitWords, paidWords } from './claim.js';

describe('claimBadgeVariant', () => {
	it.each<[ClaimState, string]>([
		['paid', 'success'],
		['paid_in_part', 'warning'],
		['not_sent', 'warning'],
		['not_accepted', 'error'],
		['not_paid', 'error'],
		['cannot_send_again', 'error'],
		['with_payer', 'accent'],
		['voided', 'neutral'],
		['closed', 'neutral']
	])('draws %s as %s', (state, variant) => {
		expect(claimBadgeVariant(state)).toBe(variant);
	});
});

describe('paidWords', () => {
	it.each([
		[{ paidCents: 8437, compared: 'as_expected', reasons: [] }, true, { value: '$84.37 paid' }],
		[{ paidCents: 9375, compared: 'paid_more', differenceCents: 938, reasons: [] }, true, { value: '$93.75 paid', more: '$9.38 more than expected' }],
		[{ paidCents: 8437, compared: 'cannot_tell', reasons: [] }, false, { value: '$84.37 paid' }]
	] as const)('puts %o into words', (paid, isExpectedKnown, words) => {
		expect(paidWords({ ...paid, reasons: [...paid.reasons] }, isExpectedKnown)).toEqual(words);
	});
});

describe('limitWords', () => {
	it.each([
		[{ kind: 'count', max: 8, per: 'pregnancy' }, 'Up to 8 per pregnancy'],
		[{ kind: 'count', max: 1, per: 'day' }, 'Up to 1 per day'],
		[{ kind: 'count', max: 1, per: 'months', length: 9 }, 'Up to 1 in 9 months'],
		[{ kind: 'count', max: 1, per: 'days', length: 280 }, 'Up to 1 in 280 days'],
		[{ kind: 'count', max: 12, per: 'months', length: 12, startsAt: 'first-claim' }, 'Up to 12 in 12 months from the first claim'],
		[{ kind: 'minimum-minutes', min: 30 }, 'At least 30 minutes']
	] as const)('puts %o into words', (limit, words) => {
		expect(limitWords(limit)).toBe(words);
	});
});
