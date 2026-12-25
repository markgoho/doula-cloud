import { apiFetch } from '#lib/api.js';
import { doulaNarrowingOf, isNarrowed } from '#lib/doulaNarrowing.js';
import { streamRead, type StreamedRead } from '#lib/streamedRead.svelte.js';
import { readGroups } from '#lib/groupedRead.js';
import {
	INVOICE_GROUPS,
	invoicesSearch,
	type InvoiceGroupPages,
	type PracticeInvoiceGroupsData
} from '#lib/invoice.js';
import { claimPaymentsSearch, paidPeriodOf, typedPaidDays, type ClaimPaymentsPage } from '#lib/claimPayments.js';
import type { SentDays } from '#lib/sentPeriod.js';
import { hasMedicaidBilling } from '#lib/medicaidBilling.js';
import { isOwnerOrAdmin, type LabeledValue } from '#lib/roles.js';
import { loadDoulaRoster } from '#lib/staff.js';
import type { PageLoad } from './$types';

export const _INVOICES_READ = 'app:invoices';

export interface InvoicesPageData {
	read: Promise<StreamedRead<PracticeInvoiceGroupsData>>;
	/**
	 * The Doulas the filter offers, read for an Owner or an Admin alone.
	 */
	doulas?: Promise<LabeledValue[]>;
}

async function readPayerPayments(practiceId: string, fetcher: typeof globalThis.fetch, days?: SentDays): Promise<ClaimPaymentsPage | undefined> {
	const read = await streamRead('GET /api/practices/{practiceId}/claim-payments', { practiceId }, { fetcher, query: claimPaymentsSearch(undefined, days) });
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
 * it reads the first page of each. The address names whose work it is
 * (`?mine=true`, `?doula=`, #3763) and the days it was paid between
 * (`?from=`, `?to=`, #2895), so a chosen Invoice, which is its `?invoice=`,
 * does not run this again. Two days that are not a period read as none.
 */
export const load: PageLoad = async ({
	params,
	url,
	fetch,
	depends,
	parent
}): Promise<InvoicesPageData> => {
	depends(_INVOICES_READ);
	const { session } = await parent();
	const isAdmin = isOwnerOrAdmin(session);
	const days = isAdmin ? paidPeriodOf(typedPaidDays(url.searchParams)) : undefined;
	const narrowing = { ...doulaNarrowingOf(url.searchParams, session), days };
	const payerPayments = isAdmin && hasMedicaidBilling(session) && !isNarrowed(narrowing)
		? readPayerPayments(params.practiceId, fetch, days)
		: undefined;
	const reads = INVOICE_GROUPS.map((group) =>
		streamRead(
			'GET /api/practices/{practiceId}/invoices',
			{ practiceId: params.practiceId },
			{ fetcher: fetch, query: invoicesSearch(group, narrowing) }
		)
	);
	return {
		read: readGroups(INVOICE_GROUPS, reads, (groups: InvoiceGroupPages) => ({ groups, payerPayments, ...narrowing })),
		doulas: isAdmin ? loadDoulaRoster((path, init) => apiFetch(path, init, fetch), params.practiceId) : undefined
	};
};
