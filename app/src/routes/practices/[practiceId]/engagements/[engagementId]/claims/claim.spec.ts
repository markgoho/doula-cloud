import { describe, expect, it } from 'vitest';
import { claimBadgeVariant, type ClaimState, paidWords } from './claim.js';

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
