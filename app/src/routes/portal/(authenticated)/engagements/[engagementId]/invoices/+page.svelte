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
	 * Each Invoice is a card that links to its own page, where the paying
	 * happens: a Payment Element belongs to exactly one Invoice (#983). Its
	 * state is the card's tint and its words: orange where she has something
	 * to pay, green once paid, mulberry while a payment is on its way.
	 */
	import { orReload } from '#lib/readWords.js';
	import { onMount, untrack } from 'svelte';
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
		type ClientInvoice,
		type ClientInvoicesPage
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
	import { formatCalendarDayThisYear } from '#lib/dates.js';
	import { formatMoney } from '#lib/money.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	/*
	 * Her Receipts for insurance (#3394) are read beside the Invoices, and a
	 * failed read says so in its own section and leaves the money above it.
	 */
	type FirstRead = {
		first: ClientInvoicesPage;
		receipts: { items: ClientSuperbill[]; outOfDate: boolean } | { error: string };
	};

	// The first page's read; the pages after it are `invoices`' own.
	const firstPage = new PageRead<FirstRead>({ hold: 'portal-invoices', holdSearch: [] });
	// The whole-Engagement figure from the server, repeated on every page.
	let totalToPayCents = $state(0);

	const invoices = new PaginatedList<ClientInvoice>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			const next = await loadClientInvoicesPage(apiFetchWithSession, page.params.engagementId!, cursor);
			totalToPayCents = next.totalToPayCents;
			return next;
		},
		failureMessage: "We couldn't load more invoices."
	});

	async function readReceipts(engagementId: string): Promise<FirstRead['receipts']> {
		try {
			return await loadClientSuperbills(apiFetchWithSession, engagementId);
		} catch (error) {
			return { error: error instanceof Error ? error.message : "We couldn't load your receipts." };
		}
	}

	onMount(() =>
		firstPage.load(async () => {
			const engagementId = page.params.engagementId!;
			const [first, receiptsRead] = await Promise.all([
				loadClientInvoicesPage(apiFetchWithSession, engagementId, ''),
				readReceipts(engagementId)
			]);
			return { first, receipts: receiptsRead };
		}, "We couldn't load the invoices.")
	);

	let receipts = $state<ClientSuperbill[]>([]);
	let receiptsError = $state('');
	let areReceiptsOutOfDate = $state(false);
	const receiptPdf = new BlobDownload();

	$effect.pre(() => {
		const read = firstPage.value;
		if (read === undefined) return;
		untrack(() => {
			totalToPayCents = read.first.totalToPayCents;
			invoices.reset(read.first);
			receiptsError = 'error' in read.receipts ? read.receipts.error : '';
			receipts = 'items' in read.receipts ? read.receipts.items : [];
			areReceiptsOutOfDate = 'outOfDate' in read.receipts && read.receipts.outOfDate;
		});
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

	function invoiceHref(row: ClientInvoice) {
		return resolve('/portal/(authenticated)/engagements/[engagementId]/invoices/[invoiceId]', {
			engagementId: page.params.engagementId!,
			invoiceId: row.id
		});
	}

	function hueOf(row: ClientInvoice): 'warning' | 'success' | 'accent' | 'neutral' {
		if (row.status === 'paid') return 'success';
		if (row.status !== 'open') return 'neutral';
		return row.paymentProcessing ? 'accent' : 'warning';
	}

	function iconOf(row: ClientInvoice): 'check-circle' | 'receipt' | 'minus-circle' {
		if (row.status === 'paid') return 'check-circle';
		return row.status === 'open' ? 'receipt' : 'minus-circle';
	}

	/*
	 * The day under the status: when an unpaid Invoice is due (#2836), or
	 * when a paid one was paid. The server leaves either out where it has
	 * none, so nothing here decides whether to show it.
	 */
	function dayOf(row: ClientInvoice): string | undefined {
		const zone = page.data.practiceTimezone as string;
		if (row.dueOn && row.status === 'open') return dueLine(formatCalendarDayThisYear(row.dueOn, zone));
		if (row.paidOn) return formatCalendarDayThisYear(row.paidOn, zone);
		return undefined;
	}

	/*
	 * An unpaid Invoice sits under "What you still owe", so its pill does not
	 * say "Not yet paid" as well: it carries the day, the one thing that
	 * differs from row to row. Without a day it keeps the status.
	 */
	function pillOf(row: ClientInvoice): { status: string; day: string | undefined } {
		const day = dayOf(row);
		const isUnpaid = row.status === 'open' && !row.paymentProcessing;
		return isUnpaid && day ? { status: day, day: undefined } : { status: invoiceStatusText(row), day };
	}
</script>

{#snippet cards(rows: ClientInvoice[], emptyMessage: string)}
	{#if rows.length === 0}
		{#if emptyMessage}<EmptyState message={emptyMessage} />{/if}
	{:else}
		<StatusCardList>
			{#each rows as row (row.id)}
				<StatusCard
					hue={hueOf(row)}
					icon={iconOf(row)}
					status={pillOf(row).status}
					day={pillOf(row).day}
					title={row.reference}
					href={invoiceHref(row)}
					figure={formatMoney(row.amountCents, row.currency)}
				/>
			{/each}
		</StatusCardList>
	{/if}
{/snippet}

{#snippet section(heading: string, rows: ClientInvoice[], emptyMessage: string, total = false)}
	<section>
		<Heading level={2} text={heading} />
		{#if total}
			<SummaryList rows={[totalToPayFact(totalToPayCents, currency)]} />
		{/if}
		{@render cards(rows, emptyMessage)}
	</section>
{/snippet}

{#snippet content()}
	<div class="invoices">
		<div class="columns">
			{@render section(OWED_HEADING, owed, owedEmptyMessage, owed.length > 1)}
			{@render section(PAID_HEADING, paid, NO_PAYMENTS_MESSAGE)}
		</div>
		{#if invoices.hasMore}
			<Button label="Show more invoices" variant="secondary" onClick={() => invoices.loadMore()} loading={invoices.isLoadingMore} />
		{/if}
		{#if invoices.loadMoreError}
			<Notice variant="error" message={invoices.loadMoreError} />
		{/if}
		{#if receiptsError || receipts.length > 0}
			<section>
				<Heading level={2} text={RECEIPT_HEADING} />
				{#if !areReceiptsOutOfDate}<Text text={RECEIPT_LINE} />{/if}
				{#if receiptsError}
					<Notice variant="error" message={orReload(receiptsError)} />
				{:else if areReceiptsOutOfDate}
					<Notice variant="info" message={RECEIPT_OUT_OF_DATE_LINE} />
				{:else}
					<ul class="receipts">
						{#each receipts as receipt (receipt.superbillId)}
							<li>
								<span>{formatMoney(receipt.totalCents, 'usd')} of care, {receipt.reference}</span>
								<div>
									<Button
										label="Download receipt"
										ariaLabel={`Download receipt ${receipt.reference} (PDF)`}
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
			</section>
		{/if}
		{#if released.length > 0}
			{@render section(NO_LONGER_OWED_HEADING, released, '')}
		{/if}
	</div>
{/snippet}

<DocumentPage
	isWide
	title={INVOICES_HEADING}
	serviceName={page.data.practiceName}
	read={firstPage.frame('Loading your invoices')}
	{content}
/>

<style>
	@layer components {
		.invoices {
			display: flex;
			flex-direction: column;
			gap: var(--space-8);
		}

		/* Two columns of one width where the page holds both, as on Your care (ADR-0024). */
		.columns {
			display: grid;
			/* tokens:ignore -- a column's least width, before the second goes under the first. */
			grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
			align-items: start;
			gap: var(--space-8) var(--space-6);
		}

		section {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
		}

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
