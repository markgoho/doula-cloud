<script lang="ts">
	import { page } from '#lib/appState.svelte.js';
	import { afterNavigate, beforeNavigate, goto, invalidate, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadClients, UNKNOWN_DOULA, type ClientListItem } from '#lib/client.js';
	import { careLine, careRuns, cardDoulas, nextVisitLine, statusOf } from '#lib/clientCard.js';
	import {
		ANY_DUE,
		CHOOSE_DAYS,
		clientsDueFrom,
		dueAddressParts,
		dueMonthDays,
		dueMonthName,
		dueMonthOptions,
		isDueApplied,
		type ClientsDue
	} from '#lib/clientsDue.js';
	import { scheduleRangeErrors, type ScheduleRangeErrors } from '#lib/visitSchedule.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { isSearchShown } from '#lib/listSearch.js';
	import { typedIn } from '#lib/typedIn.js';
	import { clientsDownloadedWords, requestClientsExport } from '#lib/clientExport.js';
	import { CsvDownload } from '#lib/csvDownload.svelte.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import type { PracticeSession } from '../+layout.js';
	import { RefusalError } from '#lib/formErrors.js';
	import { holdClientsName } from '#lib/clientsReturn.js';
	import { keepListReturn, pagesToRestore, putListBack, type ListReturn } from '#lib/listReturn.js';
	import { onMount, tick, untrack } from 'svelte';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { startHref } from './new/intake.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { PaginatedList, type CursorPage } from '#lib/paginatedList.svelte.js';
	import {
		beginRefresh,
		dropHeld,
		heldRead,
		hold,
		holdKey,
		isRefusedRead,
		whenAtRest,
		writesSoFar
	} from '#lib/heldReads.svelte.js';
	import type { LabeledValue } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ClientCard from '#lib/components/molecules/ClientCard.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import DownloadCsvButton from '#lib/components/molecules/DownloadCsvButton.svelte';
	import DownloadCsvNotices from '#lib/components/molecules/DownloadCsvNotices.svelte';
	import FilterRow from '#lib/components/molecules/FilterRow.svelte';
	import EmptyState, { type EmptyStateAction } from '#lib/components/molecules/EmptyState.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import type { RouteId } from '$app/types';
	import { CLIENTS_READ } from '#lib/clientsRead.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: { data?: PageProperties['data'] } = $props();
	const isContractor = $derived(data?.isContractor ?? false);
	// "Mine" is offered to a Doula who is not a contractor where another Doula holds the role (#2675),
	// and only once she holds a live Client, or it could never match.
	interface ClientsGates {
		hasMine?: boolean;
		hasAnyClient?: boolean;
		doulas?: LabeledValue[];
		everyDoula?: LabeledValue[];
	}
	const gatesKey = holdKey('clients-gates', []);
	const heldGates = heldRead<ClientsGates>(gatesKey)?.value ?? {};
	const gatesWrites = writesSoFar();
	function holdGates(part: ClientsGates) {
		hold(gatesKey, { ...heldRead<ClientsGates>(gatesKey)?.value, ...part }, gatesWrites);
	}
	let hasMine = $state(heldGates.hasMine ?? false);
	$effect(() => {
		const gate = data?.hasMine ?? Promise.resolve(true);
		let isCurrent = true;
		void gate.then((answer) => {
			if (!isCurrent) return;
			hasMine = answer;
			holdGates({ hasMine: answer });
		});
		return () => {
			isCurrent = false;
		};
	});
	const isOnMineByDefault = $derived(data?.opensOnMine ?? false);
	const canNarrowToMine = $derived(!isContractor && (data?.isDoula ?? false) && (data?.hasOtherDoulas ?? true));
	// Whether the Practice holds any Client record, which decides where "Add a Client" goes (#1609).
	let hasAnyClient = $state<boolean | undefined>(heldGates.hasAnyClient);
	$effect(() => {
		const gate = data?.hasAnyClient ?? Promise.resolve(true);
		let isCurrent = true;
		void gate.then((answer) => {
			if (!isCurrent) return;
			hasAnyClient = answer;
			holdGates({ hasAnyClient: answer });
		});
		return () => {
			isCurrent = false;
		};
	});

	// The Practice's Doulas for the Doula pill, read by +page.ts for an Owner or an Admin.
	let doulas = $state.raw<LabeledValue[]>(heldGates.doulas ?? []);
	let everyDoula = $state.raw<LabeledValue[]>(heldGates.everyDoula ?? []);
	let isRosterLanded = $state(heldGates.doulas !== undefined);
	const canChooseDoula = $derived(data?.canChooseDoula ?? false);
	$effect(() => {
		const gate = Promise.all([data?.doulas ?? Promise.resolve([]), data?.everyDoula ?? data?.doulas ?? Promise.resolve([])]);
		let isCurrent = true;
		void gate.then(([options, roster]) => {
			if (!isCurrent) return;
			doulas = options;
			everyDoula = roster;
			isRosterLanded = true;
			holdGates({ doulas: options, everyDoula: roster });
		});
		return () => {
			isCurrent = false;
		};
	});

	const LOAD_FAILED = 'Your Clients did not load.';
	const LOAD_MORE_FAILED = 'More Clients did not load. Try again.';

	$effect(() => {
		rememberRecordNames(
			clients.items.flatMap((client) =>
				(client.openEngagements ?? []).map((line) => ({ engagementId: line.engagementId, name: client.name }))
			)
		);
	});

	// Pages with the view the rows on screen were asked for, never the address's, so a "Load more"
	// pressed while a newer filter loads cannot ask the new filter for the old list's next page.
	const clients = new PaginatedList<ClientListItem>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadClients(apiFetchWithSession, page.params.practiceId!, { cursor, ...shown });
			} catch {
				throw new Error(LOAD_MORE_FAILED);
			}
		},
		failureMessage: LOAD_MORE_FAILED
	});
	let error = $state('');
	let isLoaded = $state(false);
	let isRefreshing = $state(false);
	let isApplying = $state(false);
	const isBusy = $derived(isRefreshing || isApplying);
	let isDoulaUnknown = $state(false);

	// Every view is in the address (#499): shareable, it survives a reload, and Back works.
	let isShowingEveryone = $derived(page.url.searchParams.get('all') === 'true');
	let isShowingMine = $derived(canNarrowToMine && page.url.searchParams.get('mine') === 'true');
	let isShowingOwing = $derived(!isContractor && page.url.searchParams.get('owes') === 'true');
	let isShowingNoContract = $derived(page.url.searchParams.get('noContract') === 'true');
	let isShowingNeeds = $derived(page.url.searchParams.get('needs') === 'true');
	let isShowingPast = $derived(page.url.searchParams.get('care') === 'past');
	let appliedDoula = $derived(page.url.searchParams.get('doula') ?? '');
	const isDoulaFilterDrawn = $derived(canChooseDoula && ((data?.hasDoulaChoice ?? true) || appliedDoula !== ''));
	// A Client's name is in no address (#1829): it rides in the history entry's state.
	let appliedName = $derived((page.state.clientsName ?? '').trim());
	let appliedDue = $derived(isContractor ? ANY_DUE : clientsDueFrom(page.url.searchParams));
	$effect(() => {
		holdClientsName(appliedName);
	});

	const isImplyingCare = $derived(
		isShowingMine || isShowingOwing || isShowingNoContract || appliedDoula !== '' || isDueApplied(appliedDue)
	);
	// Filters beyond the pills and the Doula, which sit behind "More filters".
	const extrasApplied = $derived(
		[isShowingOwing, isShowingNoContract, isShowingMine, isShowingEveryone, isDueApplied(appliedDue)].filter(Boolean).length
	);

	type ClientsView = {
		needs?: boolean;
		care?: 'past' | '';
		all?: boolean;
		mine?: boolean;
		owing?: boolean;
		noContract?: boolean;
		doula?: string;
		due?: ClientsDue;
	};

	function clientsPath({ needs, care, all, mine, owing, noContract, doula, due = ANY_DUE }: ClientsView): string {
		const base = resolve('/practices/[practiceId]/clients', {
			practiceId: page.params.practiceId!
		});
		const parts = [
			needs && 'needs=true',
			care && `care=${care}`,
			mine && 'mine=true',
			owing && 'owes=true',
			noContract && 'noContract=true',
			doula && `doula=${encodeURIComponent(doula)}`,
			...dueAddressParts(due),
			all && 'all=true'
		].filter(Boolean);
		return parts.length > 0 ? `${base}?${parts.join('&')}` : base;
	}

	function appliedView() {
		return {
			needs: isShowingNeeds,
			care: isShowingPast ? ('past' as const) : ('' as const),
			showAll: isShowingEveryone,
			showMine: isShowingMine,
			showOwing: isShowingOwing,
			showNoContract: isShowingNoContract,
			doula: appliedDoula,
			due: appliedDue.month,
			dueFrom: appliedDue.from,
			dueTo: appliedDue.to,
			name: appliedName
		};
	}

	function appliedAsPath(without: ClientsView = {}): string {
		return clientsPath({
			needs: isShowingNeeds,
			care: isShowingPast ? 'past' : '',
			all: isShowingEveryone,
			mine: isShowingMine,
			owing: isShowingOwing,
			noContract: isShowingNoContract,
			doula: appliedDoula,
			due: appliedDue,
			...without
		});
	}

	const CLIENT_HUB_ROUTE = '/practices/[practiceId]/clients/[clientId]' satisfies RouteId;
	const filterKey = $derived(JSON.stringify(appliedView()));
	let loadedKey = $state('');
	let pendingFocus = $state<{ clientId?: string }>();
	let lastFilterKey: string | undefined;
	let resultLine = $state<HTMLElement>();

	afterNavigate(({ from }) => {
		isLeaving = false;
		seedDrafts();
		if (from?.route.id === CLIENT_HUB_ROUTE) {
			pendingFocus = { clientId: from.params!.clientId };
		} else if (changeApplies === 0 && lastFilterKey !== undefined && lastFilterKey !== filterKey) {
			pendingFocus = {};
		}
		lastFilterKey = filterKey;
	});

	const linkDomId = (clientId: string) => `client-link-${clientId}`;
	const rowLink = (clientId: string): HTMLElement | undefined => document.querySelector<HTMLElement>(`#${linkDomId(clientId)}`) ?? undefined;

	// Back from a Client also puts her where she was (`keepListReturn`, #2840). The pages come back
	// through `loadFirstPage`, so the place is held until that read lands and dropped if it fails.
	let heldReturn: ListReturn | undefined;
	keepListReturn({
		id: 'clients-list',
		pagesLoaded: () => pagesLoaded,
		rowOf: (to) => {
			const base = `${page.url.pathname}/`;
			return to.pathname.startsWith(base) ? to.pathname.slice(base.length).split('/', 1)[0] : undefined;
		},
		restore: (back) => {
			if (error) return;
			heldReturn = back;
			if (isLoaded && !isRefreshing && loadedKey === filterKey) void restorePlace();
		}
	});

	async function restorePlace() {
		const back = heldReturn;
		heldReturn = undefined;
		await tick();
		if (back) putListBack(back, (clientId) => rowLink(clientId));
	}

	$effect(() => {
		if (!pendingFocus || !isReady || loadedKey !== filterKey) return;
		const { clientId } = pendingFocus;
		pendingFocus = undefined;
		const link = clientId === undefined ? undefined : rowLink(clientId);
		if (link) link.focus();
		else resultLine?.focus();
	});

	// What the controls hold before Apply: seeded from the address after every navigation.
	let isAllChecked = $state(false);
	let isMineChecked = $state(false);
	let isOwingChecked = $state(false);
	let isNoContractChecked = $state(false);
	let draftName = $state('');
	let draftDue = $state('');
	let draftFrom = $state('');
	let draftTo = $state('');
	let rangeErrors = $state<ScheduleRangeErrors>({});
	let touched: string[] = [];
	function seedDrafts() {
		if (!touched.includes('all')) isAllChecked = isShowingEveryone;
		if (!touched.includes('mine')) isMineChecked = isShowingMine;
		if (!touched.includes('owes')) isOwingChecked = isShowingOwing;
		if (!touched.includes('noContract')) isNoContractChecked = isShowingNoContract;
		if (!touched.includes('name')) draftName = appliedName;
		if (!touched.includes('due')) {
			draftDue = appliedDue.from ? CHOOSE_DAYS : appliedDue.month;
			draftFrom = appliedDue.from;
			draftTo = appliedDue.to;
			rangeErrors = {};
		}
	}
	seedDrafts();
	// A page that lands once she has left for another screen is not stamped (`loadMore`).
	let isLeaving = false;
	beforeNavigate((leaving) => {
		touched = [];
		heldReturn = undefined;
		isLeaving = leaving?.to?.url.pathname !== page.url.pathname;
	});

	let nameField = $state<HTMLElement>();
	// A name typed in the moment before the page took over is in the control but not the draft.
	onMount(() => {
		const typed = nameField?.querySelector('input')?.value ?? draftName;
		if (typed !== draftName) {
			touched.push('name');
			draftName = typed;
		}
	});

	// eslint-disable-next-line unicorn/consistent-boolean-name -- mirrors the native HTMLInputElement `checked` property Checkbox's onChange wraps 1:1 (same exception Checkbox.svelte itself carries)
	const toggle = (key: string, set: (isChecked: boolean) => void) => (checked: boolean) => {
		touched.push(key);
		set(checked);
	};

	let changeApplies = 0;

	const isChoosingDays = $derived(draftDue === CHOOSE_DAYS);
	const draftDueView = $derived<ClientsDue>(isChoosingDays ? { month: '', from: draftFrom, to: draftTo } : { month: draftDue, from: '', to: '' });

	function chooseDue(value: string) {
		touched.push('due');
		if (value === CHOOSE_DAYS && !isChoosingDays) {
			const { from, to } = dueMonthDays(draftDue || thisMonth);
			draftFrom = from;
			draftTo = to;
		}
		draftDue = value;
	}

	async function go(href: string, name: string, change?: { replace: boolean }) {
		clients.abandon();
		isApplying = true;
		if (change) changeApplies += 1;
		try {
			await goto(href, { state: { clientsName: name }, ...(change && { replaceState: change.replace, reset: false }) });
		} finally {
			isApplying = false;
			if (change) changeApplies -= 1;
		}
	}

	// The form as drawn, typed name included; the pill and the Doula in the address stay unless changed.
	function applyDrawn(doula = appliedDoula, change?: { replace: boolean }) {
		return go(
			clientsPath({
				needs: isShowingNeeds,
				care: isShowingPast ? 'past' : '',
				all: isAllChecked,
				mine: isMineChecked,
				owing: isOwingChecked,
				noContract: isNoContractChecked,
				doula,
				due: draftDueView
			}),
			typedIn(nameField, draftName),
			change
		);
	}

	// jscpd:ignore-start -- the range check the Schedule runs before it applies; two screens, one rule (scheduleRangeErrors)
	async function applyFilters(event: SubmitEvent) {
		event.preventDefault();
		if (isChoosingDays) {
			const problems = scheduleRangeErrors(draftFrom, draftTo);
			if (problems.from || problems.to) {
				rangeErrors = problems;
				await tick();
				document.querySelector<HTMLInputElement>(problems.from ? 'input[name="from"]' : 'input[name="to"]')?.focus();
				return;
			}
		}
		rangeErrors = {};
		return applyDrawn();
	}
	// jscpd:ignore-end

	function chooseDoula(doula: string) {
		return applyDrawn(doula, { replace: false });
	}

	// A pill is a link, so it works with no script; with one it keeps the typed name.
	function pickPill(event: MouseEvent, href: string) {
		event.preventDefault();
		return go(href, appliedName);
	}

	const clearPath = $derived(clientsPath({ needs: isShowingNeeds, care: isShowingPast ? 'past' : '' }));

	const pills = $derived([
		{ label: 'Current', isCurrent: !isShowingNeeds && !isShowingPast, href: appliedAsPath({ needs: false, care: '' }) },
		{ label: 'Needs you', isCurrent: isShowingNeeds, href: appliedAsPath({ needs: true, care: '' }) },
		{ label: 'Past', isCurrent: isShowingPast, href: appliedAsPath({ needs: false, care: 'past' }) }
	]);

	const isDoulaPending = $derived(!isRosterLanded && appliedDoula !== '');
	const doulaOptions = $derived.by(() => {
		if (isDoulaPending) return [{ value: appliedDoula, label: '' }];
		const named = doulas.some((doula) => doula.value === appliedDoula) ? undefined : everyDoula.find((doula) => doula.value === appliedDoula);
		return [{ value: '', label: 'All Doulas' }, ...doulas, ...(named ? [named] : [])];
	});
	const thisMonth = $derived(dayIn(new Date(), practiceTimeZone()).slice(0, 7));
	const dueOptions = $derived.by(() => {
		const months = dueMonthOptions(`${thisMonth}-01`);
		const named = appliedDue.month && months.every((option) => option.value !== appliedDue.month);
		return [
			{ value: '', label: 'Any time' },
			...months,
			...(named ? [{ value: appliedDue.month, label: dueMonthName(appliedDue.month) }] : []),
			{ value: CHOOSE_DAYS, label: 'Choose days' }
		];
	});

	// What the rows on screen were asked for: they answer to the last view while a newer one loads.
	let shown = $state.raw(appliedView());
	let shownTotal = $state<number>();
	const isShownDoulaPending = $derived(!isRosterLanded && shown.doula !== '');
	const isReady = $derived(isLoaded && hasAnyClient !== undefined && !(isShownDoulaPending && clients.items.length === 0));

	const session = $derived((page.data as { session?: PracticeSession }).session);
	const runs = $derived(careRuns(clients.items));
	const timeZone = $derived(practiceTimeZone());
	// A Practice of one Doula names her on no card, unless a card still holds someone who left.
	const onlyDoulaId = $derived(data?.isDoula ? session?.staffId : (isRosterLanded ? (everyDoula[0]?.value ?? '') : undefined));
	const isOtherDoulaHeld = $derived(
		onlyDoulaId !== undefined &&
			clients.items.some((client) => (client.openEngagements ?? []).some((line) => (line.doulaIds ?? []).some((id) => id !== onlyDoulaId)))
	);
	const hasManyDoulas = $derived((data?.hasDoulaChoice ?? true) || isOtherDoulaHeld);

	const resultText = $derived.by(() => {
		const count = shownTotal !== undefined && clients.hasMore ? shownTotal : clients.items.length;
		return `${count} ${count === 1 ? 'Client' : 'Clients'}`;
	});

	const csv = new CsvDownload<typeof shown>();
	const downloadedWords = $derived(csv.wordsWhile((key) => loadedKey === filterKey && key === shown));
	const isExportDrawn = $derived(csv.isScripted && !isContractor && session !== undefined && isOwnerOrAdmin(session));
	const hasExportRows = $derived(isReady && !error && clients.items.length > 0);
	const exportCount = $derived(clients.hasMore ? shownTotal : clients.items.length);
	const exportDescription = $derived(
		exportCount === undefined
			? 'A spreadsheet of every Client this list shows.'
			: `A spreadsheet of the ${exportCount} ${exportCount === 1 ? 'Client' : 'Clients'} this list shows.`
	);
	async function downloadCsv() {
		await csv.run(
			shown,
			() =>
				requestClientsExport(apiFetchWithSession, page.params.practiceId!, {
					all: shown.showAll,
					mine: shown.showMine,
					owes: shown.showOwing,
					noContract: shown.showNoContract,
					doula: shown.doula,
					name: shown.name,
					due: shown.due,
					dueFrom: shown.dueFrom,
					dueTo: shown.dueTo,
					order: '',
					needs: shown.needs,
					care: shown.care
				}),
			clientsDownloadedWords
		);
	}

	function clientHref(client: ClientListItem): string {
		return resolve('/practices/[practiceId]/clients/[clientId]', {
			practiceId: page.params.practiceId!,
			clientId: client.clientId
		});
	}

	// Reloads page one when the view the address names changes. Keyed on the view's text, so a
	// new object with the same content (a `replaceState` rewriting the history entry) cannot
	// start a first page that throws away the pages already loaded.
	$effect(() => {
		void filterKey;
		untrack(() => void loadFirstPage(appliedView()));
	});

	let latestLoad = 0;
	async function retry() {
		void invalidate(CLIENTS_READ);
		await loadFirstPage(appliedView());
	}

	interface HeldClients {
		first: CursorPage<ClientListItem>;
		pages: number;
		total?: number;
	}

	// The writes count the rows on screen were read at; a page more is held only with rows no write has overtaken.
	let shownAtWrites = 0;
	function drawClients(view: ReturnType<typeof appliedView>, read: HeldClients, writes: number) {
		shownAtWrites = writes;
		shown = view;
		clients.reset(read.first);
		pagesLoaded = read.pages;
		loadedKey = JSON.stringify(view);
		shownTotal = read.total;
		isDoulaUnknown = false;
		isLoaded = true;
		isRefreshing = false;
		if (heldReturn) void restorePlace();
	}

	async function loadFirstPage(view: ReturnType<typeof appliedView>) {
		const thisLoad = ++latestLoad;
		const key = holdKey(`clients ${JSON.stringify(view)}`);
		const writes = writesSoFar();
		const held = untrack(() => isLoaded) ? undefined : heldRead<HeldClients>(key);
		if (held) drawClients(view, held.value, writes);
		const endRefresh = held ? beginRefresh() : undefined;
		isRefreshing = !held && untrack(() => isLoaded);
		error = '';
		try {
			const wanted = held ? held.value.pages : pagesToRestore(untrack(() => page.state.clientsPages));
			let first = await loadClients(apiFetchWithSession, page.params.practiceId!, view);
			const total = first.clientCount;
			let pages = 1;
			while (pages < wanted && first.hasMore && first.nextCursor) {
				const next = await loadClients(apiFetchWithSession, page.params.practiceId!, { ...view, cursor: first.nextCursor });
				if (thisLoad !== latestLoad) break;
				first = { items: [...first.items, ...next.items], nextCursor: next.nextCursor, hasMore: next.hasMore };
				pages += 1;
			}
			if (thisLoad !== latestLoad) {
				endRefresh?.('gone');
				return;
			}
			const read: HeldClients = { first, pages, total };
			hold(key, read, writes);
			endRefresh?.('fresh');
			if (held) {
				whenAtRest(() => {
					if (thisLoad === latestLoad) drawClients(view, read, writes);
				});
			} else {
				drawClients(view, read, writes);
			}
		} catch (error_) {
			if (thisLoad !== latestLoad) {
				endRefresh?.('gone');
				return;
			}
			if (held && !isRefusedRead(error_)) {
				endRefresh?.('failed');
				return;
			}
			endRefresh?.('gone');
			dropHeld(key);
			heldReturn = undefined;
			// A Doula id the BFF refuses as malformed can never load: say what is wrong and offer the way out.
			if (view.doula && error_ instanceof RefusalError && error_.status === 400) {
				shown = view;
				clients.reset({ items: [], hasMore: false });
				pagesLoaded = 1;
				loadedKey = JSON.stringify(view);
				shownTotal = undefined;
				isDoulaUnknown = true;
				isLoaded = true;
				isRefreshing = false;
				return;
			}
			error = LOAD_FAILED;
			isLoaded = false;
			isRefreshing = false;
		}
	}

	let pagesLoaded = 1;
	async function loadMore() {
		const before = clients.items.length;
		await clients.loadMore();
		if (clients.items.length === before) return;
		pagesLoaded += 1;
		hold(holdKey(`clients ${JSON.stringify(shown)}`), { first: clients.page, pages: pagesLoaded, total: shownTotal } satisfies HeldClients, shownAtWrites);
		if (!isLeaving) replaceState('', { clientsName: page.state.clientsName, clientsPages: pagesLoaded });
	}

	function searchHref(): string {
		return resolve('/practices/[practiceId]/clients/search', {
			practiceId: page.params.practiceId!
		});
	}

	const emptyAction = $derived.by((): EmptyStateAction | undefined => {
		if (isContractor) return { label: 'How to add Clients of your own', href: searchHref() };
		const { name, showAll, needs, care, showMine } = shown;
		const isNarrowed = shown.showMine || shown.showOwing || shown.showNoContract || shown.doula !== '' || shown.due !== '' || shown.dueFrom !== '';
		if (name) {
			if (!isNarrowed && showAll) return { label: 'Add a Client', href: searchHref() };
			return { label: `Search every Client for "${name}"`, onClick: () => void go(clientsPath({ all: true }), name) };
		}
		if (isNarrowed || needs || care) {
			return !needs && !care && showMine && isOnMineByDefault && !shown.showOwing && !shown.showNoContract && shown.doula === ''
				? undefined
				: { label: 'Show every Client', href: clientsPath({}) };
		}
		return hasAnyClient ? { label: 'Show anyone not yet in care', href: clientsPath({ all: true }) } : undefined;
	});

	const emptyMessage = $derived.by(() => {
		if (isDoulaUnknown) return UNKNOWN_DOULA;
		if (isContractor) return 'Work reaches you as an Offer, so there are no Clients here yet.';
		if (shown.name) return `No Client named "${shown.name}"`;
		if (shown.needs) return 'Nothing needs you';
		if (shown.care === 'past') return 'No past Clients';
		if (shown.showMine || shown.showOwing || shown.showNoContract || shown.doula || shown.due || shown.dueFrom) return 'No Clients match';
		if (hasAnyClient && !shown.showAll) return 'No Client is in care';
		return 'No Clients yet';
	});
</script>

{#snippet downloadControl()}
	<DownloadCsvButton isExporting={csv.isExporting} hasRows={hasExportRows} description={exportDescription} onDownload={downloadCsv} isFlush />
{/snippet}

{#snippet actions()}
	{#if hasAnyClient === undefined}
		<span class="reserve" aria-hidden="true" inert>
			<Link href={searchHref()} label="Add a Client" variant="start" />
		</span>
	{:else}
		<Link href={hasAnyClient ? searchHref() : startHref(page.params.practiceId!, 'clients')} label="Add a Client" variant="start" />
	{/if}
{/snippet}

{#snippet alsoShow()}
	<LabeledField label="Also show anyone not yet in care" orientation="inline">
		{#snippet children(control)}
			<Checkbox name="all" value="true" checked={isAllChecked} onChange={toggle('all', (value) => (isAllChecked = value))} {...control} />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet searchField()}
	<div bind:this={nameField}>
		{#if isSearchShown({ count: clients.items.length, hasNextPage: clients.hasMore, isSearching: appliedName !== '' })}
			<TextInput
				pill
				ariaLabel="Find a Client"
				type="search"
				maxlength={100}
				autocomplete="off"
				value={draftName}
				onInput={(value) => {
					touched.push('name');
					draftName = value;
				}}
			/>
		{/if}
	</div>
{/snippet}

{#snippet more()}
	<stack-l space="var(--space-related)">
		<div class="field due">
			<LabeledField label="Due" width={20}>
				{#snippet children({ id, describedBy, invalid, width })}
					<Select {id} {describedBy} {invalid} {width} name="due" options={dueOptions} value={draftDue} onChange={chooseDue} />
				{/snippet}
			</LabeledField>
		</div>
		{#if isChoosingDays}
			<DateRangeFields bind:from={draftFrom} bind:to={draftTo} fromError={rangeErrors.from} toError={rangeErrors.to} hint="Both days are included." />
		{/if}
		<LabeledField label="Who owe money" orientation="inline">
			{#snippet children(control)}
				<Checkbox name="owes" value="true" checked={isOwingChecked} onChange={toggle('owes', (value) => (isOwingChecked = value))} {...control} />
			{/snippet}
		</LabeledField>
		<LabeledField label="Active, with no Contract" orientation="inline">
			{#snippet children(control)}
				<Checkbox name="noContract" value="true" checked={isNoContractChecked} onChange={toggle('noContract', (value) => (isNoContractChecked = value))} {...control} />
			{/snippet}
		</LabeledField>
		{#if canNarrowToMine && (hasMine || isShowingMine)}
			<LabeledField label="Mine" orientation="inline">
				{#snippet children(control)}
					<Checkbox name="mine" value="true" checked={isMineChecked} onChange={toggle('mine', (value) => (isMineChecked = value))} {...control} />
				{/snippet}
			</LabeledField>
		{/if}
		{#if !isImplyingCare}
			{@render alsoShow()}
		{/if}
	</stack-l>
{/snippet}

{#snippet content()}
	<stack-l space="var(--space-group)">
		<DownloadCsvNotices refusal={csv.refusal} downloaded={downloadedWords} />
		<FilterRow
			action={clientsPath({})}
			onSubmit={applyFilters}
			label="Which Clients"
			moreCount={extrasApplied}
			isBusy={isApplying}
			clearHref={appliedName !== '' || appliedDoula !== '' || extrasApplied > 0 ? clearPath : undefined}
			onClear={(event) => pickPill(event, clearPath)}
			search={searchField}
			more={isContractor ? undefined : more}
			moreActions={isExportDrawn ? downloadControl : undefined}
		>
			<!-- eslint-disable svelte/no-restricted-html-elements -- hidden inputs carry the chosen pill when the form is submitted with no script; they are not a field -->
			{#if isShowingNeeds}<input type="hidden" name="needs" value="true" />{/if}
			{#if isShowingPast}<input type="hidden" name="care" value="past" />{/if}
			<!-- eslint-enable svelte/no-restricted-html-elements -->
			{#each pills as pill (pill.label)}
				<Link href={pill.href} label={pill.label} variant="chip" current={pill.isCurrent} onClick={(event) => pickPill(event, pill.href)} />
			{/each}
			{#if isDoulaFilterDrawn}
				<Select
					pill
					ariaLabel="Doula"
					name="doula"
					options={doulaOptions}
					value={appliedDoula}
					disabled={!isRosterLanded}
					onChange={chooseDoula}
				/>
			{/if}
		</FilterRow>

		{#if error}
			<stack-l space="var(--space-related)">
				<Notice message={error} variant="error" />
				<Button label="Try again" onClick={retry} />
			</stack-l>
		{:else if isReady}
			<p class="visually-hidden" role="status" tabindex="-1" bind:this={resultLine}>{resultText}</p>
			{#if clients.items.length === 0}
				<EmptyState message={emptyMessage} action={emptyAction} />
			{:else}
				<div class="groups" aria-busy={isBusy}>
					{#each runs as run (`${run.group}-${run.clients[0]!.clientId}`)}
						<section class="group" aria-labelledby="group-{run.clients[0]!.clientId}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							<Heading level={2} variant="section" id="group-{run.clients[0]!.clientId}" text={run.heading} />
							<ul class="cards">
								{#each run.clients as client (client.clientId)}
									{@const status = statusOf(client.attention)}
									<li>
										<ClientCard
											href={clientHref(client)}
											name={client.name}
											line={careLine(client, timeZone)}
											visit={nextVisitLine(client, timeZone)}
											doulas={hasManyDoulas ? cardDoulas(client) : []}
											{status}
											clientId={hasManyDoulas ? undefined : client.clientId}
											linkId={linkDomId(client.clientId)}
										/>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</div>
				{#if clients.loadMoreError}
					<Notice message={clients.loadMoreError} variant="error" />
				{/if}
				{#if clients.hasMore && !isBusy}
					<div class="more"><Button label="Load more" variant="secondary" loading={clients.isLoadingMore} onClick={loadMore} /></div>
				{/if}
			{/if}
		{:else}
			<Skeleton variant="row" lines={8} label="Loading Clients" />
		{/if}
	</stack-l>
{/snippet}

<ListPage title="Clients" actions={isContractor ? undefined : actions} {content} />

<style>
	@layer components {
		.reserve {
			display: contents;
			visibility: hidden;
		}

		.groups {
			display: grid;
			gap: var(--space-group);
		}

		.group {
			display: grid;
			gap: var(--space-related);
		}

		.cards {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(32 * var(--digit-width))), 1fr));
			gap: var(--space-related);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.cards > li {
			min-inline-size: 0;
		}

		.more {
			display: flex;
			justify-content: center;
		}
	}
</style>
