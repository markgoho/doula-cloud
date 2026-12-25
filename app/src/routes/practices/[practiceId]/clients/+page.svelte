<script lang="ts">
	import { page } from '#lib/appState.svelte.js';
	import { afterNavigate, beforeNavigate, goto, invalidate, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { clientsCareOf, loadClients, UNKNOWN_DOULA, type ClientListItem, type ClientsCare } from '#lib/client.js';
	import { showFilterLabel } from '#lib/emptyFilter.js';
	import { primaryLine, careLine, careRuns, cardDoulas, feeFact, nextVisitLine, owedLine, statusOf } from '#lib/clientCard.js';
	import {
		ANY_DUE,
		CHOOSE_DAYS,
		clientsDueFrom,
		dueAddressParts,
		dueErrors,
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
	import { hasSecondFactor, isOwnerOrAdmin } from '#lib/roles.js';
	import type { PracticeSession } from '../+layout.js';
	import { connectionOr, RefusalError } from '#lib/formErrors.js';
	import { keepListReturn, pagesToRestore, putListBack, type ListReturn } from '#lib/listReturn.js';
	import { onMount, tick, untrack } from 'svelte';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { startHref } from './new/intake.js';
	import UnsavedClients from './UnsavedClients.svelte';
	import type { ClientDraft } from '#lib/clientDrafts.js';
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
	import { readAgainWithSignal, signalState } from '#lib/signalState.svelte.js';
	import type { LabeledValue } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import SearchField from '#lib/components/molecules/SearchField.svelte';
	import ClientCard from '#lib/components/molecules/ClientCard.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import DoulaFilter from '#lib/components/molecules/DoulaFilter.svelte';
	import DownloadCsvButton from '#lib/components/molecules/DownloadCsvButton.svelte';
	import DownloadCsvNotices from '#lib/components/molecules/DownloadCsvNotices.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';
	import { severalOf, toggled } from '#lib/severalOf.js';
	import FilterRow from '#lib/components/molecules/FilterRow.svelte';
	import EmptyState, { type EmptyStateAction } from '#lib/components/molecules/EmptyState.svelte';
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
	// Waited for before the list draws, so it never moves down under a hand.
	let drafts = $state.raw<ClientDraft[]>();
	$effect(() => {
		const read = data?.drafts ?? Promise.resolve([]);
		let isCurrent = true;
		void read.then((items) => {
			if (isCurrent) drafts = items;
		});
		return () => {
			isCurrent = false;
		};
	});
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
	// Whether the Practice holds any Client record; for a contractor, any she is attached to.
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

	const LOAD_FAILED = "Your Clients didn't load.";
	const LOAD_MORE_FAILED = "More Clients didn't load. Try again.";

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
		loadPage: (cursor) => loadClients(apiFetchWithSession, page.params.practiceId!, { cursor, ...shown }),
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
	const appliedCare = $derived(clientsCareOf(page.url.searchParams.get('care')));
	const isShowingPast = $derived(severalOf(appliedCare).includes('past'));
	const isShowingNoWork = $derived(severalOf(appliedCare).includes('nowork'));
	let appliedDoula = $derived(page.url.searchParams.get('doula') ?? '');
	// Where a filter could match nothing in the chosen list, it is not drawn unless it is on:
	// "No care yet" holds no Engagement to owe on, hold or be due, and "Past" holds none still open.
	const isInCare = $derived(appliedCare === '');
	const isOnlyNoWork = $derived(appliedCare === 'nowork');
	const isYouOffered = $derived(canNarrowToMine && (hasMine || isShowingMine) && (!isOnlyNoWork || isShowingMine));
	// A Client's name is in no address (#1829): it rides in the history entry's state.
	let appliedName = $derived((page.state.clientsName ?? '').trim());
	let appliedDue = $derived(isContractor ? ANY_DUE : clientsDueFrom(page.url.searchParams));
	const refusedDays = $derived(dueErrors(appliedDue));
	const isDueRefused = $derived(Boolean(refusedDays.from ?? refusedDays.to));

	// The narrowing filters that are on, which "Filters" says under 43rem.
	const narrowApplied = $derived(
		[isShowingOwing, isShowingNoContract, isShowingMine || appliedDoula !== '', isDueApplied(appliedDue)].filter(Boolean).length
	);

	type ClientsView = {
		needs?: boolean;
		care?: ClientsCare;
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
			care: appliedCare,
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
			care: appliedCare,
			all: isShowingEveryone,
			mine: isShowingMine,
			owing: isShowingOwing,
			noContract: isShowingNoContract,
			doula: appliedDoula,
			due: appliedDue,
			...without
		});
	}

	const CLIENT_ROUTES: readonly unknown[] = ['/practices/[practiceId]/clients/[clientId]', '/practices/[practiceId]/engagements/[engagementId]'] satisfies RouteId[];
	const filterKey = $derived(JSON.stringify(appliedView()));
	let loadedKey = $state('');
	let pendingFocus = $state<{ opened?: string }>();
	let lastFilterKey: string | undefined;
	let resultLine = $state<HTMLElement>();

	afterNavigate(({ from }) => {
		isLeaving = false;
		seedDrafts();
		if (isDueRefused) {
			pendingFocus = undefined;
			if (changeApplies === 0) void focusDayAtFault(refusedDays);
		} else if (CLIENT_ROUTES.includes(from?.route.id)) {
			pendingFocus = { opened: from!.url.pathname };
		} else if (changeApplies === 0 && lastFilterKey !== undefined && lastFilterKey !== filterKey) {
			pendingFocus = {};
		}
		lastFilterKey = filterKey;
	});

	// A Client's page is at the address of the care it is open on, or the Client's own with none.
	function clientOpenedAt(pathname: string): string | undefined {
		const [place, id] = pathname.split('/', 5).slice(3);
		if (place === 'clients') return id;
		return clients.items.find((client) => client.openEngagements?.some((care) => care.engagementId === id))?.clientId;
	}

	const linkDomId = (clientId: string) => `client-link-${clientId}`;
	const rowLink = (clientId: string): HTMLElement | undefined => document.querySelector<HTMLElement>(`#${linkDomId(clientId)}`) ?? undefined;

	// Back from a Client also puts her where she was (`keepListReturn`, #2840). The pages come back
	// through `loadFirstPage`, so the place is held until that read lands and dropped if it fails.
	let heldReturn: ListReturn | undefined;
	let leftForClient: string | undefined;
	keepListReturn({
		id: 'clients-list',
		pagesLoaded: () => pagesLoaded,
		rowOf: (to) => {
			return clientOpenedAt(to.pathname);
		},
		restore: (back) => {
			if (error) return;
			heldReturn = back;
			leftForClient = back.rowId;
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
		const clientId = pendingFocus.opened && (clientOpenedAt(pendingFocus.opened) ?? leftForClient);
		pendingFocus = undefined;
		const link = clientId === undefined ? undefined : rowLink(clientId);
		if (link) link.focus();
		else resultLine?.focus();
	});

	// What the controls hold before Apply: seeded from the address after every navigation.
	let draftName = $state('');
	let draftDue = $state('');
	let draftFrom = $state('');
	let draftTo = $state('');
	let rangeErrors = $state<ScheduleRangeErrors>({});
	let touched: string[] = [];
	function seedDrafts() {
		if (!touched.includes('name')) draftName = appliedName;
		if (!touched.includes('due')) {
			draftDue = appliedDue.from || appliedDue.to ? CHOOSE_DAYS : appliedDue.month;
			draftFrom = appliedDue.from;
			draftTo = appliedDue.to;
			rangeErrors = refusedDays;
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

	let changeApplies = 0;

	const isChoosingDays = $derived(draftDue === CHOOSE_DAYS);
	const draftDueView = $derived<ClientsDue>(isChoosingDays ? { month: '', from: draftFrom, to: draftTo } : { month: draftDue, from: '', to: '' });

	function chooseDue(value: string) {
		touched.push('due');
		if (value === CHOOSE_DAYS) {
			if (!isChoosingDays) {
				const { from, to } = dueMonthDays(draftDue || thisMonth);
				draftFrom = from;
				draftTo = to;
			}
			draftDue = value;
			return;
		}
		draftDue = value;
		return applyDrawn(undefined, { replace: false });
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

	// The form as drawn, typed name included; the boxes in the address stay unless changed.
	function applyDrawn(doula = appliedDoula, change?: { replace: boolean }, isMine = isShowingMine) {
		return go(
			clientsPath({
				needs: isShowingNeeds,
				care: appliedCare,
				all: isShowingEveryone,
				mine: isMine,
				owing: isShowingOwing,
				noContract: isShowingNoContract,
				doula,
				due: draftDueView
			}),
			typedIn(nameField, draftName),
			change
		);
	}

	async function focusDayAtFault(problems: ScheduleRangeErrors) {
		await tick();
		document.querySelector<HTMLInputElement>(problems.from ? 'input[name="from"]' : 'input[name="to"]')?.focus();
	}

	// jscpd:ignore-start -- the range check the Schedule runs before it applies; two screens, one rule (scheduleRangeErrors)
	async function applyFilters(event: SubmitEvent) {
		event.preventDefault();
		if (isChoosingDays) {
			const problems = scheduleRangeErrors(draftFrom, draftTo);
			if (problems.from || problems.to) {
				rangeErrors = problems;
				return focusDayAtFault(problems);
			}
		}
		rangeErrors = {};
		return applyDrawn();
	}
	// jscpd:ignore-end

	let isClearedFromNothing = $state(false);
	function clearName() {
		if (appliedName === '') return;
		isClearedFromNothing = clients.items.length === 0;
		return go(appliedAsPath(), '', { replace: false });
	}

	const session = $derived((page.data as { session?: PracticeSession }).session);
	const ownId = $derived(session?.staffId ?? '');

	// A box is a link, so it works with no script; with one it keeps the typed name.
	function pickPill(event: MouseEvent, href: string) {
		event.preventDefault();
		return go(href, typedIn(nameField, draftName));
	}

	const clearPath = $derived(clientsPath({ needs: isShowingNeeds, care: appliedCare }));

	const CURRENT = 'Current';
	// Turning on a list of Clients who are not in care drops what that list could never match.
	const withCare = (care: ClientsCare): string => {
		if (care === '' || !isInCare) return appliedAsPath({ care });
		const past = { care, noContract: false, doula: '', due: ANY_DUE };
		return appliedAsPath(care === 'nowork' ? { ...past, needs: false, owing: false, mine: false } : past);
	};
	const careWith = (value: string): ClientsCare => {
		const care = toggled(severalOf(appliedCare), value);
		return clientsCareOf(care.join(','));
	};
	const boxes = $derived(
		[
			{ label: 'Needs you', isOn: isShowingNeeds, isDrawn: !isOnlyNoWork || isShowingNeeds, href: appliedAsPath({ needs: !isShowingNeeds }) },
			{ label: 'No care yet', isOn: isShowingNoWork, isDrawn: !isContractor, href: withCare(careWith('nowork')) },
			{ label: 'Past', isOn: isShowingPast, isDrawn: !isContractor, href: withCare(careWith('past')) }
		].filter((item) => item.isDrawn)
	);

	const switches = $derived(
		[
			{ label: 'Owes money', isOn: isShowingOwing, isDrawn: !isContractor && (!isOnlyNoWork || isShowingOwing), href: appliedAsPath({ owing: !isShowingOwing }) },
			{ label: 'No Contract', isOn: isShowingNoContract, isDrawn: isInCare || isShowingNoContract, href: appliedAsPath({ noContract: !isShowingNoContract }) }
		].filter((item) => item.isDrawn)
	);

	// The Doulas who hold a Client, then the one the address names where that Doula holds none.
	const doulaChoices = $derived([
		...doulas,
		...everyDoula.filter(({ value }) => severalOf(appliedDoula).includes(value) && doulas.every((doula) => doula.value !== value))
	]);
	const thisMonth = $derived(dayIn(new Date(), practiceTimeZone()).slice(0, 7));
	const dueOptions = $derived.by(() => {
		const months = dueMonthOptions(`${thisMonth}-01`).map((option) => ({ ...option, label: `Due ${option.label}` }));
		const named = appliedDue.month && months.every((option) => option.value !== appliedDue.month);
		return [
			{ value: '', label: 'Due any time' },
			...months,
			...(named ? [{ value: appliedDue.month, label: `Due ${dueMonthName(appliedDue.month)}` }] : []),
			{ value: CHOOSE_DAYS, label: 'Due on chosen days' }
		];
	});

	// What the rows on screen were asked for: they answer to the last view while a newer one loads.
	let shown = $state.raw(appliedView());
	let shownTotal = $state<number>();
	// The matches of the typed name the rows on screen leave out.
	let shownHidden = $state(0);
	const isShownDoulaPending = $derived(!isRosterLanded && shown.doula !== '');
	const isReady = $derived(isLoaded && drafts !== undefined && (clients.items.length > 0 || (hasAnyClient !== undefined && !isShownDoulaPending)));

	const runs = $derived(careRuns(clients.items));
	const timeZone = $derived(practiceTimeZone());
	// A Practice of one Doula names her on no card, unless a card still holds someone who left.
	const onlyDoulaId = $derived(data?.isDoula ? session?.staffId : (isRosterLanded ? (everyDoula[0]?.value ?? '') : undefined));
	const isOtherDoulaHeld = $derived(
		onlyDoulaId !== undefined &&
			clients.items.some((client) => (client.openEngagements ?? []).some((line) => (line.doulaIds ?? []).some((id) => id !== onlyDoulaId)))
	);
	const hasManyDoulas = $derived((data?.hasDoulaChoice ?? true) || isOtherDoulaHeld);

	// The box already names a list that is all one care group, so no heading repeats it.
	const isOneList = $derived(severalOf(shown.care).length === 1);
	const listName = $derived(shown.care === 'past' ? 'Past Clients' : 'Clients with no care yet');

	const resultText = $derived.by(() => {
		const count = shownTotal !== undefined && clients.hasMore ? shownTotal : clients.items.length;
		const words = `${count} ${count === 1 ? 'Client' : 'Clients'}`;
		return signalState.savedAt === undefined ? words : `${words} on this device`;
	});

	const csv = new CsvDownload<typeof shown>();
	const downloadedWords = $derived(csv.wordsWhile((key) => loadedKey === filterKey && key === shown));
	const isExportDrawn = $derived(csv.isScripted && !isContractor && session !== undefined && isOwnerOrAdmin(session));
	const exportCount = $derived(clients.hasMore ? shownTotal : clients.items.length);
	const exportDescription = $derived(
		exportCount === undefined
			? 'A spreadsheet of every Client this list shows.'
			: `A spreadsheet of the ${exportCount} ${exportCount === 1 ? 'Client' : 'Clients'} this list shows.`
	);
	let isFactorAsked = $state(false);
	async function downloadCsv() {
		if (session !== undefined && !hasSecondFactor(session)) {
			isFactorAsked = true;
			return;
		}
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
		const practiceId = page.params.practiceId!;
		const care = primaryLine(client.openEngagements ?? []);
		return care
			? resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: care.engagementId })
			: resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: client.clientId });
	}

	// Reloads page one when the view the address names changes. Keyed on the view's text, so a
	// new object with the same content (a `replaceState` rewriting the history entry) cannot
	// start a first page that throws away the pages already loaded.
	$effect(() => {
		void filterKey;
		untrack(() => {
			if (isDueRefused) dropList();
			else void loadFirstPage(appliedView());
		});
	});

	let latestLoad = 0;
	function dropList() {
		latestLoad += 1;
		error = '';
		isLoaded = false;
		isRefreshing = false;
	}

	async function retry() {
		void invalidate(CLIENTS_READ);
		await loadFirstPage(appliedView());
	}

	interface HeldClients {
		first: CursorPage<ClientListItem>;
		pages: number;
		total?: number;
		hidden: number;
	}

	type View = ReturnType<typeof appliedView>;

	function isEveryClient({ showAll, showMine, showOwing, showNoContract, doula, due, dueFrom, dueTo, needs, care }: View): boolean {
		return showAll && !showMine && !showOwing && !showNoContract && !needs && !doula && !due && !dueFrom && !dueTo && !care;
	}

	async function everyMatch(view: View): Promise<number> {
		if (!view.name || isEveryClient(view)) return 0;
		const every = await loadClients(apiFetchWithSession, page.params.practiceId!, { name: view.name, showAll: true });
		return every.clientCount ?? 0;
	}

	function searchEveryClient(name: string) {
		return go(clientsPath({ all: true }), name);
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
		shownHidden = read.hidden;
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
			const [opening, every] = await Promise.all([loadClients(apiFetchWithSession, page.params.practiceId!, view), everyMatch(view)]);
			let first = opening;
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
			const read: HeldClients = { first, pages, total, hidden: Math.max(0, every - (total ?? 0)) };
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
				shownHidden = 0;
				isDoulaUnknown = true;
				isLoaded = true;
				isRefreshing = false;
				return;
			}
			error = connectionOr(error_, LOAD_FAILED);
			isLoaded = false;
			isRefreshing = false;
		} finally {
			readAgainWithSignal(clients, () => void loadFirstPage(appliedView()));
		}
	}

	let pagesLoaded = 1;
	async function loadMore() {
		const before = clients.items.length;
		await clients.loadMore();
		if (clients.items.length === before) return;
		pagesLoaded += 1;
		hold(holdKey(`clients ${JSON.stringify(shown)}`), { first: clients.page, pages: pagesLoaded, total: shownTotal, hidden: shownHidden } satisfies HeldClients, shownAtWrites);
		if (!isLeaving) replaceState('', { clientsName: page.state.clientsName, clientsPages: pagesLoaded });
	}

	function addHref(): string {
		return startHref(page.params.practiceId!, 'clients');
	}

	const emptyAction = $derived.by((): EmptyStateAction | undefined => {
		const { name, showAll, needs, care, showMine } = shown;
		if (name) {
			if (shownHidden > 0) return { label: 'Search every Client', onClick: () => void searchEveryClient(name) };
			return isContractor
				? { label: showFilterLabel(CURRENT, 'Clients'), href: clientsPath({}) }
				: { label: 'Add a Client', href: addHref() };
		}
		const isNarrowed = shown.showMine || shown.showOwing || shown.showNoContract || shown.doula !== '' || shown.due !== '' || shown.dueFrom !== '';
		if (isNarrowed || needs || care) {
			return !needs && !care && showMine && isOnMineByDefault && !shown.showOwing && !shown.showNoContract && shown.doula === ''
				? undefined
				: { label: showFilterLabel(CURRENT, 'Clients'), href: clientsPath({}) };
		}
		if (isContractor) {
			return { label: 'How to add Clients of your own', href: addHref() };
		}
		return hasAnyClient ? { label: 'Show Clients with no care yet', href: clientsPath({ care: 'nowork' }) } : undefined;
	});

	const emptyMessage = $derived.by(() => {
		if (isDoulaUnknown) return UNKNOWN_DOULA;
		if (shown.name) return shownHidden > 0 ? `No Client named "${shown.name}" in this list` : `No Client named "${shown.name}"`;
		if (shown.needs) return 'Nothing needs you';
		if (shown.care === 'past') return 'No past Clients';
		if (shown.care === 'nowork') return 'Every Client has care';
		if (shown.care || shown.showMine || shown.showOwing || shown.showNoContract || shown.doula || shown.due || shown.dueFrom) return 'No Clients match';
		if (hasAnyClient && !shown.showAll) return 'No Client is in care';
		return isContractor ? 'Work reaches you as an Offer, so there are no Clients here yet.' : 'No Clients yet';
	});
</script>

{#snippet actions()}
	<Link href={addHref()} label="Add a Client" variant="start" />
{/snippet}

{#snippet searchField()}
	{#if isSearchShown({ count: clients.items.length, hasNextPage: clients.hasMore, isSearching: appliedName !== '' || shown.name !== '' || draftName !== '' })}
		<div bind:this={nameField}>
			<SearchField
				label="Find a Client by name"
				size="page"
				value={draftName}
				onSubmit={applyFilters}
				onInput={(value) => {
					touched.push('name');
					isClearedFromNothing = false;
					draftName = value;
				}}
				onClear={clearName}
				result={isClearedFromNothing && !isBusy && clients.items.length > 0 ? resultText : ''}
			/>
		</div>
	{/if}
{/snippet}

{#snippet boxed(items: { label: string; isOn: boolean; href: string }[])}
	{#each items as item (item.label)}
		<Link href={item.href} label={item.label} variant="box" pressed={item.isOn} onClick={(event) => pickPill(event, item.href)} />
	{/each}
{/snippet}

{#snippet narrowing()}
	{@render boxed(switches)}
	{#if session}
		<DoulaFilter
			{session}
			doulas={doulaChoices}
			{isRosterLanded}
			narrowing={{ isMine: isShowingMine, doula: appliedDoula }}
			canPickMatch={isInCare}
			{isYouOffered}
			hrefOf={({ isMine, doula }) => appliedAsPath({ mine: isMine, doula })}
			onChoose={({ isMine, doula }) => void applyDrawn(doula, { replace: false }, isMine)}
		/>
	{/if}
	{#if isInCare || isDueApplied(appliedDue)}
		<Select pill ariaLabel="Due" name="due" options={dueOptions} value={draftDue} onChange={chooseDue} />
	{/if}
{/snippet}

{#snippet typedDays()}
	<DateRangeFields bind:from={draftFrom} bind:to={draftTo} fromError={rangeErrors.from} toError={rangeErrors.to} hint="Both days are included." />
{/snippet}

{#snippet content()}
	<stack-l space="var(--space-group)">
		<UnsavedClients practiceId={page.params.practiceId ?? ''} drafts={drafts ?? []} {timeZone} />
		<DownloadCsvNotices refusal={csv.refusal} downloaded={downloadedWords} />
		<stack-l space="var(--space-related)">
			{@render searchField()}
			<!-- A contractor comes off a Client's care when it ends, so neither list could hold anyone. -->
			<FilterRow
				action={clientsPath({})}
				onSubmit={applyFilters}
				label="Which Clients"
				narrowCount={narrowApplied}
				isBusy={isApplying}
				clearHref={appliedName !== '' || appliedDoula !== '' || narrowApplied > 0 ? clearPath : undefined}
				onClear={(event) => pickPill(event, clearPath)}
				narrow={isContractor ? undefined : narrowing}
				typed={isChoosingDays && !isContractor ? typedDays : undefined}
			>
				{@render boxed(boxes)}
			</FilterRow>
		</stack-l>

		{#if error}
			<stack-l space="var(--space-related)">
				<Notice message={error} variant="error" />
				<Button label="Try again" onClick={retry} />
			</stack-l>
		{:else if isReady}
			{#if clients.items.length === 0}
				<div role="status" tabindex="-1" bind:this={resultLine}><EmptyState message={emptyMessage} action={emptyAction} /></div>
			{:else}
				<div class="count">
					<p role="status" tabindex="-1" bind:this={resultLine}>{resultText}</p>
					{#if isExportDrawn}<DownloadCsvButton isExporting={csv.isExporting} description={exportDescription} onDownload={downloadCsv} isFlush />{/if}
					{#if shownHidden > 0}
						<Link
							href={clientsPath({ all: true })}
							label={'Show ' + shownHidden + ' more named "' + shown.name + '"'}
							onClick={(event) => {
								event.preventDefault();
								return searchEveryClient(shown.name);
							}}
						/>
					{/if}
				</div>
				{#if isFactorAsked}
					<SecondFactorNeeded message="You need two-factor authentication before you can download your Clients." returnTo={page.url.pathname} isFocusedOnAppear />
				{/if}
				<div class="groups" aria-busy={isBusy}>
					{#each runs as run (`${run.group}-${run.clients[0].clientId}`)}
						<section class="group" aria-labelledby={isOneList ? undefined : `group-${run.clients[0].clientId}`} aria-label={isOneList ? listName : undefined}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							{#if !isOneList}
								<Heading level={2} variant="section" id="group-{run.clients[0].clientId}" text={run.heading} />
							{/if}
							<ul class="cards">
								{#each run.clients as client (client.clientId)}
									{@const status = statusOf(client.attention)}
									{@const fee = feeFact(client)}
									<li>
										<ClientCard
											href={clientHref(client)}
											name={client.name}
											line={careLine(client, timeZone)}
											visit={nextVisitLine(client, timeZone)}
											owed={owedLine(client)}
											facts={fee ? [fee] : []}
											doulas={hasManyDoulas ? cardDoulas(client, ownId) : []}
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
		{:else if !isDueRefused}
			<Skeleton variant="row" lines={8} label="Loading Clients" />
		{/if}
	</stack-l>
{/snippet}

<ListPage title="Clients" actions={isContractor ? undefined : actions} {content} />

<style>
	@layer components {
		.count {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
			margin-block: calc(-1 * var(--space-related));
		}

		.count > p {
			margin: 0;
			color: var(--color-on-surface-variant);
		}

		.count > p:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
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
