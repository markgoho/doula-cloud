<script lang="ts">
	/*
	 * The Practice-wide schedule (#263). Before it, "who is covering whom,
	 * and when" had no surface at all: a Staff member opened one
	 * Engagement page per Client and held the answer in her head.
	 *
	 * The Clients list's and the Invoices list's sibling (#2747): `ListPage`
	 * for the frame, `FilterBar` for the narrowing and its applied tags,
	 * `DataTable` for the book. The narrowing is `FilterBar`'s real
	 * `<form method="get">`; `applyFilters` upgrades it to a client-side
	 * navigation rather than replacing it (Rule of Least Power), and the
	 * address is the state.
	 */
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick, untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatScheduledVisit } from '#lib/dates.js';
	import { visitDoulaText, visitTypeLabel } from '#lib/engagementDetail.js';
	import { keepListReturn, tallyListReturns } from '#lib/listReturn.js';
	import { THIS_WEEK, rangeHold } from '#lib/dayRange.js';
	import { focusResultAfterChange } from '#lib/listFocus.svelte.js';
	import type { ColumnOrder } from '#lib/headingOrder.js';
	import { typedIn } from '#lib/typedIn.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { canNarrowToMine, hasDoulaChoice, isDoula, isOwnerOrAdmin } from '#lib/roles.js';
	import { readerTimeZone, zoneNote as zoneNoteOf } from '#lib/zonedTime.js';
	import {
		DEFAULT_SCHEDULE_DAYS,
		SHORT_SCHEDULE_DAYS,
		isScheduleNarrowed,
		loadPracticeSchedule,
		resolveScheduleRead,
		scheduleSearchNextStep,
		scheduleDaysOf,
		scheduleDaysTag,
		scheduleDaysWords,
		scheduleStep,
		scheduleChoiceOfPreset,
		schedulePresetOfChoice,
		scheduleDayGroup,
		scheduleEmptyNextStep,
		scheduleHref,
		scheduleRangeErrors,
		scheduleResultRuler,
		scheduleResultSummary,
		scheduleViewFromParameters,
		LATEST_ORDER,
		SCHEDULE_ORDER_OPTIONS,
		SCHEDULE_TYPE_OPTIONS,
		type ScheduleOrder,
		type ScheduleType,
		withDefaultDays,
		type ScheduleDaysChoice,
		type ScheduledVisit,
		type ScheduleRangeErrors,
		type ScheduleView
	} from '#lib/visitSchedule.js';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import type { EmptyStateAction } from '#lib/components/molecules/EmptyState.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import FilterBar from '#lib/components/molecules/FilterBar.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import ShowOnly from '#lib/components/molecules/ShowOnly.svelte';
	import VisitDoula from '#lib/components/molecules/VisitDoula.svelte';
	import VisitWhen from '#lib/components/molecules/VisitWhen.svelte';
	import DataTable, { type DataTableView } from '#lib/components/organisms/DataTable.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { rowLinkLabeler } from '#lib/rowLinkLabel.js';
	import type { PracticeSession } from '../+layout.js';
	import type { SchedulePageData } from './+page.js';

	/*
	 * `data` is the read once it lands (#2255). Until then the screen draws
	 * what the URL and the session already say -- the filter bar -- and a
	 * row skeleton where the rows will land.
	 */
	let {
		data,
		isReading = false,
		hasReadFailed = false,
		onRetry = async () => {}
	}: {
		data?: SchedulePageData;
		// The page's read is running, so `data` is still the one before it.
		isReading?: boolean;
		// The page's read failed in a way that may work a second time
		// (`+page.svelte`); `onRetry` runs it again.
		hasReadFailed?: boolean;
		onRetry?: () => Promise<void>;
	} = $props();

	// What a person reads when a read fails: no status code and no server
	// text, and that nothing is lost (T8, as on the Clients and Invoices lists).
	const LOAD_FAILED = 'Your schedule did not load.';
	const SEARCH_FAILED = 'Your search did not run.';
	const LOAD_MORE_FAILED = 'More Visits did not load. Try again.';
	const RESULT_ID = 'schedule-result';
	const ANY_DOULA = 'Any Doula';
	const NEEDS_DOULA = 'Doula no longer on this work';
	const UNKNOWN_DOULA = 'that Doula';

	// jscpd:ignore-start -- the lines a Practice-wide list opens with: its own path, and the session's zone and role, each read through its own route's typed `resolve` and `page`
	const practiceId = $derived(page.params.practiceId!);
	const basePath = $derived(resolve('/practices/[practiceId]/schedule', { practiceId: page.params.practiceId! }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	// The Practice's own zone (ADR-0036): every day and time on this screen is read in it, never the reader's.
	const timeZone = $derived(session.timezone);
	const canMine = $derived(canNarrowToMine(session));
	// jscpd:ignore-end
	// The picker's gate is the roster read's (`+page.ts`), so it holds its
	// place before the Doulas land.
	const isDoulaPickerOffered = $derived(isOwnerOrAdmin(session));
	const view = $derived(
		scheduleViewFromParameters(
			page.url.searchParams,
			canMine,
			isDoulaPickerOffered ? undefined : { staffId: session.staffId }
		)
	);
	const isDoulaFilterDrawn = $derived(isDoulaPickerOffered && (hasDoulaChoice(session) || view.doula !== ''));
	/*
	 * #2870: the typed Client name is in no URL (#1829). It rides in the
	 * history entry's state (`goto(url, { state })`), as the Invoices list's
	 * search does: Back and Forward restore it, a reload drops it. `load` never
	 * sees history state, so a searched read is this screen's own, a POST with
	 * the search in its body, and a read key that includes the search is what
	 * the busy state, the focus and the way back to a row all compare.
	 */
	const appliedSearch = $derived((page.state.scheduleSearch ?? '').trim());
	const viewKey = (of: ScheduleView, search = '') => `${scheduleHref('', of)}\n${search}`;
	const wantedKey = $derived(viewKey(view, appliedSearch));

	/*
	 * The read the rows on screen came from: the page's own while no search
	 * is applied, this screen's own once one is. While a newer narrowing loads
	 * the rows still answer to the last one, so the result line and the empty
	 * state never describe rows that are not there.
	 */
	let read = $state.raw<SchedulePageData | undefined>(untrack(() => (appliedSearch === '' ? data : undefined)));
	const readKeyOf = (landed: SchedulePageData) => viewKey(landed.view, landed.filters.search ?? '');
	// The roster is the page's, whichever read the rows came from.
	const roster = $derived(data ?? read);
	$effect(() => {
		const landed = data;
		if (!landed || appliedSearch !== '') return;
		untrack(() => (read = landed));
	});

	let latestSearch = 0;
	let isSearching = $state(false);
	// The searched read that failed, so the list is not left marked busy.
	let failedKey = $state<string>();
	$effect(() => {
		// Any read still running is abandoned, a search removed as well as a new one asked.
		if (appliedSearch === '') {
			latestSearch += 1;
			untrack(() => (isSearching = false));
			return;
		}
		const thisSearch = ++latestSearch;
		const key = wantedKey;
		untrack(() => void readSearch(key, thisSearch));
	});
	async function readSearch(key: string, thisSearch: number) {
		const asked = new Date();
		const asking = view;
		const resolved = resolveScheduleRead(asking, timeZone, session.staffId, asked, appliedSearch);
		isSearching = true;
		failedKey = undefined;
		try {
			const first = resolved.isReadable
				? await loadPracticeSchedule(apiFetchWithSession, practiceId, resolved.filters)
				: { items: [], hasMore: false };
			if (thisSearch === latestSearch) {
				read = {
					page: first,
					view: asking,
					filters: resolved.filters,
					now: asked,
					rangeErrors: resolved.errors,
					doulas: roster?.doulas ?? [],
					isRosterUnavailable: roster?.isRosterUnavailable ?? false
				};
			}
		} catch {
			if (thisSearch === latestSearch) {
				failedKey = key;
				returns.held = undefined;
			}
		} finally {
			if (thisSearch === latestSearch) isSearching = false;
		}
	}
	const isReadPending = $derived(appliedSearch === '' ? isReading : isSearching);
	const hasSearchFailed = $derived(failedKey === wantedKey && (read === undefined || readKeyOf(read) !== wantedKey));
	// The page's own read stands for the list only while no search is applied.
	const readFailure = $derived(
		hasReadFailed && appliedSearch === '' ? LOAD_FAILED : (hasSearchFailed ? SEARCH_FAILED : '')
	);

	/*
	 * The instant "Today" is read from: the landed read's own, so a heading and
	 * the days cannot disagree, and a fresh one when the tab comes back to the
	 * front, so a heading left open past midnight does not keep saying Today.
	 */
	let now = $state(untrack(() => read?.now) ?? new Date());
	function refreshNow() {
		if (document.visibilityState === 'visible') now = new Date();
	}

	const doulas = $derived(roster?.doulas ?? []);
	const doulaNameOf = (id: string) => doulas.find((doula) => doula.value === id)?.label ?? UNKNOWN_DOULA;

	/*
	 * Grows from the landed read's first page. `loadPage` reads the landed
	 * read's own filters, so "Load more" continues the narrowing its rows
	 * came from.
	 */
	const schedule = new PaginatedList<ScheduledVisit>({
		first: untrack(() => read?.page) ?? { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadPracticeSchedule(apiFetchWithSession, page.params.practiceId!, read!.filters, cursor);
			} catch {
				throw new Error(LOAD_MORE_FAILED);
			}
		},
		failureMessage: LOAD_MORE_FAILED
	});

	/*
	 * Leaving this entry keeps how many pages were open, how far down she
	 * was and the Visit she left for (`keepListReturn`); Back reads as many
	 * pages again under the same narrowing, then puts her where she was,
	 * with focus on that row. The place is held until the read for this
	 * entry lands, and any move before it lands drops it.
	 */
	const returns = tallyListReturns(schedule, rowLink);
	keepListReturn({
		id: 'schedule-list',
		pagesLoaded: () => returns.pagesLoaded,
		rowOf: (to) => (to.hash.startsWith('#visit-') ? to.hash.slice('#visit-'.length) : undefined),
		restore: (back) => {
			if (readFailure) return;
			returns.held = back;
			if (!isReadPending && read && readKeyOf(read) === wantedKey) void returns.restore(back);
		}
	});
	beforeNavigate(returns.leave);

	const rowDomId = (visitId: string, of: DataTableView) => `schedule-row-${visitId}-${of}`;

	// Both trees are in the DOM (DataTable's #666); the displayed one wins.
	function rowLink(visitId: string): HTMLElement | undefined {
		return (
			(['table', 'record'] as const)
				.map((of) => document.querySelector<HTMLElement>(`#${rowDomId(visitId, of)} a`))
				.find((link) => link?.checkVisibility()) ?? undefined
		);
	}

	/*
	 * A narrowing change is a navigation, so `load` runs again and hands
	 * this component a fresh first page. `PaginatedList` owns its own
	 * items, so without this it would keep the previous narrowing's rows.
	 * `reset` abandons anything in flight at the same time.
	 */
	$effect(() => {
		if (hasReadFailed) returns.held = undefined;
	});
	$effect(() => {
		const landed = read;
		if (!landed) return;
		untrack(() => {
			schedule.reset(landed.page);
			now = landed.now;
			returns.pagesLoaded = 1;
			if (returns.held) void returns.restore(returns.held);
		});
	});

	/*
	 * What the controls hold before Apply, put back in step with the address
	 * after every navigation. "Choose days" opens the From and To fields; a
	 * range the address names that is not one is said in place, beside them.
	 */
	let draftChoice = $state<ScheduleDaysChoice>('30');
	let fromValue = $state('');
	let toValue = $state('');
	let isMineChecked = $state(false);
	let isNeedsDoulaChecked = $state(false);
	let draftDoula = $state('');
	let draftType = $state<ScheduleType>('');
	let draftOrder = $state<ScheduleOrder>('');
	let rangeErrors = $state<ScheduleRangeErrors>({});
	let draftSearch = $state('');
	let searchField = $state<HTMLElement>();
	// A field typed in since the navigation began is hers: the seed leaves it.
	let isSearchTouched = false;

	// The key of the days a step landed on: the fields stay shut for them, so the bar does not move.
	let steppedKey: string | undefined;
	let isStepped = $state(false);

	function seedDrafts() {
		if (!isSearchTouched) draftSearch = appliedSearch;
		isStepped = view.chosen !== undefined && (isStepped || steppedKey === wantedKey);
		steppedKey = undefined;
		draftChoice = view.chosen ? 'choose' : scheduleChoiceOfPreset(view.preset);
		const shown = view.chosen ?? scheduleDaysOf(view, timeZone, now).days!;
		fromValue = shown.from;
		toValue = shown.to;
		isMineChecked = view.isMine;
		isNeedsDoulaChecked = view.needsDoula;
		draftDoula = view.doula;
		draftType = view.type;
		draftOrder = view.order;
		rangeErrors = view.chosen ? scheduleRangeErrors(view.chosen.from, view.chosen.to) : {};
	}
	seedDrafts();
	let filterBar = $state<{ focusStatus: () => void }>();
	beforeNavigate(() => {
		isSearchTouched = false;
	});
	focusResultAfterChange({
		seed: seedDrafts,
		wantedKey: () => wantedKey,
		isLanded: () => read !== undefined && readKeyOf(read) === wantedKey,
		isOwnChange: () => changeApplies > 0,
		focus: () => filterBar?.focusStatus()
	});

	// Picking "Choose days" starts its fields on the days the choice before it showed.
	function chooseDays(choice: ScheduleDaysChoice) {
		isStepped = false;
		if (choice === 'choose' && draftChoice !== 'choose') {
			const shown = scheduleDaysOf(
				{ ...view, chosen: undefined, preset: schedulePresetOfChoice(draftChoice) },
				timeZone,
				now
			).days!;
			fromValue = shown.from;
			toValue = shown.to;
		}
		draftChoice = choice;
	}

	const draftView = $derived<ScheduleView>({
		preset: schedulePresetOfChoice(draftChoice),
		chosen: draftChoice === 'choose' ? { from: fromValue, to: toValue } : undefined,
		isMine: canMine && isMineChecked,
		doula: draftDoula,
		needsDoula: isDoulaPickerOffered && isNeedsDoulaChecked,
		type: draftType,
		order: draftOrder
	});

	const isChoosingDays = $derived(draftChoice === 'choose' && !isStepped);

	let isApplying = $state(false);
	// Moves a change of control began and has not finished: the list lands without taking focus from the control.
	let changeApplies = 0;
	// A move to another narrowing: a page already being added is abandoned,
	// so it never lands in the new list, and Apply answers the press at once.
	async function show(href: string, search: string, change?: { replace: boolean }) {
		schedule.abandon();
		isApplying = true;
		if (change) changeApplies += 1;
		try {
			await goto(href, {
				state: { scheduleSearch: search },
				...(change && { replaceState: change.replace, reset: false })
			});
		} finally {
			isApplying = false;
			if (change) changeApplies -= 1;
		}
	}

	// A box, a radio or a select applies the bar as drawn; "Choose days" alone only opens its fields.
	function applyOnChange({ replace, changed }: { replace: boolean; changed: readonly string[] }) {
		const hold = rangeHold(draftChoice === 'choose', changed, () => scheduleRangeErrors(fromValue, toValue));
		if (hold) {
			if (hold.errors) rangeErrors = hold.errors;
			return false;
		}
		rangeErrors = {};
		void show(scheduleHref(basePath, draftView), typedIn(searchField, draftSearch), { replace });
		return true;
	}

	const sortOrders: readonly ColumnOrder[] = [
		{ order: '', column: 'When', direction: 'ascending' },
		{ order: LATEST_ORDER, column: 'When', direction: 'descending' }
	];

	// A heading's press is the Order select's pick: the bar as drawn, with the order it asks for.
	function sortBy(order: string) {
		draftOrder = order as ScheduleOrder;
		applyOnChange({ replace: false, changed: ['order'] });
	}

	async function applyFilters(event: SubmitEvent) {
		event.preventDefault();
		if (draftChoice === 'choose') {
			const problems = scheduleRangeErrors(fromValue, toValue);
			if (problems.from || problems.to) {
				rangeErrors = problems;
				await tick();
				document.querySelector<HTMLInputElement>(problems.from ? 'input[name="from"]' : 'input[name="to"]')?.focus();
				return;
			}
		}
		rangeErrors = {};
		await show(scheduleHref(basePath, draftView), typedIn(searchField, draftSearch));
	}

	/*
	 * The GOV.UK "selected filters": one removable tag for each narrowing
	 * the address names, each a link to the list minus that one. The default
	 * days draw no tag; "Clear filters" goes to the bare path.
	 */
	// The search is in no address, so a tag hands it on in the history entry's state, or an empty one when it is the search's own.
	type AppliedTag = { text: string; href: string; search: string };
	const appliedTags = $derived.by(() => {
		const tags: AppliedTag[] = [];
		const search = appliedSearch;
		const without = (change: Partial<ScheduleView>) => scheduleHref(basePath, { ...view, ...change });
		if (view.chosen) {
			const days = scheduleDaysOf(view, timeZone, now).days;
			if (days) tags.push({ text: scheduleDaysTag(days, timeZone, now), href: scheduleHref(basePath, withDefaultDays(view)), search });
		} else if (view.preset !== DEFAULT_SCHEDULE_DAYS) {
			tags.push({ text: view.preset === THIS_WEEK ? 'This week' : `Next ${view.preset} days`, href: scheduleHref(basePath, withDefaultDays(view)), search });
		}
		if (view.isMine) tags.push({ text: 'Mine', href: without({ isMine: false }), search });
		if (view.needsDoula) tags.push({ text: NEEDS_DOULA, href: without({ needsDoula: false }), search });
		if (search) tags.push({ text: `Client: ${search}`, href: scheduleHref(basePath, view), search: '' });
		if (read && view.doula) tags.push({ text: `Doula: ${doulaNameOf(view.doula)}`, href: without({ doula: '' }), search });
		if (view.type) tags.push({ text: `Type: ${visitTypeLabel(view.type)}`, href: without({ type: '' }), search });
		return tags;
	});

	// The days one step each way from the ones the rows show; the search is in no address, so a step hands it on in state.
	const earlier = $derived(scheduleStep(view, -1, timeZone, now));
	const later = $derived(scheduleStep(view, 1, timeZone, now));
	function step(event: MouseEvent, to: ScheduleView) {
		event.preventDefault();
		steppedKey = isChoosingDays ? undefined : viewKey(to, appliedSearch);
		void show(scheduleHref(basePath, to), appliedSearch);
	}

	function removeTag(event: MouseEvent, tag: AppliedTag) {
		event.preventDefault();
		void show(tag.href, tag.search);
	}

	/*
	 * What the rows on screen were read under. While a newer narrowing loads
	 * they still answer to the last one, so the result line and the empty
	 * state never describe rows that are not there.
	 */
	const resultSummary = $derived.by(() => {
		if (!read || read.rangeErrors) return '';
		const shown = read.view;
		const isMine = shown.isMine;
		const isPicked = shown.doula !== '' && !(isMine && shown.doula === session.staffId);
		return scheduleResultSummary(
			schedule.items.length,
			schedule.hasMore,
			read.filters,
			timeZone,
			{
				isMine,
				doulaName: isPicked ? doulaNameOf(shown.doula) : undefined,
				order: shown.order,
				search: read.filters.search,
				needsDoula: shown.needsDoula,
				type: shown.type,
				waitingCount: read.page.offEngagementCount
			},
			now,
			read.page.visitCount
		);
	});
	const resultRuler = $derived(
		scheduleResultRuler(doulas.map((doula) => doula.label).toSorted((a, b) => b.length - a.length)[0] ?? '')
	);
	// Said once, under the result line, only to a reader whose own zone reads these times differently.
	const zoneNote = $derived(schedule.items.length > 0 ? zoneNoteOf(timeZone, readerTimeZone(), now) : undefined);
	const isBusy = $derived(isApplying || (read !== undefined && readKeyOf(read) !== wantedKey && readFailure === ''));
	const isEmpty = $derived(read !== undefined && !read.rangeErrors && schedule.items.length === 0);

	// H10: the way on from an empty result, by what narrowed it. A search that found nothing is looked for a year ahead first.
	const emptyAction = $derived.by((): EmptyStateAction | undefined => {
		if (!read) return undefined;
		const search = read.filters.search ?? '';
		const step =
			(search ? scheduleSearchNextStep(read.view, search, timeZone, now) : undefined) ?? scheduleEmptyNextStep(read.view);
		if (!step) return undefined;
		const href = scheduleHref(basePath, step.view);
		return search ? { label: step.label, onClick: () => void show(href, search) } : { label: step.label, href };
	});

	// "Try again" runs the read that failed, under the same narrowing.
	const tryAgain = () => (appliedSearch === '' ? onRetry() : readSearch(wantedKey, ++latestSearch));

	// The roster has not landed and the address names a Doula: the select holds her id, with no name to claim.
	const isDoulaPending = $derived(!read && readFailure === '' && view.doula !== '');
	const doulaOptions = $derived(isDoulaPending ? [{ value: view.doula, label: '' }] : [{ value: '', label: ANY_DOULA }, ...doulas]);
	const DAYS_OPTIONS: readonly { value: ScheduleDaysChoice; label: string }[] = [
		{ value: '7', label: `Next ${SHORT_SCHEDULE_DAYS} days` },
		{ value: 'week', label: 'This week' },
		{ value: '30', label: `Next ${DEFAULT_SCHEDULE_DAYS} days` },
		{ value: 'choose', label: 'Choose days' }
	];

	/*
	 * Client first, because `DataTable` puts the row's link on its first
	 * column and only there: a link named "Sep 12, 2026, 10:30am" says
	 * nothing about where it goes, and every other Practice-wide list in
	 * the product already puts the way in on the Client's name. The `When`
	 * stays a real `<time datetime>` carrying the exact instant underneath
	 * the words (ADR-0022). The list's ORDER is still the Visit's instant,
	 * which is what #263 asks for; that is the endpoint's `ORDER BY`, not a
	 * column position.
	 */
	const onlyDoulaId = $derived(isDoula(session) ? session.staffId : (doulas.length === 1 ? doulas[0].value : undefined));
	const isDoulaColumnDrawn = $derived(
		hasDoulaChoice(session) ||
			schedule.items.some((visit) => visit.isOffEngagement || visit.staffId !== onlyDoulaId)
	);
	const columns = $derived([
		{ label: 'Client', accessor: (visit: ScheduledVisit) => visit.clientName, grows: true, track: 'calc(15.2 * var(--digit-width))' },
		{
			label: 'When',
			accessor: (visit: ScheduledVisit) => formatScheduledVisit(visit.scheduledAt, timeZone),
			content: whenCell
		},
		{ label: 'Type', track: 'calc(calc(10 * var(--digit-width)) + 2 * var(--data-table-cell-inset))', accessor: (visit: ScheduledVisit) => visitTypeLabel(visit.type) },
		...(isDoulaColumnDrawn
			? [
					{
						label: 'Doula',
						track: 'calc(42 * var(--digit-width))',
						accessor: (visit: ScheduledVisit) => visitDoulaText(visit.staffName, visit.isOffEngagement),
						content: doulaCell
					}
				]
			: [])
	]);

	function engagementHref(visit: ScheduledVisit): string {
		const engagement = resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId,
			engagementId: visit.engagementId
		});
		return `${engagement}#visit-${visit.visitId}`;
	}

	$effect(() => {
		rememberRecordNames(schedule.items.map((visit) => ({ engagementId: visit.engagementId, name: visit.clientName })));
	});

	// A Client's link adds the day only once another loaded Visit is hers, so two links of one Client stay apart.
	const rowLinkLabel = $derived(
		rowLinkLabeler(
			schedule.items,
			(visit) => visit.clientName,
			(visit) => formatScheduledVisit(visit.scheduledAt, timeZone)
		)
	);
</script>

{#snippet whenCell(visit: ScheduledVisit)}
	<VisitWhen at={visit.scheduledAt} {timeZone} />
{/snippet}

{#snippet doulaCell(visit: ScheduledVisit, tableView: DataTableView)}
	<VisitDoula name={visit.staffName} isOffEngagement={visit.isOffEngagement} isTracked={tableView === 'table'} />
{/snippet}

<!-- The × comes first, as on the MOJ filter's tags; the name says what pressing it does. -->
{#snippet applied()}
	{#each appliedTags as tag (tag.text)}
		<li>
			<Link
				href={tag.href}
				label={tag.text}
				variant="chip"
				icon="x"
				ariaLabel={`Remove filter: ${tag.text.replaceAll(':', '')}`}
				onClick={(event) => removeTag(event, tag)}
			/>
		</li>
	{/each}
{/snippet}

{#snippet content()}
	<!-- The bar and the list it narrows are one group, held closer than the page's sections, as on the Clients list. -->
	<stack-l space="var(--space-related)">
		<FilterBar
			bind:this={filterBar}
			action={basePath}
			onSubmit={applyFilters}
			onChangeApply={applyOnChange}
			legend="Choose which Visits to show"
			status={readFailure ? '' : resultSummary}
			statusRuler={resultRuler}
			statusNote={readFailure ? undefined : zoneNote}
			statusId={RESULT_ID}
			empty={isEmpty}
			clearHref={appliedSearch !== '' || isScheduleNarrowed(view) ? basePath : undefined}
			applied={appliedTags.length > 0 ? applied : undefined}
			appliedCount={appliedTags.length + (isDoulaPending ? 1 : 0)}
			hasUntaggedFilter={view.order !== ''}
			foldsFieldsOnly
			order={{ options: SCHEDULE_ORDER_OPTIONS, value: view.order, onChange: (value) => (draftOrder = value as ScheduleOrder) }}
			{isBusy}
		>
			<!-- The Clients list's two rows: the days with their own visible question, then the fields and Apply. -->
			{#snippet switches()}
				<RadioGroup legend="Days" size="small" name="days" options={DAYS_OPTIONS} value={isStepped ? undefined : draftChoice} onChange={chooseDays} isInline>
					{#snippet trailing()}
						<!-- Each steps the days the reader sees by their own length; the days it lands on are in its name. Together, so they wrap as one. -->
						<span class="steps">
						{#if earlier}
							<Link
								href={scheduleHref(basePath, earlier.view)}
								label="Earlier"
								ariaLabel={`Earlier, ${scheduleDaysWords(earlier.days, timeZone, now)}`}
								onClick={(event) => step(event, earlier.view)}
							/>
						{/if}
						{#if later}
							<Link
								href={scheduleHref(basePath, later.view)}
								label="Later"
								ariaLabel={`Later, ${scheduleDaysWords(later.days, timeZone, now)}`}
								onClick={(event) => step(event, later.view)}
							/>
						{/if}
						</span>
					{/snippet}
				</RadioGroup>
			{/snippet}
			<!-- Folds with the Order select below 43rem; at that width and wider the fold is not drawn and these sit in the fields row. -->
			{#snippet folded()}
				{#if canMine || isDoulaPickerOffered}
					<ShowOnly>
						{#if canMine}
							<LabeledField label="Mine" orientation="inline">
								{#snippet children(control)}
									<Checkbox name="mine" value="true" checked={isMineChecked} onChange={(checked) => (isMineChecked = checked)} {...control} />
								{/snippet}
							</LabeledField>
						{/if}
						{#if isDoulaPickerOffered}
							<LabeledField label={NEEDS_DOULA} orientation="inline">
								{#snippet children(control)}
									<Checkbox
										name="needsDoula"
										value="true"
										checked={isNeedsDoulaChecked}
										onChange={(checked) => (isNeedsDoulaChecked = checked)}
										{...control}
									/>
								{/snippet}
							</LabeledField>
						{/if}
					</ShowOnly>
				{/if}
				{#if isDoulaFilterDrawn}
					<div class="field doula">
						<LabeledField label="Doula" width={30}>
							{#snippet children({ id, describedBy, invalid, width })}
								<Select
									{id}
									{describedBy}
									{invalid}
									{width}
									name="doula"
									options={doulaOptions}
									disabled={!read || read.isRosterUnavailable}
									bind:value={draftDoula}
								/>
							{/snippet}
						</LabeledField>
					</div>
				{/if}
				<div class="field type">
					<LabeledField label="Type" width={10}>
						{#snippet children({ id, describedBy, invalid, width })}
							<Select {id} {describedBy} {invalid} {width} name="type" options={SCHEDULE_TYPE_OPTIONS} bind:value={draftType} />
						{/snippet}
					</LabeledField>
				</div>
			{/snippet}
			<!-- First in the fields row, in view at every width. Unnamed, so a Client's name never reaches the address (#1829). -->
			<div class="field search" bind:this={searchField}>
				<LabeledField label="Client" width={20}>
					{#snippet children({ id, describedBy, invalid, width })}
						<TextInput
							{id}
							{describedBy}
							{invalid}
							{width}
							type="search"
							maxlength={100}
							autocomplete="off"
							value={draftSearch}
							onInput={(value) => {
								isSearchTouched = true;
								draftSearch = value;
							}}
						/>
					{/snippet}
				</LabeledField>
			</div>
			{#if isChoosingDays}
				<DateRangeFields
					bind:from={fromValue}
					bind:to={toValue}
					fromError={rangeErrors.from}
					toError={rangeErrors.to}
					hint="Both days are included."
				/>
			{/if}
		</FilterBar>

		<!-- T8: in place of the list, so no row from another narrowing is read as this one's; the bar keeps the narrowing. -->
		{#if readFailure}
			<ReadFailure message={readFailure} onRetry={tryAgain} />
		{:else if read}
			{#if !read.rangeErrors}
				<div class="schedule-table">
					<DataTable
						{columns}
						rows={schedule.items}
						rowHref={engagementHref}
						rowId={(visit, tableView) => rowDomId(visit.visitId, tableView)}
						{rowLinkLabel}
						hasMore={schedule.hasMore}
						onLoadMore={returns.didLoadMore}
						isLoadingMore={schedule.isLoadingMore}
						loadMoreError={schedule.loadMoreError}
						emptyMessage={resultSummary}
						{emptyAction}
						isEmptyMessageSpoken={false}
						caption="Visits"
						describedBy={RESULT_ID}
						columnWidths="one-line"
						recordLayout="compact"
						recordColumns="one"
						rowGroup={(visit) => scheduleDayGroup(visit.scheduledAt, timeZone, now)}
						groupHeadingLevel={2}
						orderedBy={{ column: 'When', direction: read.view.order ? 'descending' : 'ascending' }}
						{sortOrders}
						onSort={sortBy}
						{isBusy}
					/>
				</div>
			{/if}
		{:else}
			<Skeleton variant="row" lines={6} label="Loading your schedule" />
		{/if}
	</stack-l>
{/snippet}

<svelte:document onvisibilitychange={refreshNow} />

<ListPage title="Schedule" {content} />

<style>
	@layer components {
		/* The Doula takes half of a narrow line and stands at its own width where there is room, as on the Clients list. */
		.field {
			--field-width: calc(34 * var(--digit-width));
			flex: 1 1 min(var(--field-width), calc(50% - var(--space-related) / 2));
			max-inline-size: var(--field-width);
		}

		.doula {
			--field-width: calc(17 * var(--digit-width));
		}

		.type {
			--field-width: calc(13 * var(--digit-width));
		}

		.steps {
			display: inline-flex;
			gap: var(--space-related);
		}

		/* The Client field starts narrow so it shares a line with the fold's summary on a phone, and takes what the line has left. */
		.search {
			flex-basis: calc(12 * var(--digit-width));
		}
	}
</style>
