import { streamRead, type StreamedRead } from '#lib/streamedRead.svelte.js';
import { claimPaymentsPath, paidPeriodOf, type ClaimPaymentsPage } from '#lib/claimPayments.js';
import type { PageLoad } from './$types';

export const _CLAIM_PAYMENTS_READ = 'app:claim-payments';

/**
 * Hands the read over unawaited, so a click changes screen at once (#2249).
 * The BFF refuses it to anyone but an Owner or an Admin (#3477), which the
 * screen draws as the page `practices/+error.svelte` would.
 */
export const load: PageLoad = ({ params, url, fetch, depends }): { read: Promise<StreamedRead<ClaimPaymentsPage>> } => {
	depends(_CLAIM_PAYMENTS_READ);
	const path = claimPaymentsPath(params.practiceId, undefined, paidPeriodOf(url.searchParams));
	return { read: streamRead('GET /api/practices/{practiceId}/claim-payments', path, fetch) };
};
