import { describe, expect, it } from 'vitest';
import { claimBadgeVariant, type ClaimState } from './claim.js';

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
