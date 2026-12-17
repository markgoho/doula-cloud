<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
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
		voidRequestAsked,
		type AwaitingVoidRequest,
		type ContractGroup,
		type ContractGroupPages,
		type ContractGroupsData,
		type ContractListItem,
		type VoidRequestsPage
	} from '#lib/contract.js';
	import { contractsDownloadedWords, requestContractsExport } from '#lib/contractExport.js';
	import { CsvDownload } from '#lib/csvDownload.svelte.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { calendarDayIn, formatAmount } from '#lib/invoice.js';
	import { isSearchShown } from '#lib/listSearch.js';
	import { loadUntilFound } from '#lib/loadUntilFound.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { canNarrowToMine, hasDoulaChoice, hasOtherStaff, isAmbientContractor, isDoula, isOwnerOrAdmin, type LabeledValue } from '#lib/roles.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import DownloadCsvButton from '#lib/components/molecules/DownloadCsvButton.svelte';
	import DownloadCsvNotices from '#lib/components/molecules/DownloadCsvNotices.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import type { PracticeSession } from '../+layout.js';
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
		queue?: VoidRequestsPage;
		hasQueueFailed?: boolean;
		doulas?: LabeledValue[];
		isRosterLanded?: boolean;
	} = $props();

	const LOAD_FAILED = 'Your Contracts did not load.';
	const SEARCH_FAILED = 'Your search did not run.';
	const LOAD_MORE_FAILED = 'More Contracts did not load. Try again.';
	const QUEUE_FAILED = 'The void requests did not load.';
	const QUEUE_MORE_FAILED = 'More void requests did not load. Try again.';
	const ANY_DOULA = 'Any Doula';

	const basePath = $derived(resolve('/practices/[practiceId]/contracts', { practiceId: page.params.practiceId! }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	const timeZone = $derived(session.timezone);
	const isAdmin = $derived(isOwnerOrAdmin(session));
	const isContractor = $derived(isAmbientContractor(session));
	const canMine = $derived(canNarrowToMine(session));
	const isMine = $derived(data?.isMine ?? false);
	const doula = $derived(data?.doula ?? '');
	const canPickDoula = $derived(isAdmin && (hasDoulaChoice(session) || doula !== ''));
	const isAvatarNeutral = $derived(hasDoulaChoice(session));

	// jscpd:ignore-start -- the search state and the read of one group a Contracts screen shares with the Invoices screen: two screens that group, page and search the same way over different reads, and a shared reader for both is a follow-up (ADR-0018)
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
	let firstPages = $state.raw<ContractGroupPages>();

	const lists = Object.fromEntries(
		CONTRACT_GROUPS.map((group) => [
			group,
			new PaginatedList<ContractListItem>({
				first: { items: [], hasMore: false },
				loadPage: async (cursor) => {
					try {
						return await loadPracticeContracts(
							apiFetchWithSession,
							page.params.practiceId!,
							{ view: group, order: '', isMine, doula, search: shownSearch },
							cursor
						);
					} catch {
						throw new Error(LOAD_MORE_FAILED);
					}
				},
				failureMessage: LOAD_MORE_FAILED
			})
		])
	) as Record<ContractGroup, PaginatedList<ContractListItem>>;

	function adopt(pages: ContractGroupPages, search: string) {
		shownSearch = search;
		firstPages = pages;
		for (const group of CONTRACT_GROUPS) lists[group].reset(pages[group]);
	}

	let adopted: ContractGroupsData | undefined;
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
			const pages = await loadContractGroups(apiFetchWithSession, page.params.practiceId!, { isMine, doula, search });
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
		untrack(() => void readSearch(wanted));
	});

	const readFailure = $derived(hasSearchFailed ? SEARCH_FAILED : (hasReadFailed ? LOAD_FAILED : ''));
	const isBusy = $derived(isSearching || (searched === '' && shownSearch !== '' && !isReading));
	const tryAgain = () => (searched === '' ? onRetry() : readSearch(searched));
	// jscpd:ignore-end

	const queueList = new PaginatedList<AwaitingVoidRequest>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadPracticeVoidRequests(apiFetchWithSession, page.params.practiceId!, cursor);
			} catch {
				throw new Error(QUEUE_MORE_FAILED);
			}
		},
		failureMessage: QUEUE_MORE_FAILED
	});
	let retriedQueue = $state.raw<VoidRequestsPage>();
	let queueTotal = $state(0);
	const landedQueue = $derived(queue ?? retriedQueue);
	$effect(() => {
		const landed = landedQueue;
		if (!landed) return;
		untrack(() => {
			queueList.reset(landed);
			queueTotal = landed.total;
		});
	});
	const isQueueFailed = $derived(isQueueExpected && landedQueue === undefined && hasQueueFailed);
	const isQueueSettled = $derived(!isQueueExpected || landedQueue !== undefined || hasQueueFailed);
	async function retryQueue() {
		try {
			retriedQueue = await loadPracticeVoidRequests(apiFetchWithSession, page.params.practiceId!);
		} catch {
			retriedQueue = undefined;
		}
	}

	const entries = $derived(
		CONTRACT_GROUPS.flatMap((group) => lists[group].items.map((contract) => ({ contract, group })))
	);
	const hasMore = $derived(CONTRACT_GROUPS.some((group) => lists[group].hasMore));
	const isBookEmpty = $derived(
		firstPages !== undefined && shownSearch === '' && !isMine && doula === '' && entries.length === 0
	);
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
			CONTRACT_GROUPS.map((group) => lists[group]),
			() => entries.some((entry) => entry.contract.contractId === chosenId)
		).finally(() => (isSeeking = false));
	});

	function addressOf(narrowing: { isMine: boolean; doula: string }, contractId?: string, requestId?: string): string {
		const query = new SvelteURLSearchParams();
		if (narrowing.isMine) query.set('mine', 'true');
		if (narrowing.doula) query.set('doula', narrowing.doula);
		if (contractId) query.set('contract', contractId);
		if (requestId) query.set('request', requestId);
		const text = query.toString();
		return text ? `${basePath}?${text}` : basePath;
	}
	const contractHref = (contract: ContractListItem) => addressOf({ isMine, doula }, contract.contractId);
	const requestHref = (request: AwaitingVoidRequest) => addressOf({ isMine, doula }, undefined, request.requestId);
	const mineHref = $derived(addressOf({ isMine: !isMine, doula }));
	const doulaChoices = $derived(
		!isRosterLanded && doula !== '' ? [{ value: doula, label: '' }] : [{ value: '', label: ANY_DOULA }, ...doulas]
	);

	const onlyDoulaId = $derived(isDoula(session) ? session.staffId : (isRosterLanded ? (doulas[0]?.value ?? '') : undefined));
	const isDoulaShown = $derived(
		hasDoulaChoice(session) ||
			(onlyDoulaId !== undefined &&
				entries.some(({ contract }) => (contract.doulaIds ?? []).some((id) => id !== onlyDoulaId)))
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
		contract.remindedOn = calendarDayIn(timeZone, new Date(reminded.reminded?.at ?? Date.now()));
		for (const { contract: item } of entries) {
			if (item.clientId !== contract.clientId || item.status !== 'sent') continue;
			item.canRemind = false;
			item.canRemindOn = reminded.canRemindOn;
			item.remindWithheld = reminded.remindWithheld;
		}
	}

	const csv = new CsvDownload<string>();
	const csvWords = $derived(csv.wordsWhile((key) => key === shownSearch));
	const isExportDrawn = $derived(csv.isScripted && isAdmin);
	const hasExportRows = $derived(firstPages !== undefined && !isBookEmpty && readFailure === '');
	async function downloadCsv() {
		const search = shownSearch;
		await csv.run(
			search,
			() => requestContractsExport(apiFetchWithSession, page.params.practiceId!, { view: 'all', order: '', isMine, doula, search }),
			contractsDownloadedWords
		);
	}

	let decided = $state('');
	async function didDecide(message: string) {
		decided = message;
		await goto(addressOf({ isMine, doula }), { replace: true, reset: false });
		await onRetry();
		if (searched !== '') await readSearch(searched);
	}

	const pageRead = $derived(
		data === undefined && !hasReadFailed ? ({ status: 'loading', label: 'Loading Contracts' } as const) : ({ status: 'loaded' } as const)
	);
</script>

{#snippet actions()}
	{#if isExportDrawn}
		<DownloadCsvButton
			isExporting={csv.isExporting}
			hasRows={hasExportRows}
			description={shownSearch === '' ? 'A spreadsheet of every Contract.' : 'A spreadsheet of every Contract this search finds.'}
			onDownload={downloadCsv}
		/>
	{/if}
{/snippet}

{#snippet entry(href: string, isCurrent: boolean, clientName: string, clientId: string, line: string, amountCents?: number)}
	{@const parts = clientName.trim().split(/\s+/)}
	<li>
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a list entry is a whole-row link with its own two-line shape, which Link does not draw -->
		<a {href} class="row" aria-current={isCurrent ? 'true' : undefined} data-sveltekit-noscroll data-sveltekit-keepfocus>
			<Avatar firstName={parts[0] ?? ''} lastName={parts.length > 1 ? parts.at(-1)! : ''} size="md" personId={avatarId(clientId)} />
			<span class="text">
				<span class="who">
					<span class="name">{clientName}</span>
					<span class="line">{line}</span>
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
		`${request.requestedByName} ${voidRequestAsked(request.daysAgo)}`
	)}
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		<DownloadCsvNotices refusal={csv.refusal} downloaded={csvWords} />

		{#if canMine || canPickDoula}
			<div class="narrow" role="group" aria-label="Which Contracts">
				{#if canMine}
					<Link href={mineHref} label="Mine" variant="chip" current={isMine} />
				{/if}
				{#if canPickDoula}
					<Select
						pill
						ariaLabel="Doula"
						name="doula"
						options={doulaChoices}
						value={doula}
						disabled={!isRosterLanded}
						onChange={(chosenDoula) => void goto(addressOf({ isMine, doula: chosenDoula }))}
					/>
				{/if}
			</div>
		{/if}

		<!-- jscpd:ignore-start -- the Client search the Invoices screen draws too: one field beside a list that filters as it is typed -->
		{#if isSearchShown({ count: entries.length, hasNextPage: hasMore, isSearching: shownSearch !== '' || typed !== '' })}
			<!-- stacked-form:ignore: a search beside a list is one field that filters as it is typed, with no submit -->
			<form class="search" role="search" onsubmit={(event) => event.preventDefault()}>
				<LabeledField label="Client">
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
		<!-- jscpd:ignore-end -->

		{#if isQueueExpected && !isQueueSettled}
			<p class="visually-hidden" role="status">Loading void requests</p>
		{:else if isQueueFailed}
			<ReadFailure message={QUEUE_FAILED} onRetry={retryQueue} />
		{:else if queueTotal > 0}
			<section aria-labelledby="void-requests-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				<Heading level={2} variant="section" id="void-requests-heading" text="To decide" />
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

		{#if readFailure}
			<ReadFailure message={readFailure} onRetry={tryAgain} />
		{:else if isBookEmpty}
			<EmptyState message={isContractor ? 'No Contract on your Engagements yet.' : 'No Contracts yet. One appears here when you make a Contract on a Client’s care.'} />
		{:else if firstPages && entries.length === 0 && !isBusy}
			<EmptyState
				message="No Contracts match."
				action={shownSearch === '' ? { label: 'Show all Contracts', href: basePath } : { label: 'Clear search', onClick: () => (typed = '') }}
			/>
		{:else}
			<stack-l space="var(--space-group)" aria-busy={isBusy ? 'true' : undefined}>
				{#each CONTRACT_GROUPS as group (group)}
					{#if lists[group].items.length > 0}
						<section aria-labelledby="contract-group-{group}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							<Heading level={2} variant="section" id="contract-group-{group}" text={contractGroupLabels[group]} />
							<ul>
								{#each lists[group].items as contract (contract.contractId)}
									{@render row(contract)}
								{/each}
							</ul>
							{#if lists[group].loadMoreError}
								<Notice variant="error" message={lists[group].loadMoreError} />
							{/if}
							{#if lists[group].hasMore}
								<Button
									label="Load more"
									variant="secondary"
									describedBy="contract-group-{group}"
									loading={lists[group].isLoadingMore}
									onClick={() => lists[group].loadMore()}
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
	listHref={basePath}
	listLabel="All Contracts"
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

		/* jscpd:ignore-start -- the row, group and search styles the Invoices screen draws too: the same list beside a panel in two places */
		.narrow {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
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
