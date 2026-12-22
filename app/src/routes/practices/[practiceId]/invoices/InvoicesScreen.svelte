<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { CsvDownload } from '#lib/csvDownload.svelte.js';
	import { isDoulaNamed, isNarrowed as isNarrowedTo, narrowedAddress, type DoulaNarrowing } from '#lib/doulaNarrowing.js';
	import { doulaWords } from '#lib/doulaNames.js';
	import { showAllLabel } from '#lib/emptyFilter.js';
	import { NO_DOULA_YET_LABEL } from '#lib/engagementRequest.js';
	import { downloadedWords as downloadedWordsOf, requestInvoicesExport } from '#lib/invoiceExport.js';
	import { isSearchShown } from '#lib/listSearch.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { refreshSessionIfClientsCanPayChanged } from '#lib/clientsCanPaySession.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { readerTimeZone } from '#lib/zonedTime.js';
	import { hasDoulaChoice, isOwner, isOwnerOrAdmin, type LabeledValue } from '#lib/roles.js';
	import { loadUntilFound } from '#lib/loadUntilFound.js';
	import {
		cardPaymentsWait,
		formatAmount,
		INVOICE_GROUPS,
		invoiceGroupLabels,
		invoiceRowLine,
		loadInvoiceGroups,
		loadPracticeInvoices,
		type InvoiceGroup,
		type InvoiceGroupPages,
		type PracticeInvoice,
		type PracticeInvoiceGroupsData
	} from '#lib/invoice.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import DoulaFilter from '#lib/components/molecules/DoulaFilter.svelte';
	import DownloadCsvButton from '#lib/components/molecules/DownloadCsvButton.svelte';
	import DownloadCsvNotices from '#lib/components/molecules/DownloadCsvNotices.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import type { PracticeSession } from '../+layout.js';
	import InvoicePanel from './InvoicePanel.svelte';
	import PayerPaymentsTotals from './PayerPaymentsTotals.svelte';

	let {
		data,
		isReading = false,
		hasReadFailed = false,
		onRetry = async () => {},
		doulas = [],
		isRosterLanded = true
	}: {
		data?: PracticeInvoiceGroupsData;
		isReading?: boolean;
		hasReadFailed?: boolean;
		onRetry?: () => Promise<void>;
		doulas?: LabeledValue[];
		isRosterLanded?: boolean;
	} = $props();

	const LOAD_FAILED = 'Your Invoices did not load.';
	const SEARCH_FAILED = 'Your search did not run.';
	const LOAD_MORE_FAILED = 'More Invoices did not load. Try again.';

	const session = $derived((page.data as { session?: PracticeSession }).session);
	const timeZone = $derived(session?.timezone ?? readerTimeZone());
	const canRecord = $derived(session !== undefined && isOwnerOrAdmin(session));
	const isWaitingOnStripe = $derived(session?.clientsCanPay === false && session.billingMode !== 'by_hand');
	const cardPaymentsWaitWords = $derived(
		session ? cardPaymentsWait({ isOwner: isOwner(session), isOwnerOrAdmin: canRecord }) : undefined
	);
	const paymentsSettingsHref = $derived(
		resolve('/practices/[practiceId]/settings/payments', { practiceId: page.params.practiceId! })
	);
	const invoicesHref = $derived(resolve('/practices/[practiceId]/invoices', { practiceId: page.params.practiceId! }));
	const claimPaymentsHref = $derived(
		resolve('/practices/[practiceId]/claim-payments', { practiceId: page.params.practiceId! })
	);

	const isMine = $derived(data?.isMine ?? false);
	const doula = $derived(data?.doula ?? '');
	const narrowing = $derived<DoulaNarrowing>({ isMine, doula });
	const isNarrowed = $derived(isNarrowedTo(narrowing));

	/*
	 * The search can be a Client's name, so it is in no address (#1829): a
	 * searched read is a POST with the search in its body. What is typed
	 * waits a moment before it is read, so a name is not read letter by
	 * letter.
	 */
	let typed = $state('');
	let searched = $state('');
	$effect(() => {
		const wanted = typed.trim();
		const timer = setTimeout(() => (searched = wanted), 250);
		return () => clearTimeout(timer);
	});

	let shownSearch = $state('');
	let hasSearchFailed = $state(false);
	let isSearching = $state(false);
	let firstPages = $state.raw<InvoiceGroupPages>();

	const lists = Object.fromEntries(
		INVOICE_GROUPS.map((group) => [
			group,
			new PaginatedList<PracticeInvoice>({
				first: { items: [], hasMore: false },
				loadPage: async (cursor) => {
					try {
						return await loadPracticeInvoices(apiFetchWithSession, page.params.practiceId!, cursor, group, shownSearch, narrowing);
					} catch {
						throw new Error(LOAD_MORE_FAILED);
					}
				},
				failureMessage: LOAD_MORE_FAILED
			})
		])
	) as Record<InvoiceGroup, PaginatedList<PracticeInvoice>>;

	function adopt(pages: InvoiceGroupPages, search: string) {
		shownSearch = search;
		firstPages = pages;
		for (const group of INVOICE_GROUPS) lists[group].reset(pages[group]);
		refreshSessionIfClientsCanPayChanged(session ?? {}, pages.overdue.clientsCanPay);
	}

	let adopted: PracticeInvoiceGroupsData | undefined;
	$effect(() => {
		const landed = data;
		if (!landed || searched !== '') return;
		untrack(() => {
			if (landed === adopted && shownSearch === '') return;
			adopted = landed;
			hasSearchFailed = false;
			adopt(landed.groups, '');
		});
	});

	let latestSearch = 0;
	async function readSearch(search: string) {
		const thisSearch = ++latestSearch;
		isSearching = true;
		try {
			const pages = await loadInvoiceGroups(apiFetchWithSession, page.params.practiceId!, search, narrowing);
			if (thisSearch !== latestSearch) return;
			hasSearchFailed = false;
			adopt(pages, search);
		} catch {
			if (thisSearch === latestSearch) hasSearchFailed = true;
		} finally {
			if (thisSearch === latestSearch) isSearching = false;
		}
	}
	$effect(() => {
		const wanted = searched;
		if (wanted === '') {
			latestSearch += 1;
			isSearching = false;
			return;
		}
		void isMine;
		void doula;
		untrack(() => void readSearch(wanted));
	});

	const readFailure = $derived(hasSearchFailed ? SEARCH_FAILED : (hasReadFailed ? LOAD_FAILED : ''));
	const isBusy = $derived(isSearching || (searched === '' && shownSearch !== '' && !isReading));

	const entries = $derived(
		INVOICE_GROUPS.flatMap((group) => lists[group].items.map((invoice) => ({ invoice, group })))
	);
	const hasMore = $derived(INVOICE_GROUPS.some((group) => lists[group].hasMore));
	const isBookEmpty = $derived(firstPages !== undefined && shownSearch === '' && !isNarrowed && entries.length === 0);
	const chosenId = $derived(page.url.searchParams.get('invoice') ?? undefined);
	const chosen = $derived(entries.find((entry) => entry.invoice.id === chosenId));
	const shownEntry = $derived(chosen ?? entries[0]);

	const isAvatarNeutral = $derived(session !== undefined && hasDoulaChoice(session));
	const avatarId = (invoice: PracticeInvoice) => (isAvatarNeutral ? undefined : invoice.engagementId);
	const owedCents = $derived(firstPages?.overdue.outstandingCents ?? 0);
	const overdueCents = $derived(firstPages?.overdue.overdueCents ?? 0);

	let isSeeking = false;
	$effect(() => {
		if (!chosenId || chosen || isSeeking || !hasMore) return;
		isSeeking = true;
		void loadUntilFound(
			INVOICE_GROUPS.map((group) => lists[group]),
			() => entries.some((entry) => entry.invoice.id === chosenId)
		).finally(() => (isSeeking = false));
	});

	const invoiceHref = (invoice: PracticeInvoice) => narrowedAddress(invoicesHref, narrowing, { invoice: invoice.id });

	const isDoulaShown = $derived(
		session !== undefined && isDoulaNamed(session, isRosterLanded ? doulas : undefined, entries.map(({ invoice }) => invoice))
	);
	const doulasOf = (invoice: PracticeInvoice) =>
		isDoulaShown ? doulaWords(invoice.doulaNames ?? [], invoice.doulaIds, session?.staffId).full || NO_DOULA_YET_LABEL : undefined;

	$effect(() => {
		rememberRecordNames(entries.map(({ invoice }) => ({ engagementId: invoice.engagementId, name: invoice.clientName })));
	});

	let recorded = $state('');
	async function didRecord(message: string) {
		recorded = message;
		await onRetry();
		if (searched !== '') await readSearch(searched);
	}

	const csv = new CsvDownload<string>();
	const exportKey = $derived(narrowedAddress(shownSearch, narrowing));
	const downloadedWords = $derived(csv.wordsWhile((key) => key === exportKey));
	const isExportDrawn = $derived(csv.isScripted && canRecord && firstPages !== undefined && !isBookEmpty && readFailure === '' && entries.length > 0);
	async function downloadCsv() {
		const scope = { view: 'all', search: shownSearch, order: '', ...narrowing } as const;
		await csv.run(
			exportKey,
			() => requestInvoicesExport(apiFetchWithSession, page.params.practiceId!, scope),
			downloadedWordsOf
		);
	}

	const exportDescription = $derived.by(() => {
		if (shownSearch !== '') return 'A spreadsheet of every Invoice this search finds.';
		return isNarrowed ? 'A spreadsheet of every Invoice this list shows.' : 'A spreadsheet of every Invoice.';
	});

	const tryAgain = () => (searched === '' ? onRetry() : readSearch(searched));
	const pageRead = $derived(
		data === undefined && !hasReadFailed ? ({ status: 'loading', label: 'Loading Invoices' } as const) : ({ status: 'loaded' } as const)
	);
</script>

{#snippet actions()}
	{#if canRecord}
		<Link href={claimPaymentsHref} label="Payer payments" />
	{/if}
	{#if isExportDrawn}
		<DownloadCsvButton
			isExporting={csv.isExporting}
			description={exportDescription}
			onDownload={downloadCsv}
		/>
	{/if}
{/snippet}

{#snippet row(invoice: PracticeInvoice, group: InvoiceGroup)}
	<li>
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a list entry is a whole-row link with its own two-line shape, which Link does not draw -->
		<a
			href={invoiceHref(invoice)}
			class="row"
			aria-current={invoice.id === shownEntry?.invoice.id ? 'true' : undefined}
			data-sveltekit-noscroll
			data-sveltekit-keepfocus
		>
			<Avatar size="md" personId={avatarId(invoice)} />
			<span class="text">
				<span class="who">
					<span class="name">{invoice.clientName}</span>
					<span class="line">{invoiceRowLine(invoice, group, timeZone, doulasOf(invoice))}</span>
				</span>
				<span class="amount" class:late={group === 'overdue'}>{formatAmount(invoice.amountCents)}</span>
			</span>
		</a>
	</li>
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		{#if isWaitingOnStripe && cardPaymentsWaitWords}
			<stack-l space="var(--space-related)">
				<Notice variant="info" message={cardPaymentsWaitWords.message} />
				{#if cardPaymentsWaitWords.linkLabel}
					<Link href={paymentsSettingsHref} label={cardPaymentsWaitWords.linkLabel} />
				{/if}
			</stack-l>
		{/if}

		<DownloadCsvNotices refusal={csv.refusal} downloaded={downloadedWords} />

		{#if session}
			<DoulaFilter
				{session}
				{doulas}
				{isRosterLanded}
				{narrowing}
				label="Which Invoices"
				onChoose={(chosenDoula) => void goto(narrowedAddress(invoicesHref, chosenDoula))}
			/>
		{/if}

		{#if isSearchShown({ count: entries.length, hasNextPage: hasMore, isSearching: shownSearch !== '' || typed !== '' })}
			<!-- stacked-form:ignore: a search beside a list is one field that filters as it is typed, with no submit -->
			<form role="search" onsubmit={(event) => event.preventDefault()}>
				<LabeledField label="Name, amount or number">
					{#snippet children({ id, describedBy, invalid })}
						<TextInput
							{id}
							{describedBy}
							{invalid}
							type="search"
							maxlength={100}
							autocomplete="off"
							value={typed}
							onInput={(value) => (typed = value)}
						/>
					{/snippet}
				</LabeledField>
			</form>
		{/if}

		{#if readFailure}
			<ReadFailure message={readFailure} onRetry={tryAgain} />
		{:else if isBookEmpty}
			<EmptyState message="No Invoices yet. One appears here as soon as a Contract is billed." />
		{:else if firstPages && entries.length === 0 && !isBusy}
			<EmptyState
				message="No Invoices match."
				action={shownSearch === '' ? { label: showAllLabel('Invoices'), href: invoicesHref } : { label: 'Clear search', onClick: () => (typed = '') }}
			/>
		{:else}
			<stack-l space="var(--space-group)" aria-busy={isBusy ? 'true' : undefined}>
				{#each INVOICE_GROUPS as group (group)}
					{#if lists[group].items.length > 0}
						<section aria-labelledby="invoice-group-{group}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							<Heading level={2} variant="section" id="invoice-group-{group}" text={invoiceGroupLabels[group]} />
							<ul>
								{#each lists[group].items as invoice (invoice.id)}
									{@render row(invoice, group)}
								{/each}
							</ul>
							{#if lists[group].loadMoreError}
								<Notice variant="error" message={lists[group].loadMoreError} />
							{/if}
							{#if lists[group].hasMore}
								<Button
									label="Load more"
									variant="secondary"
									describedBy="invoice-group-{group}"
									loading={lists[group].isLoadingMore}
									onClick={() => lists[group].loadMore()}
								/>
							{/if}
						</section>
					{/if}
				{/each}
			</stack-l>
		{/if}

		{#if data?.payerPayments}
			<PayerPaymentsTotals read={data.payerPayments} />
		{/if}

		<cluster-l space="var(--space-related)" align="center">
			{@render actions()}
		</cluster-l>
	</stack-l>
{/snippet}

{#snippet detail()}
	{#if shownEntry}
		{#key shownEntry.invoice.id}
			<InvoicePanel
				invoice={shownEntry.invoice}
				group={shownEntry.group}
				{timeZone}
				{canRecord}
				avatarId={avatarId(shownEntry.invoice)}
				{recorded}
				onRecorded={didRecord}
			/>
		{/key}
	{/if}
{/snippet}

{#snippet intro()}
	{#if owedCents > 0}
		<dl class="totals">
			<div>
				<dt>Owed</dt>
				<dd>{formatAmount(owedCents)}</dd>
			</div>
			{#if overdueCents > 0}
				<div class="late">
					<dt>Overdue</dt>
					<dd>{formatAmount(overdueCents)}</dd>
				</div>
			{/if}
		</dl>
	{/if}
{/snippet}

<TwoLayer
	title="Invoices"
	{intro}
	{list}
	{detail}
	nothingChosen={detail}
	hasSelection={chosen !== undefined}
	listHref={narrowedAddress(invoicesHref, narrowing)}
	listLabel={isNarrowed ? 'Invoices' : 'All Invoices'}
	read={pageRead}
/>

<style>
	@layer components {
		.totals {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-5);
			margin: 0;
		}

		.totals div {
			display: flex;
			gap: var(--space-2);
		}

		.totals dt {
			color: var(--color-on-surface-muted);
		}

		.totals dd {
			margin: 0;
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		section {
			display: grid;
			gap: var(--space-related);
		}

		.row {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
			column-gap: var(--space-3);
			padding: var(--space-3);
			border-radius: var(--radius-field);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.row[aria-current='true'] {
			background-color: var(--color-surface-bright);
		}

		.text {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			column-gap: var(--space-3);
		}

		.who {
			flex: 1 1 9rem;
			display: grid;
			min-inline-size: 0;
		}

		.name {
			overflow-wrap: anywhere;
			font-weight: var(--font-weight-semibold);
		}

		.line {
			overflow-wrap: anywhere;
			color: var(--color-on-surface-muted);
		}

		.amount {
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
			white-space: nowrap;
		}

		.late,
		.totals .late dd {
			color: var(--color-error);
		}
	}
</style>
