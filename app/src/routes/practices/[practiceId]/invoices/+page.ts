import { streamRead, type StreamedRead } from '#lib/streamedRead.svelte.js';
import { readGroups } from '#lib/groupedRead.js';
import {
	INVOICE_GROUPS,
	invoicesSearch,
	type InvoiceGroupPages,
	type PracticeInvoiceGroupsData
} from '#lib/invoice.js';
import type { ClaimPaymentsPage } from '#lib/claimPayments.js';
import { isOwnerOrAdmin } from '#lib/roles.js';
import type { PageLoad } from './$types';

export const _INVOICES_READ = 'app:invoices';

async function readPayerPayments(practiceId: string, fetcher: typeof globalThis.fetch): Promise<ClaimPaymentsPage | undefined> {
	const read = await streamRead('GET /api/practices/{practiceId}/claim-payments', { practiceId }, { fetcher });
	return read.isLoaded ? read.value : undefined;
}

/**
 * Loads through SvelteKit's `load`, for the reason the Billing route's
 * `load` gives (#471), and hands the read over unawaited, so a click
 * changes screen at once (#2249). This read is refused to a
 * contractor Doula (ADR-0008's money row as amended by #282), so one who
 * types this URL gets a 403, which the screen draws as the page
 * `practices/+error.svelte` would.
 *
 * The screen draws the book in groups, Overdue, Owed, Paid and Closed, so
 * it reads the first page of each. The address names no filter and no
 * order, so this read never depends on it and a chosen Invoice, which is
 * the address's `?invoice=`, does not run it again.
 */
export const load: PageLoad = async ({
	params,
	fetch,
	depends,
	parent
}): Promise<{ read: Promise<StreamedRead<PracticeInvoiceGroupsData>> }> => {
	depends(_INVOICES_READ);
	const { session } = await parent();
	const payerPayments = isOwnerOrAdmin(session)
		? readPayerPayments(params.practiceId, fetch)
		: undefined;
	const reads = INVOICE_GROUPS.map((group) =>
		streamRead(
			'GET /api/practices/{practiceId}/invoices',
			{ practiceId: params.practiceId },
			{ fetcher: fetch, query: invoicesSearch(undefined, group) }
		)
	);
	return {
		read: readGroups(INVOICE_GROUPS, reads, (groups: InvoiceGroupPages) => ({ groups, payerPayments }))
	};
};
