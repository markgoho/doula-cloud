<script lang="ts">
	/*
	 * The Client's money, one screen (#983, built on #1564): her Invoices,
	 * as "What you still owe" over the ones she has not paid and "What you
	 * have paid" over the ones she has. One list from the server serves
	 * both (#1011) -- the sections are filters over it, so there is no
	 * second array to fall out of step.
	 *
	 * Every section renders, empty or not (#982): a missing section and a
	 * section that failed to load look alike to her, and this is the screen
	 * she visits to be reassured. A third section, "What you no longer owe", holds
	 * the void and written-off Invoices and appears only when there is one:
	 * #981 gave those Invoices a label but no heading, and a heading over
	 * nothing would say something about a Client who has none.
	 *
	 * Each row links to the Invoice's own page, where the paying happens: a
	 * Payment Element belongs to exactly one Invoice (#983).
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import {
		havePaid,
		invoiceStatusText,
		loadClientInvoicesPage,
		noLongerOwed,
		stillOwed,
		totalReturnedCents,
		totalToPayFact,
		type ClientInvoice
	} from '#lib/clientInvoice.js';
	import {
		ALL_INVOICES_PAID_MESSAGE,
		INVOICES_HEADING,
		NO_INVOICES_MESSAGE,
		NO_LONGER_OWED_HEADING,
		NO_PAYMENTS_MESSAGE,
		dueLine,
		OWED_HEADING,
		PAID_HEADING,
		RECEIPT_DOWNLOAD_FAILED,
		RECEIPT_HEADING,
		RECEIPT_LINE,
		RECEIPT_OUT_OF_DATE_LINE,
		returnedToYouSentence
	} from '#lib/clientRegister.js';
	import { BlobDownload } from '#lib/blobDownload.js';
	import {
		clientSuperbillFilename,
		downloadClientSuperbillPdf,
		loadClientSuperbills,
		type ClientSuperbill
	} from '#lib/clientSuperbill.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import { formatMoney } from '#lib/money.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import DataTable from '#lib/components/organisms/DataTable.svelte';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	// The first page's read; the pages after it are `invoices`' own.
	const firstPage = new PageRead();
	// The whole-Engagement figure from the server, repeated on every page.
	let totalToPayCents = $state(0);

	const invoices = new PaginatedList<ClientInvoice>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			const next = await loadClientInvoicesPage(apiFetchWithSession, page.params.engagementId!, cursor);
			totalToPayCents = next.totalToPayCents;
			return next;
		},
		failureMessage: 'Failed to load more invoices'
	});

	onMount(() =>
		firstPage.load(async () => {
			const first = await loadClientInvoicesPage(apiFetchWithSession, page.params.engagementId!, '');
			totalToPayCents = first.totalToPayCents;
			invoices.reset(first);
		}, 'Failed to load invoices')
	);

	/*
	 * Her Receipts for insurance (#3394): read apart from the Invoices, so a
	 * failed read says so in its own section and leaves the money above it.
	 */
	let receipts = $state<ClientSuperbill[]>([]);
	let receiptsError = $state('');
	let areReceiptsOutOfDate = $state(false);
	const receiptPdf = new BlobDownload();

	onMount(async () => {
		try {
			const read = await loadClientSuperbills(apiFetchWithSession, page.params.engagementId!);
			receipts = read.items;
			areReceiptsOutOfDate = read.outOfDate;
		} catch (error) {
			receiptsError = error instanceof Error ? error.message : 'Failed to load your receipts';
		}
	});

	const downloadReceipt = (receipt: ClientSuperbill) =>
		receiptPdf.start(
			() => downloadClientSuperbillPdf(apiFetchWithSession, page.params.engagementId!, receipt.superbillId),
			clientSuperbillFilename(receipt),
			RECEIPT_DOWNLOAD_FAILED
		);

	const currency = $derived(invoices.items[0]?.currency ?? 'usd');
	const owed = $derived(stillOwed(invoices.items));
	const paid = $derived(havePaid(invoices.items));
	const released = $derived(noLongerOwed(invoices.items));

	/*
	 * The owed section's empty sentence is the one #982 wrote for the state
	 * she is in. With Invoices that are all void it says nothing beyond the
	 * total above it: none of the three ruled sentences is true there.
	 */
	const owedEmptyMessage = $derived.by(() => {
		if (invoices.items.length === 0) return NO_INVOICES_MESSAGE;
		if (paid.length === 0) return '';
		const returned = totalReturnedCents(invoices.items);
		return returned > 0
			? `${ALL_INVOICES_PAID_MESSAGE} ${returnedToYouSentence(formatMoney(returned, currency))}`
			: ALL_INVOICES_PAID_MESSAGE;
	});

	const columns = [
		{ label: 'Invoice number', accessor: (row: ClientInvoice) => row.reference, variant: 'body' as const },
		{
			label: 'Amount',
			accessor: (row: ClientInvoice) => formatMoney(row.amountCents, row.currency),
			numeric: true
		},
		{ label: 'Status', accessor: (row: ClientInvoice) => invoiceStatusText(row), content: statusCell }
	];

	function invoiceHref(row: ClientInvoice) {
		return resolve('/portal/(authenticated)/engagements/[engagementId]/invoices/[invoiceId]', {
			engagementId: page.params.engagementId!,
			invoiceId: row.id
		});
	}
</script>

<!-- The status, and under an unpaid Invoice its due day when the server sent
     one (#2836). The row keeps its three columns, so the sections still
     line up. -->
{#snippet statusCell(row: ClientInvoice)}
	{invoiceStatusText(row)}
	{#if row.dueOn}<br />{dueLine(formatCalendarDay(row.dueOn))}{/if}
{/snippet}

<!-- `even` (#2038): the three sections are one set of columns read one
     under the next, so each column starts at the same place in each. -->
{#snippet table(rows: ClientInvoice[], emptyMessage: string)}
	<DataTable
		columnWidths="even"
		{columns}
		{rows}
		rowHref={invoiceHref}
		hasMore={invoices.hasMore}
		onLoadMore={() => invoices.loadMore()}
		isLoadingMore={invoices.isLoadingMore}
		loadMoreError={invoices.loadMoreError}
		{emptyMessage}
	/>
{/snippet}

<!-- The hub's own "Total to pay" row (#2038): one treatment in both places. -->
{#snippet owedSection()}
	<SummaryList rows={[totalToPayFact(totalToPayCents, currency)]} />
	{@render table(owed, owedEmptyMessage)}
{/snippet}

{#snippet paidSection()}
	{@render table(paid, NO_PAYMENTS_MESSAGE)}
{/snippet}

{#snippet receiptSection()}
	<stack-l space="var(--space-3)">
		{#if !areReceiptsOutOfDate}<Text text={RECEIPT_LINE} />{/if}
		{#if receiptsError}
			<Notice variant="error" message={receiptsError} />
		{:else if areReceiptsOutOfDate}
			<Notice variant="info" message={RECEIPT_OUT_OF_DATE_LINE} />
		{:else}
			<ul class="receipts">
				{#each receipts as receipt (receipt.superbillId)}
					<li>
						<span>{formatMoney(receipt.totalCents, 'usd')} of care</span>
						<div>
							<Button
								label={`Download receipt ${receipt.reference} (PDF)`}
								icon="file-text"
								variant="secondary"
								onClick={() => downloadReceipt(receipt)}
								loading={receiptPdf.isBusy}
							/>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		{#if receiptPdf.error}
			<Notice variant="error" message={receiptPdf.error} />
		{/if}
	</stack-l>
{/snippet}

{#snippet releasedSection()}
	{@render table(released, '')}
{/snippet}

<RecordDetail
	title={INVOICES_HEADING}
	serviceName={page.data.practiceName}
	backHref={resolve('/portal/(authenticated)/engagements/[engagementId]', {
		engagementId: page.params.engagementId!
	})}
	sections={firstPage.isLoaded
		? [
				{ heading: OWED_HEADING, content: owedSection },
				{ heading: PAID_HEADING, content: paidSection },
				...(receiptsError || receipts.length > 0
					? [{ heading: RECEIPT_HEADING, content: receiptSection }]
					: []),
				...(released.length > 0 ? [{ heading: NO_LONGER_OWED_HEADING, content: releasedSection }] : [])
			]
		: []}
	read={firstPage.frame('Loading your invoices')}
/>

<style>
	@layer components {
		.receipts {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.receipts li {
			display: grid;
			gap: var(--space-1);
			overflow-wrap: anywhere;
		}
	}
</style>
