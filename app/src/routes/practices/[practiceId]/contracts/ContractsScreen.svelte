<script lang="ts">
	import { failedAs } from '#lib/formErrors.js';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		CONTRACT_GROUPS,
		contractGroupLabels,
		contractRowLine,
		loadContractGroups,
		loadPracticeContracts,
		loadPracticeVoidRequests,
		daysAgoWords,
		type AwaitingVoidRequest,
		type ContractGroup,
		type ContractGroupPages,
		type ContractGroupsData,
		type ContractListItem,
		type VoidRequestsData,
		type VoidRequestsPage
	} from '#lib/contract.js';
	import { contractsDownloadedWords, requestContractsExport } from '#lib/contractExport.js';
	import { CsvDownload } from '#lib/csvDownload.svelte.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import type { CareChoice } from '#lib/careChoice.js';
	import { loadCareForContract, type CareReader, type Offers } from '#lib/emptyOffers.js';
	import { doulaNarrowingOf, EVERY_DOULA, isDoulaNamed, isNarrowed, narrowedAddress, type DoulaNarrowing } from '#lib/doulaNarrowing.js';
	import { formatAmount } from '#lib/invoice.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { isSearchShown, searchResultWords } from '#lib/listSearch.js';
	import { loadUntilFound } from '#lib/loadUntilFound.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { SearchableGroupedList } from '#lib/searchableGroupedList.svelte.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { hasDoulaChoice, hasOtherStaff, isAmbientContractor, isOwnerOrAdmin, type LabeledValue } from '#lib/roles.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import AskedBy from '#lib/components/molecules/AskedBy.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SearchField from '#lib/components/molecules/SearchField.svelte';
	import DoulaFilter from '#lib/components/molecules/DoulaFilter.svelte';
	import DownloadCsvButton from '#lib/components/molecules/DownloadCsvButton.svelte';
	import DownloadCsvNotices from '#lib/components/molecules/DownloadCsvNotices.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import { showAllLabel } from '#lib/emptyFilter.js';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import type { PracticeSession } from '../+layout.js';
	import { startHref } from '../clients/new/intake.js';
	import ContractPanel from './ContractPanel.svelte';

	let {
		data,
		isReading = false,
		hasReadFailed = false,
		onRetry = async () => {},
		isQueueExpected = false,
		queue,
		hasQueueFailed = false,
		doulas = [],
		isRosterLanded = true
	}: {
		data?: ContractGroupsData;
		isReading?: boolean;
		hasReadFailed?: boolean;
		onRetry?: () => Promise<void>;
		isQueueExpected?: boolean;
		queue?: VoidRequestsData;
		hasQueueFailed?: boolean;
		doulas?: LabeledValue[];
		isRosterLanded?: boolean;
	} = $props();

	const LOAD_FAILED = 'Your Contracts did not load.';
	const LOAD_MORE_FAILED = 'More Contracts did not load. Try again.';
	const QUEUE_FAILED = 'The void requests did not load.';
	const QUEUE_MORE_FAILED = 'More void requests did not load. Try again.';

	const basePath = $derived(resolve('/practices/[practiceId]/contracts', { practiceId: page.params.practiceId! }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	const timeZone = $derived(session.timezone);
	const isAdmin = $derived(isOwnerOrAdmin(session));
	const isContractor = $derived(isAmbientContractor(session));
	const isMine = $derived(data?.isMine ?? false);
	const doula = $derived(data?.doula ?? '');
	const narrowing = $derived<DoulaNarrowing>({ isMine, doula });
	const isAvatarNeutral = $derived(hasDoulaChoice(session));

	let searchedQueue = $state.raw<VoidRequestsPage>();

	const book = new SearchableGroupedList<ContractGroup, ContractListItem, ContractGroupPages & { queue?: VoidRequestsPage }>({
		groups: CONTRACT_GROUPS,
		data: () => data,
		isReading: () => isReading,
		hasReadFailed: () => hasReadFailed,
		onRetry: () => onRetry(),
		readKey: () => narrowedAddress('', narrowing),
		readPages: async (search) => {
			const [groups, matched] = await Promise.all([
				loadContractGroups(apiFetchWithSession, page.params.practiceId!, { ...narrowing, search }),
				isQueueExpected ? loadPracticeVoidRequests(apiFetchWithSession, page.params.practiceId!, narrowing, undefined, search) : undefined
			]);
			return { ...groups, queue: matched };
		},
		onAdopt: (pages) => (searchedQueue = pages.queue),
		readPage: (group, search, cursor) =>
			loadPracticeContracts(apiFetchWithSession, page.params.practiceId!, { view: group, order: '', ...narrowing, search }, cursor),
		loadFailed: LOAD_FAILED,
		loadMoreFailed: LOAD_MORE_FAILED
	});

	const queueList = new PaginatedList<AwaitingVoidRequest>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadPracticeVoidRequests(apiFetchWithSession, page.params.practiceId!, landedQueue ?? EVERY_DOULA, cursor, book.shownSearch);
			} catch (error) {
				throw failedAs(error, QUEUE_MORE_FAILED);
			}
		},
		failureMessage: QUEUE_MORE_FAILED
	});
	let retriedQueue = $state.raw<VoidRequestsData>();
	let queueTotal = $state(0);
	const addressNarrowing = $derived(doulaNarrowingOf(page.url.searchParams, session));
	const isRetriedCurrent = $derived(
		retriedQueue !== undefined && narrowedAddress('', retriedQueue) === narrowedAddress('', addressNarrowing)
	);
	const landedQueue = $derived(queue ?? (isRetriedCurrent ? retriedQueue : undefined));
	const isQueueFailed = $derived(isQueueExpected && searchedQueue === undefined && landedQueue === undefined && hasQueueFailed);
	$effect(() => {
		const landed = searchedQueue ?? landedQueue ?? (isQueueFailed ? { items: [], hasMore: false, total: 0 } : undefined);
		if (!landed) return;
		untrack(() => {
			queueList.reset(landed);
			queueTotal = landed.total;
		});
	});
	const isQueueSettled = $derived(!isQueueExpected || searchedQueue !== undefined || landedQueue !== undefined || hasQueueFailed);
	async function retryQueue() {
		const asked = addressNarrowing;
		try {
			retriedQueue = { ...(await loadPracticeVoidRequests(apiFetchWithSession, page.params.practiceId!, asked)), ...asked };
		} catch {
			retriedQueue = undefined;
		}
	}

	const entries = $derived(
		CONTRACT_GROUPS.flatMap((group) => book.lists[group].items.map((contract) => ({ contract, group })))
	);
	const hasMore = $derived(CONTRACT_GROUPS.some((group) => book.lists[group].hasMore));
	const isBookEmpty = $derived(
		book.firstPages !== undefined && book.shownSearch === '' && !isNarrowed(narrowing) && entries.length === 0
	);
	let offers = $state.raw<Offers<CareChoice>>();
	async function readOffers(reader: CareReader) {
		offers = await loadCareForContract(reader);
	}
	$effect(() => {
		offers = undefined;
		if (!isBookEmpty) return;
		const reader = {
			fetcher: apiFetchWithSession,
			practiceId: page.params.practiceId!,
			timeZone,
			now: new Date(),
			contractorId: isContractor ? session.staffId : undefined
		};
		void readOffers(reader);
	});
	const isClientNeeded = $derived(!isContractor && offers !== undefined && offers.rows.length === 0 && !offers.hasMore);
	const countWords = $derived.by(() => {
		const pages = book.firstPages;
		if (!pages || book.readFailure) return '';
		const count = CONTRACT_GROUPS.reduce((sum, group) => sum + pages[group].total, 0);
		return searchResultWords({ count, one: 'Contract', many: 'Contracts', none: 'No Contracts match' });
	});
	const chosenId = $derived(page.url.searchParams.get('contract') ?? undefined);
	const chosen = $derived(entries.find((entry) => entry.contract.contractId === chosenId));
	const chosenRequestId = $derived(page.url.searchParams.get('request') ?? undefined);
	const chosenRequest = $derived(queueList.items.find((request) => request.requestId === chosenRequestId));
	const contractOf = (contractId: string) => entries.find((entry) => entry.contract.contractId === contractId)?.contract;
	const requestOf = (contractId: string) => queueList.items.find((request) => request.contractId === contractId);

	type Shown = { kind: 'request' | 'contract'; contract?: ContractListItem; request?: AwaitingVoidRequest };
	const shown = $derived.by((): Shown | undefined => {
		if (chosenRequest) return { kind: 'request', request: chosenRequest, contract: contractOf(chosenRequest.contractId) };
		if (chosen) return { kind: 'contract', contract: chosen.contract, request: requestOf(chosen.contract.contractId) };
		if (isQueueExpected && !isQueueSettled) return undefined;
		const first = queueList.items[0];
		if (first) return { kind: 'request', request: first, contract: contractOf(first.contractId) };
		const entry = entries[0];
		return entry ? { kind: 'contract', contract: entry.contract, request: requestOf(entry.contract.contractId) } : undefined;
	});

	let isSeeking = false;
	$effect(() => {
		if (!chosenId || chosen || isSeeking || !hasMore) return;
		isSeeking = true;
		void loadUntilFound(
			CONTRACT_GROUPS.map((group) => book.lists[group]),
			() => entries.some((entry) => entry.contract.contractId === chosenId)
		).finally(() => (isSeeking = false));
	});

	const contractHref = (contract: ContractListItem) => narrowedAddress(basePath, narrowing, { contract: contract.contractId });
	const requestHref = (request: AwaitingVoidRequest) => narrowedAddress(basePath, narrowing, { request: request.requestId });
	const isDoulaShown = $derived(
		isDoulaNamed(session, isRosterLanded ? doulas : undefined, entries.map(({ contract }) => contract))
	);
	const isWhoShown = $derived(
		hasOtherStaff(session) ||
			entries.some(
				({ contract }) => contract.voidedByErasure || (contract.steppedById !== undefined && contract.steppedById !== session.staffId)
			)
	);

	const formatDay = (day: string) => formatCalendarDayNear(day, timeZone);
	const avatarId = (clientId: string) => (isAvatarNeutral ? undefined : clientId);

	$effect(() => {
		rememberRecordNames(entries.map(({ contract }) => ({ engagementId: contract.engagementId, name: contract.clientName })));
	});

	function didRemind(contract: ContractListItem, reminded: { reminded?: { at?: string }; canRemindOn?: string; remindWithheld?: ContractListItem['remindWithheld'] }) {
		contract.remindedOn = dayIn(new Date(reminded.reminded?.at ?? Date.now()), timeZone);
		for (const { contract: item } of entries) {
			if (item.clientId !== contract.clientId || item.status !== 'sent') continue;
			item.canRemind = false;
			item.canRemindOn = reminded.canRemindOn;
			item.remindWithheld = reminded.remindWithheld;
		}
	}

	const csv = new CsvDownload<string>();
	const csvWords = $derived(csv.wordsWhile((key) => key === book.shownSearch));
	const isExportDrawn = $derived(csv.isScripted && isAdmin && book.firstPages !== undefined && !isBookEmpty && book.readFailure === '' && entries.length > 0);
	async function downloadCsv() {
		const search = book.shownSearch;
		await csv.run(
			search,
			() => requestContractsExport(apiFetchWithSession, page.params.practiceId!, { view: 'all', order: '', ...narrowing, search }),
			contractsDownloadedWords
		);
	}

	let decided = $state('');
	async function didDecide(message: string) {
		decided = message;
		await goto(narrowedAddress(basePath, narrowing), { replace: true, reset: false });
		await book.readAgain();
	}

	const pageRead = $derived(
		data === undefined && !hasReadFailed ? ({ status: 'loading', label: 'Loading Contracts' } as const) : ({ status: 'loaded' } as const)
	);
</script>

{#snippet actions()}
	{#if isExportDrawn}
		<DownloadCsvButton
			isExporting={csv.isExporting}
			description={book.shownSearch === '' ? 'A spreadsheet of every Contract.' : 'A spreadsheet of every Contract this search finds.'}
			onDownload={downloadCsv}
		/>
	{/if}
{/snippet}

{#snippet entry(href: string, isCurrent: boolean, clientName: string, clientId: string, line: string, amountCents?: number, request?: AwaitingVoidRequest)}
	<li>
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a list entry is a whole-row link with its own two-line shape, which Link does not draw -->
		<a {href} class="row" aria-current={isCurrent ? 'true' : undefined} data-sveltekit-noscroll data-sveltekit-keepfocus>
			<Avatar size="md" personId={avatarId(clientId)} />
			<span class="text">
				<span class="who">
					<span class="name">{clientName}</span>
					<span class="line">
						{#if request}
							<AskedBy staffId={request.requestedById} name={request.requestedByName} roles={request.requestedByRoles}>
								{#snippet when()}{daysAgoWords(request.daysAgo)}{/snippet}
							</AskedBy>
						{:else}
							{line}
						{/if}
					</span>
				</span>
				{#if amountCents !== undefined}
					<span class="amount">{formatAmount(amountCents)}</span>
				{/if}
			</span>
		</a>
	</li>
{/snippet}

{#snippet row(contract: ContractListItem)}
	{@render entry(
		contractHref(contract),
		shown?.kind === 'contract' && shown.contract?.contractId === contract.contractId,
		contract.clientName,
		contract.clientId,
		contractRowLine(contract, formatDay),
		isContractor ? undefined : contract.amountCents
	)}
{/snippet}

{#snippet requestRow(request: AwaitingVoidRequest)}
	{@render entry(
		requestHref(request),
		shown?.kind === 'request' && shown.request?.requestId === request.requestId,
		request.clientName,
		request.clientId,
		'',
		undefined,
		request
	)}
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		<DownloadCsvNotices refusal={csv.refusal} downloaded={csvWords} />

		{#if isSearchShown({ count: entries.length, hasNextPage: hasMore, isSearching: book.shownSearch !== '' || book.typed !== '' })}
			<SearchField label="Find a Contract by Client" value={book.typed} onInput={(value) => (book.typed = value)} />
		{/if}

		{#if !isBookEmpty}
			<DoulaFilter
				{session}
				{doulas}
				{isRosterLanded}
				{narrowing}
				label="Which Contracts"
				onChoose={(chosenDoula) => void goto(narrowedAddress(basePath, chosenDoula))}
			/>
			<p role="status" class="count" class:visually-hidden={entries.length === 0}>
				{countWords}{#if countWords && searchedQueue?.total}<span class="visually-hidden">, {searchedQueue.total} to decide</span>{/if}
			</p>
		{/if}

		{#if isQueueExpected && !isQueueSettled}
			<p class="visually-hidden" role="status">Loading void requests</p>
		{:else if isQueueFailed}
			<ReadFailure message={QUEUE_FAILED} onRetry={retryQueue} />
		{:else if queueTotal > 0}
			<section aria-labelledby="void-requests-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				<Heading level={2} variant="section" id="void-requests-heading" text="{queueTotal} to decide" />
				<ul>
					{#each queueList.items as request (request.requestId)}
						{@render requestRow(request)}
					{/each}
				</ul>
				{#if queueList.loadMoreError}
					<Notice message={queueList.loadMoreError} variant="error" />
				{/if}
				{#if queueList.hasMore}
					<Button
						label="Load more"
						variant="secondary"
						describedBy="void-requests-heading"
						loading={queueList.isLoadingMore}
						onClick={() => queueList.loadMore()}
					/>
				{/if}
			</section>
		{/if}

		{#if book.readFailure}
			<ReadFailure message={book.readFailure} onRetry={book.tryAgain} />
		{:else if isBookEmpty}
			<EmptyState
				message={isContractor ? 'No Contract on your Engagements yet.' : 'No Contracts yet.'}
				action={isClientNeeded ? { label: 'Add a Client', href: startHref(page.params.practiceId!, 'clients') } : undefined}
			/>
			{#if offers && offers.rows.length > 0}
				<ul>
					{#each offers.rows as care (care.engagementId)}
						<li class="row offer">
							<Avatar size="md" personId={avatarId(care.engagementId)} />
							<span class="text">
								<span class="who">
									<span class="name">{care.clientName}</span>
									<span class="line">{care.line}</span>
								</span>
								<Link
									href="{resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId: page.params.practiceId!, engagementId: care.engagementId })}#contract"
									label="Make a Contract"
									ariaLabel="Make a Contract for {care.clientName}, {care.line}"
									variant="outline"
								/>
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#if offers?.hasMore}
				<div><Link href={resolve('/practices/[practiceId]/clients', { practiceId: page.params.practiceId! })} label="All Clients" /></div>
			{/if}
		{:else if book.firstPages && entries.length === 0 && !book.isBusy}
			<EmptyState
				message="No Contracts match."
				action={book.shownSearch === '' ? { label: showAllLabel('Contracts'), href: basePath } : { label: 'Clear search', onClick: () => (book.typed = '') }}
			/>
		{:else}
			<stack-l space="var(--space-group)" aria-busy={book.isBusy ? 'true' : undefined}>
				{#each CONTRACT_GROUPS as group (group)}
					{#if book.lists[group].items.length > 0}
						<section aria-labelledby="contract-group-{group}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							<Heading level={2} variant="section" id="contract-group-{group}" text={contractGroupLabels[group]} />
							<ul>
								{#each book.lists[group].items as contract (contract.contractId)}
									{@render row(contract)}
								{/each}
							</ul>
							{#if book.lists[group].loadMoreError}
								<Notice variant="error" message={book.lists[group].loadMoreError} />
							{/if}
							{#if book.lists[group].hasMore}
								<Button
									label="Load more"
									variant="secondary"
									describedBy="contract-group-{group}"
									loading={book.lists[group].isLoadingMore}
									onClick={() => book.lists[group].loadMore()}
								/>
							{/if}
						</section>
					{/if}
				{/each}
			</stack-l>
		{/if}

		<cluster-l space="var(--space-related)" align="center">
			{@render actions()}
		</cluster-l>
	</stack-l>
{/snippet}

{#snippet detail()}
	{#if shown}
		{#key shown.request?.requestId ?? shown.contract?.contractId}
			<ContractPanel
				contract={shown.contract}
				request={shown.request}
				{timeZone}
				avatarId={avatarId(shown.contract?.clientId ?? shown.request?.clientId ?? '')}
				isFeeShown={!isContractor}
				{isWhoShown}
				{isDoulaShown}
				{decided}
				onReminded={didRemind}
				onDecided={didDecide}
			/>
		{/key}
	{/if}
{/snippet}

<TwoLayer
	title="Contracts"
	{list}
	{detail}
	nothingChosen={detail}
	hasSelection={chosen !== undefined || chosenRequest !== undefined}
	isEmpty={isBookEmpty}
	listHref={narrowedAddress(basePath, narrowing)}
	listLabel={isNarrowed(narrowing) ? 'Contracts' : 'All Contracts'}
	read={pageRead}
/>

<style>
	@layer components {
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

		/* jscpd:ignore-start -- the row, group and search styles the Invoices screen draws too: the same list beside a panel in two places */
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

		.offer {
			align-items: start;
		}

		.offer .text {
			display: grid;
			justify-items: start;
			gap: var(--space-2);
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
			color: var(--color-on-surface-muted);
		}

		.amount {
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
			white-space: nowrap;
		}
		/* jscpd:ignore-end */
	}
</style>
