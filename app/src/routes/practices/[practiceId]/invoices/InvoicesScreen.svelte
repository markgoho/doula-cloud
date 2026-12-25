<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { CsvDownload } from '#lib/csvDownload.svelte.js';
	import { isDoulaNamed, isNarrowed as isNarrowedTo } from '#lib/doulaNarrowing.js';
	import { namedDoulas } from '#lib/doulaNames.js';
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import { showAllLabel } from '#lib/emptyFilter.js';
	import { NO_DOULA_YET_LABEL } from '#lib/engagementRequest.js';
	import { contractRowLine, type ContractListItem } from '#lib/contract.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { loadSignedContracts, type Offers } from '#lib/emptyOffers.js';
	import { downloadedWords as downloadedWordsOf, requestInvoicesExport } from '#lib/invoiceExport.js';
	import { isSearchShown, searchResultWords } from '#lib/listSearch.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { refreshSessionIfClientsCanPayChanged } from '#lib/clientsCanPaySession.js';
	import { SearchableGroupedList } from '#lib/searchableGroupedList.svelte.js';
	import { sentPeriodWords } from '#lib/sentPeriod.js';
	import { readerTimeZone } from '#lib/zonedTime.js';
	import { hasDoulaChoice, isOwner, isOwnerOrAdmin, type LabeledValue } from '#lib/roles.js';
	import { loadUntilFound } from '#lib/loadUntilFound.js';
	import {
		cardPaymentsWait,
		formatAmount,
		INVOICE_GROUPS,
		invoiceGroupLabels,
		invoiceRowLine,
		invoicesAddress,
		loadInvoiceGroups,
		loadPracticeInvoices,
		type InvoiceGroup,
		type InvoiceGroupPages,
		type InvoicesNarrowing,
		type PracticeInvoice,
		type PracticeInvoiceGroupsData
	} from '#lib/invoice.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { wayTo } from '#lib/components/atoms/Notice.types.js';
	import SearchField from '#lib/components/molecules/SearchField.svelte';
	import DoulaFilter from '#lib/components/molecules/DoulaFilter.svelte';
	import DownloadCsvButton from '#lib/components/molecules/DownloadCsvButton.svelte';
	import DownloadCsvNotices from '#lib/components/molecules/DownloadCsvNotices.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import type { PracticeSession } from '../+layout.js';
	import InvoicePanel from './InvoicePanel.svelte';
	import PaidDaysFilter from './PaidDaysFilter.svelte';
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

	const LOAD_FAILED = "Your Invoices didn't load.";
	const LOAD_MORE_FAILED = "More Invoices didn't load. Try again.";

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

	const isMine = $derived(data?.isMine ?? false);
	const doula = $derived(data?.doula ?? '');
	const days = $derived(data?.days);
	const narrowing = $derived<InvoicesNarrowing>({ isMine, doula, days });
	const isNarrowed = $derived(isNarrowedTo(narrowing) || days !== undefined);

	const book = new SearchableGroupedList<InvoiceGroup, PracticeInvoice, InvoiceGroupPages>({
		groups: INVOICE_GROUPS,
		data: () => data,
		isReading: () => isReading,
		hasReadFailed: () => hasReadFailed,
		onRetry: () => onRetry(),
		readKey: () => invoicesAddress('', narrowing),
		readPages: (search) => loadInvoiceGroups(apiFetchWithSession, page.params.practiceId!, search, narrowing),
		readPage: (group, search, cursor) =>
			loadPracticeInvoices(apiFetchWithSession, page.params.practiceId!, cursor, group, search, narrowing),
		onAdopt: (pages) => refreshSessionIfClientsCanPayChanged(session ?? {}, pages.overdue.clientsCanPay),
		loadFailed: LOAD_FAILED,
		loadMoreFailed: LOAD_MORE_FAILED
	});

	const entries = $derived(
		INVOICE_GROUPS.flatMap((group) => book.lists[group].items.map((invoice) => ({ invoice, group })))
	);
	const hasMore = $derived(INVOICE_GROUPS.some((group) => book.lists[group].hasMore));
	const isBookEmpty = $derived(book.firstPages !== undefined && book.shownSearch === '' && !isNarrowed && entries.length === 0);
	let offers = $state.raw<Offers<ContractListItem>>();
	async function readOffers(practiceId: string) {
		offers = await loadSignedContracts(apiFetchWithSession, practiceId);
	}
	$effect(() => {
		offers = undefined;
		if (!isBookEmpty) return;
		void readOffers(page.params.practiceId!);
	});
	const countWords = $derived(
		book.firstPages && !book.readFailure
			? searchResultWords({ count: book.firstPages.overdue.invoiceCount, one: 'Invoice', many: 'Invoices', none: 'No Invoices match' })
			: ''
	);
	const chosenId = $derived(page.url.searchParams.get('invoice') ?? undefined);
	const chosen = $derived(entries.find((entry) => entry.invoice.id === chosenId));
	const shownEntry = $derived(chosen ?? entries[0]);

	const isAvatarNeutral = $derived(session !== undefined && hasDoulaChoice(session));
	const avatarId = (invoice: PracticeInvoice) => (isAvatarNeutral ? undefined : invoice.clientId);
	const owedCents = $derived(book.firstPages?.overdue.outstandingCents ?? 0);
	const overdueCents = $derived(book.firstPages?.overdue.overdueCents ?? 0);
	const paidCents = $derived(book.firstPages?.overdue.paidCents ?? 0);
	const refundedCents = $derived(book.firstPages?.overdue.refundedCents ?? 0);
	const daysWords = $derived(days ? sentPeriodWords(days) : '');

	let isSeeking = false;
	$effect(() => {
		if (!chosenId || chosen || isSeeking || !hasMore) return;
		isSeeking = true;
		void loadUntilFound(
			INVOICE_GROUPS.map((group) => book.lists[group]),
			() => entries.some((entry) => entry.invoice.id === chosenId)
		).finally(() => (isSeeking = false));
	});

	const invoiceHref = (invoice: PracticeInvoice) => invoicesAddress(invoicesHref, narrowing, invoice.id);

	const isDoulaShown = $derived(
		session !== undefined && isDoulaNamed(session, isRosterLanded ? doulas : undefined, entries.map(({ invoice }) => invoice))
	);
	const doulasOf = (invoice: PracticeInvoice) => namedDoulas(invoice.doulaNames ?? [], invoice.doulaIds, session?.staffId);

	$effect(() => {
		rememberRecordNames(entries.map(({ invoice }) => ({ engagementId: invoice.engagementId, name: invoice.clientName })));
	});

	let recorded = $state('');
	async function didRecord(message: string) {
		recorded = message;
		await book.readAgain();
	}

	const csv = new CsvDownload<string>();
	const exportKey = $derived(invoicesAddress(book.shownSearch, narrowing));
	const downloadedWords = $derived(csv.wordsWhile((key) => key === exportKey));
	const isExportDrawn = $derived(csv.isScripted && canRecord && book.firstPages !== undefined && !isBookEmpty && book.readFailure === '' && entries.length > 0);
	async function downloadCsv() {
		const scope = { view: 'all', search: book.shownSearch, order: '', ...narrowing } as const;
		await csv.run(
			exportKey,
			() => requestInvoicesExport(apiFetchWithSession, page.params.practiceId!, scope),
			downloadedWordsOf
		);
	}

	const exportDescription = $derived.by(() => {
		if (book.shownSearch !== '') return 'A spreadsheet of every Invoice this search finds.';
		return isNarrowed ? 'A spreadsheet of every Invoice this list shows.' : 'A spreadsheet of every Invoice.';
	});

	const pageRead = $derived(
		data === undefined && !hasReadFailed ? ({ status: 'loading', label: 'Loading Invoices' } as const) : ({ status: 'loaded' } as const)
	);
</script>

{#snippet actions()}
	<DownloadCsvButton
		isExporting={csv.isExporting}
		description={exportDescription}
		onDownload={downloadCsv}
	/>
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
					<span class="line">
					<span>{invoiceRowLine(invoice, group, timeZone)}</span>
					{#if isDoulaShown}
						{#each doulasOf(invoice) as doula, index (doula.id)}
							<StaffName staffId={doula.id} name={doula.name} />{#if index < doulasOf(invoice).length - 1}<span class="visually-hidden">,</span>{/if}
						{:else}
							<span>{NO_DOULA_YET_LABEL}</span>
						{/each}
					{/if}
				</span>
				</span>
				<span class="amount" class:late={group === 'overdue'}>{formatAmount(invoice.amountCents)}</span>
			</span>
		</a>
	</li>
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		{#if isWaitingOnStripe && cardPaymentsWaitWords}
			<Notice variant="info" message={cardPaymentsWaitWords.message} link={wayTo(cardPaymentsWaitWords.linkLabel, paymentsSettingsHref)} />
		{/if}

		<DownloadCsvNotices refusal={csv.refusal} downloaded={downloadedWords} />

		{#if isSearchShown({ count: entries.length, hasNextPage: hasMore, isSearching: book.shownSearch !== '' || book.typed !== '' })}
			<SearchField label="Find an Invoice by name, amount or number" value={book.typed} onInput={(value) => (book.typed = value)} />
		{/if}

		{#if session && !isBookEmpty}
			<DoulaFilter
				{session}
				{doulas}
				{isRosterLanded}
				{narrowing}
				label="Which Invoices"
				hrefOf={(chosenDoula) => invoicesAddress(invoicesHref, { ...chosenDoula, days })}
				onChoose={(chosenDoula) => void goto(invoicesAddress(invoicesHref, { ...chosenDoula, days }))}
			/>
		{/if}

		{#if canRecord && !isBookEmpty}
			<PaidDaysFilter {days} {timeZone} onChoose={(chosenDays) => void goto(invoicesAddress(invoicesHref, { isMine, doula, days: chosenDays }))} />
		{/if}

		{#if !isBookEmpty}
			<p role="status" class="count" class:visually-hidden={entries.length === 0}>{countWords}</p>
		{/if}

		{#if book.readFailure}
			<ReadFailure message={book.readFailure} onRetry={book.tryAgain} />
		{:else if isBookEmpty}
			<EmptyState
				message={offers?.rows.length === 0 ? 'No Invoices yet. You can make one once a Client signs a Contract.' : 'No Invoices yet.'}
				action={offers?.rows.length === 0 ? { label: 'Contracts', href: resolve('/practices/[practiceId]/contracts', { practiceId: page.params.practiceId! }) } : undefined}
			/>
			{#if offers && offers.rows.length > 0}
				<ul>
					{#each offers.rows as contract (contract.contractId)}
						<li>
							<ListRow
								href="{resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId: page.params.practiceId!, engagementId: contract.engagementId })}#invoices"
								name={contract.clientName}
								status={contractRowLine(contract, (day) => formatCalendarDayNear(day, timeZone))}
							>
								{#snippet lead()}
									<Avatar size="md" personId={isAvatarNeutral ? undefined : contract.clientId} />
								{/snippet}
							</ListRow>
						</li>
					{/each}
				</ul>
			{/if}
			{#if offers?.hasMore}
				<div><Link href={resolve('/practices/[practiceId]/clients', { practiceId: page.params.practiceId! })} label="All Clients" /></div>
			{/if}
		{:else if book.firstPages && entries.length === 0 && !book.isBusy}
			<EmptyState
				message={days && book.shownSearch === '' ? `Nothing paid ${daysWords}.` : 'No Invoices match.'}
				action={book.shownSearch === '' ? { label: showAllLabel('Invoices'), href: invoicesHref } : { label: 'Clear search', onClick: () => (book.typed = '') }}
			/>
		{:else}
			<stack-l space="var(--space-group)" aria-busy={book.isBusy ? 'true' : undefined}>
				{#each INVOICE_GROUPS as group (group)}
					{#if book.lists[group].items.length > 0}
						<section aria-labelledby="invoice-group-{group}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							<Heading level={2} variant="section" id="invoice-group-{group}" text={invoiceGroupLabels[group]} />
							<ul>
								{#each book.lists[group].items as invoice (invoice.id)}
									{@render row(invoice, group)}
								{/each}
							</ul>
							{#if book.lists[group].loadMoreError}
								<Notice variant="error" message={book.lists[group].loadMoreError} />
							{/if}
							{#if book.lists[group].hasMore}
								<Button
									label="Load more"
									variant="secondary"
									describedBy="invoice-group-{group}"
									loading={book.lists[group].isLoadingMore}
									onClick={() => book.lists[group].loadMore()}
								/>
							{/if}
						</section>
					{/if}
				{/each}
			</stack-l>
		{/if}

		{#if data?.payerPayments}
			<PayerPaymentsTotals read={data.payerPayments} {days} />
		{/if}

		{#if isExportDrawn}
			<cluster-l space="var(--space-related)" align="center">
				{@render actions()}
			</cluster-l>
		{/if}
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
	{#if days && paidCents > 0}
		<dl class="totals">
			<div>
				<dt>Paid {daysWords}, by the day paid</dt>
				<dd>{formatAmount(paidCents)}</dd>
			</div>
			{#if refundedCents > 0}
				<div>
					<dt>Refunded from these</dt>
					<dd>{formatAmount(refundedCents)}</dd>
				</div>
			{/if}
		</dl>
	{:else if owedCents > 0}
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
	isEmpty={isBookEmpty}
	listHref={invoicesAddress(invoicesHref, narrowing)}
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

		.count {
			margin: 0;
			color: var(--color-on-surface-variant);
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
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0 var(--space-2);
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
