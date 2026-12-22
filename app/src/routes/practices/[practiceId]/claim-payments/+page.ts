import { streamRead, type StreamedRead } from '#lib/streamedRead.svelte.js';
import {
	claimPaymentsSearch,
	isRefused,
	paidPeriodErrors,
	paidPeriodOf,
	typedPaidDays,
	type ClaimPaymentsPage
} from '#lib/claimPayments.js';
import type { PageLoad } from './$types';

export const _CLAIM_PAYMENTS_READ = 'app:claim-payments';

/**
 * Hands the read over unawaited, so a click changes screen at once (#2249).
 * The BFF refuses it to anyone but an Owner or an Admin (#3477), which the
 * screen draws as the page `practices/+error.svelte` would. Days that are not
 * a range are read as nothing: the screen refuses them in place (#3493).
 */
export const load: PageLoad = ({ params, url, fetch, depends }): { read: Promise<StreamedRead<ClaimPaymentsPage | undefined>> } => {
	depends(_CLAIM_PAYMENTS_READ);
	const typed = typedPaidDays(url.searchParams);
	if (isRefused(paidPeriodErrors(typed))) return { read: Promise.resolve({ isLoaded: true, value: undefined }) };
	const query = claimPaymentsSearch(undefined, paidPeriodOf(typed));
	return {
		read: streamRead('GET /api/practices/{practiceId}/claim-payments', { practiceId: params.practiceId }, { fetcher: fetch, query })
	};
};
