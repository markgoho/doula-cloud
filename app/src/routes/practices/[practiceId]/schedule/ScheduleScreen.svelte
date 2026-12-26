<script lang="ts">
	/*
	 * The Practice-wide schedule (#263) as one calendar (ADR-0077, #3682):
	 * today's Visits, one row of controls, then the Visits as a month, a week
	 * or a list. The address is the state: `?view=`, `?month=`, `?week=`,
	 * `?doula=`, `?type=`, `?mine=` and `?needsDoula=`. `load` reads the
	 * month's, or the week's, first page; this screen follows the cursor until
	 * all of it is here, with the calendar drawing what has landed, so nothing
	 * waits for the last page. A Client's name typed to find a Visit narrows
	 * what is loaded and goes in no address (#1829).
	 *
	 * With no view in the address, a calendar that has room opens on the
	 * month and one that has not opens on the list.
	 *
	 * Paging is the one move that can be made many times a second, so the
	 * dates turn at once and the read waits for the reader to stop.
	 */
	import { unreadWords } from '#lib/signalState.svelte.js';
	import { goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick, untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { addDays } from '#lib/dayRange.js';
	import { formatPlannedVisit, formatVisitClock } from '#lib/dates.js';
	import { NEEDS_A_DOULA, visitTypeLabel } from '#lib/engagementDetail.js';
	import { isSearchShown, searchResultWords } from '#lib/listSearch.js';
	import { severalOf } from '#lib/severalOf.js';
	import { SettledSearch } from '#lib/settledSearch.svelte.js';
	import { shortDay } from '#lib/onCallBar.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { soleOf } from '#lib/nonEmpty.js';
	import { staffFirstName } from '#lib/personName.js';
	import { canNarrowToMine, hasDoulaChoice, isDoula, isOwnerOrAdmin, isAttachedByOwnVisit } from '#lib/roles.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { addMonths, dayHeading, dayWords, monthAt, monthOfDay, monthTitle, visitsByDay, weekDays, weekOf, whenWords } from '#lib/scheduleMonth.js';
	import { dayIn, readerTimeZone, zoneNote } from '#lib/zonedTime.js';
	import {
		SCHEDULE_READ,
		SCHEDULE_TYPE_OPTIONS,
		isScheduleNarrowed,
		loadPracticeSchedule,
		scheduleHref,
		scheduleViewFromParameters,
		type ResolvedScheduleFilters,
		type ScheduleMode,
		type ScheduledVisit,
		type ScheduleView
	} from '#lib/visitSchedule.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import SearchField from '#lib/components/molecules/SearchField.svelte';
	import DateStepper from '#lib/components/molecules/DateStepper.svelte';
	import ChoiceFilter from '#lib/components/molecules/ChoiceFilter.svelte';
	import DoulaFilter from '#lib/components/molecules/DoulaFilter.svelte';
	import EmptyState, { type EmptyStateAction } from '#lib/components/molecules/EmptyState.svelte';
	import { showAllLabel } from '#lib/emptyFilter.js';
	import JoinedChoices from '#lib/components/molecules/JoinedChoices.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import type { PracticeSession } from '../+layout.js';
	import type { SchedulePageData } from './+page.js';
	import { VisitRequestList } from '#lib/visitRequestList.svelte.js';
	import { isVisitOver } from '#lib/visitWhen.js';
	import type { StaffVisitRequest } from '#lib/staffVisitRequest.js';
	import AddVisitDrawer from '#lib/components/organisms/AddVisitDrawer.svelte';
	import ReplyToRequestDrawer from '#lib/components/organisms/ReplyToRequestDrawer.svelte';
	import VisitRequestCards from '#lib/components/organisms/VisitRequestCards.svelte';
	import MonthCalendar from './MonthCalendar.svelte';
	import { KEPT_NOT_SENT, isUnsentId } from '#lib/unsentWrites.svelte.js';
	import MoveVisitDrawer from '#lib/components/organisms/MoveVisitDrawer.svelte';
	import VisitDialog from './VisitDialog.svelte';
	import WeekView from './WeekView.svelte';

	let {
		data,
		isReading = false,
		hasReadFailed = false,
		onRetry = async () => {}
	}: {
		// The landed read; while a newer one runs it is still the one before it.
		data?: SchedulePageData;
		isReading?: boolean;
		// The page's read failed in a way that may work a second time (`+page.svelte`).
		onRetry?: () => Promise<void>;
		hasReadFailed?: boolean;
	} = $props();

	const LOAD_FAILED = "Your schedule didn't load.";
	const LOAD_MORE_FAILED = "More Visits didn't load.";
	const SETTLE_MS = 300;
	const WIDE_CALENDAR_REM = 44;
	const MODES: readonly { mode: ScheduleMode; label: string }[] = [
		{ mode: 'month', label: 'Month' },
		{ mode: 'week', label: 'Week' },
		{ mode: 'list', label: 'List' }
	];

	const practiceId = $derived(page.params.practiceId!);
	const basePath = $derived(resolve('/practices/[practiceId]/schedule', { practiceId: page.params.practiceId! }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	const timeZone = $derived(session.timezone);
	const canMine = $derived(canNarrowToMine(session));
	const isDoulaPickerOffered = $derived(isOwnerOrAdmin(session));
	const view = $derived(
		scheduleViewFromParameters(
			page.url.searchParams,
			canMine,
			isDoulaPickerOffered ? undefined : { staffId: session.staffId }
		)
	);

	const requestStaffId = $derived((view.isMine ? session.staffId : view.doula) || undefined);
	const requests = new VisitRequestList(
		() => page.params.practiceId!,
		() => ({ staffId: requestStaffId })
	);
	$effect(() => {
		void requestStaffId;
		untrack(() => void requests.read());
	});

	// jscpd:ignore-start -- the refreshed "now" the On call screen keeps the same way
	let now = $state(untrack(() => data?.now) ?? new Date());
	function refreshNow() {
		if (document.visibilityState !== 'visible') return;
		now = new Date();
		void requests.read();
	}
	const today = $derived(dayIn(now, timeZone));
	// jscpd:ignore-end
	const currentMonth = $derived(monthAt(now, timeZone));
	const currentWeek = $derived(weekOf(today));

	let width = $state(0);
	const isMeasured = $derived(width > 0);
	function rootFontSize(): number {
		return Number(getComputedStyle(document.documentElement).fontSize.slice(0, -2));
	}
	const isWide = $derived(width >= WIDE_CALENDAR_REM * rootFontSize());
	let startedWide = $state<boolean>();
	$effect.pre(() => {
		if (startedWide === undefined && isMeasured && data) startedWide = untrack(() => isWide);
	});
	const mode = $derived<ScheduleMode>(view.mode ?? ((startedWide ?? isWide) ? 'month' : 'list'));
	const isWeek = $derived(mode === 'week');
	const currentRange = $derived(isWeek ? currentWeek : currentMonth);
	const wantedRange = $derived(isWeek ? (view.week ?? currentWeek) : (view.month ?? currentMonth));

	let pendingRange = $state<string>();
	const shownRange = $derived(pendingRange ?? wantedRange);
	let settleTimer: ReturnType<typeof setTimeout> | undefined;

	const go = (to: ScheduleView) => goto(scheduleHref(basePath, to), { reset: false });
	const rangeView = (range: string): ScheduleView => ({
		...view,
		mode: view.mode,
		...(isWeek ? { week: range === currentWeek ? undefined : range } : { month: range === currentMonth ? undefined : range })
	});

	function pageRange(direction: -1 | 1) {
		pendingRange = isWeek ? addDays(shownRange, 7 * direction) : addMonths(shownRange, direction);
		clearTimeout(settleTimer);
		settleTimer = setTimeout(settle, SETTLE_MS);
	}

	async function settle() {
		const range = pendingRange;
		if (range === undefined) return;
		await go(rangeView(range));
		if (pendingRange === range) pendingRange = undefined;
	}

	function backToToday() {
		clearTimeout(settleTimer);
		pendingRange = undefined;
		void go(rangeView(currentRange));
	}

	function stopSettling() {
		clearTimeout(settleTimer);
	}

	$effect(() => stopSettling);

	function viewFor(to: ScheduleMode): ScheduleView {
		if (to === mode) return { ...view, mode: to };
		if (to === 'week') {
			const start = monthOfDay(today) === shownRange ? currentWeek : weekOf(`${shownRange}-01`);
			return { ...view, mode: to, month: undefined, week: start === currentWeek ? undefined : start };
		}
		if (isWeek) {
			const month = monthOfDay(addDays(shownRange, 3));
			return { ...view, mode: to, week: undefined, month: month === currentMonth ? undefined : month };
		}
		return { ...view, mode: to };
	}

	function changeMode(event: MouseEvent, to: ScheduleMode) {
		event.preventDefault();
		clearTimeout(settleTimer);
		pendingRange = undefined;
		void go(viewFor(to));
	}

	const doulas = $derived(data?.doulas ?? []);
	const readRange = $derived(data?.filters.range);
	const isRangeRead = $derived(readRange === shownRange);

	const schedule = new PaginatedList<ScheduledVisit>({
		first: untrack(() => data?.page) ?? { items: [], hasMore: false },
		loadPage: (cursor) => loadPracticeSchedule(apiFetchWithSession, page.params.practiceId!, data!.filters, cursor),
		failureMessage: LOAD_MORE_FAILED
	});

	let filling = 0;
	async function fill() {
		const mine = ++filling;
		while (schedule.hasMore) {
			if (mine !== filling) return;
			await schedule.loadMore();
			if (schedule.loadMoreError) return;
		}
	}

	let landedKey = '';
	let isReloadForced = false;
	$effect(() => {
		const landed = data;
		if (!landed) return;
		untrack(() => {
			now = landed.now;
			const key = JSON.stringify(landed.filters);
			const isSameRead = key === landedKey && !isReloadForced;
			landedKey = key;
			isReloadForced = false;
			if (isSameRead) return;
			schedule.reset(landed.page);
			void fill();
		});
	});

	$effect(() => {
		rememberRecordNames(schedule.items.map((visit) => ({ engagementId: visit.engagementId, name: visit.clientName })));
	});

	const search = new SettledSearch();
	const needle = $derived(search.applied.toLocaleLowerCase());
	const rangeVisits = $derived(isRangeRead ? schedule.items : []);
	const shownVisits = $derived(
		needle === '' ? rangeVisits : rangeVisits.filter((visit) => visit.clientName.toLocaleLowerCase().includes(needle))
	);
	const byDay = $derived(visitsByDay(shownVisits, timeZone));
	const days = $derived(byDay.keys().toArray().toSorted((a, b) => a.localeCompare(b)));
	const isCurrentMonth = $derived(!isWeek && shownRange === currentMonth);

	const onlyDoulaId = $derived(isDoula(session) ? session.staffId : soleOf(doulas)?.value);
	const hasManyDoulas = $derived(
		hasDoulaChoice(session) || schedule.items.some((visit) => visit.isOffEngagement || visit.staffId !== onlyDoulaId)
	);

	let isEarlierShown = $state(false);
	const earlierDays = $derived(isCurrentMonth ? days.filter((day) => day < today) : []);
	const upcomingDays = $derived(isCurrentMonth ? days.filter((day) => day >= today) : days);
	const earlierCount = $derived(earlierDays.reduce((total, day) => total + byDay.get(day)!.length, 0));
	const isTypeDrawn = $derived(view.type !== '' || new Set(rangeVisits.map((visit) => visit.type)).size > 1);
	const isFullyLoaded = $derived(isRangeRead && !isReading && !schedule.hasMore);
	const isSearchDrawn = $derived(isSearchShown({ count: rangeVisits.length, hasNextPage: schedule.hasMore, isSearching: search.typed !== '' }));

	const engagementHref = (visit: ScheduledVisit) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: visit.engagementId });
	const visitHref = (visit: ScheduledVisit) => `${engagementHref(visit)}#visit-${visit.visitId}`;
	const clockOf = (visit: ScheduledVisit) => formatVisitClock(visit, timeZone);

	const badgeOf = (visit: ScheduledVisit) => (visit.isOffEngagement ? { label: NEEDS_A_DOULA, variant: 'warning' as const } : undefined);

	const isTodayInRange = $derived(isWeek ? weekDays(shownRange).includes(today) : shownRange === currentMonth);
	const todays = $derived(isTodayInRange ? (byDay.get(today) ?? []) : []);
	const nextVisit = $derived(
		isTodayInRange && todays.length === 0
			? shownVisits.toSorted((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).find((visit) => !isVisitOver(visit, now))
			: undefined
	);
	const NEXT_LOOKAHEAD_DAYS = 366;
	let laterVisit = $state<ScheduledVisit>();
	let laterRead = 0;
	async function readLater(filters: ResolvedScheduleFilters, mine: number) {
		let found: ScheduledVisit | undefined;
		try {
			const read = await loadPracticeSchedule(apiFetchWithSession, practiceId, filters);
			found = read.items.find((visit) => !isVisitOver(visit, now));
		} catch {
			found = undefined;
		}
		if (mine === laterRead) laterVisit = found;
	}
	$effect(() => {
		const landed = data;
		const isWanted = landed !== undefined && isFullyLoaded && isTodayInRange && todays.length === 0 && nextVisit === undefined && needle === '';
		laterRead += 1;
		if (!isWanted) {
			laterVisit = undefined;
			return;
		}
		const filters = { ...landed.filters, range: today, from: today, to: addDays(today, NEXT_LOOKAHEAD_DAYS) };
		const mine = laterRead;
		untrack(() => void readLater(filters, mine));
	});
	const upNext = $derived(nextVisit ?? laterVisit);
	const glance = $derived(todays.length > 0 ? todays : (upNext ? [upNext] : []));
	let openVisit = $state<ScheduledVisit>();
	let isDialogOpen = $state(false);
	function openDialog(visit: ScheduledVisit) {
		openVisit = visit;
		isDialogOpen = true;
	}

	let pickedDay = $state<string>();
	const shownPickedDay = $derived(pickedDay !== undefined && monthOfDay(pickedDay) === shownRange ? pickedDay : (isCurrentMonth ? today : undefined));

	let viewElement = $state<HTMLElement>();
	/*
	 * Brings a day into view and focuses it; after a save, the saved Visit
	 * itself, in the middle of the screen, clear of the phone's bar.
	 */
	async function showDay(day: string, visitId?: string) {
		if (isCurrentMonth && day < today) isEarlierShown = true;
		if (mode === 'month') pickedDay = day;
		await tick();
		const visit = visitId
			? [...viewElement!.querySelectorAll<HTMLElement>(`[data-visit="${CSS.escape(visitId)}"], a[href$="#visit-${CSS.escape(visitId)}"]`)].find((each) => each.checkVisibility())
			: undefined;
		const target = visit ?? [...document.querySelectorAll<HTMLElement>(`[data-landing="${CSS.escape(day)}"], [id="day-${CSS.escape(day)}"]`)].find((each) => each.checkVisibility());
		if (!target) return;
		if (!target.matches('button, a')) target.tabIndex = -1;
		target.scrollIntoView({ block: visit ? 'center' : 'nearest' });
		target.focus({ preventScroll: true });
	}

	function showWeek(day: string) {
		const start = weekOf(day);
		void go({ ...view, mode: 'week', month: undefined, week: start === currentWeek ? undefined : start });
	}

	// #3631: a Doula adds her own Visits, an Owner or an Admin anyone's.
	const canAdd = $derived(isDoula(session) || isDoulaPickerOffered);
	const zoneHint = $derived(zoneNote(timeZone, readerTimeZone(), now));
	let isAddOpen = $state(false);
	let addDay = $state('');
	let answering = $state<StaffVisitRequest>();
	function addOn(day = '') {
		addDay = day;
		answering = undefined;
		savedMessage = '';
		isAddOpen = true;
	}

	function addFor(request: StaffVisitRequest) {
		addDay = '';
		answering = request;
		savedMessage = '';
		isAddOpen = true;
	}

	let replying = $state<StaffVisitRequest>();
	let isReplyOpen = $state(false);
	function replyTo(request: StaffVisitRequest) {
		replying = request;
		savedMessage = '';
		isReplyOpen = true;
	}

	async function movedOn() {
		await requests.read();
	}

	const requestHref = (request: StaffVisitRequest) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: request.engagementId });

	let movingVisit = $state<ScheduledVisit>();
	let isMoveOpen = $state(false);
	let hasMoved = false;
	function openMove() {
		movingVisit = openVisit;
		hasMoved = false;
		savedMessage = '';
		isDialogOpen = false;
		isMoveOpen = true;
	}

	// The Move step's opener closed with the Visit's dialog, so a Cancel
	// returns to the Visit.
	$effect(() => {
		if (isMoveOpen || !movingVisit || hasMoved) return;
		const visit = movingVisit;
		untrack(() => {
			movingVisit = undefined;
			const openers = document.querySelectorAll<HTMLElement>(`[data-visit="${CSS.escape(visit.visitId)}"], a[href="${CSS.escape(visitHref(visit))}"]`);
			[...openers].find((each) => each.checkVisibility())?.focus();
		});
	});

	let savedMessage = $state('');
	// `before` is compared by identity, so this is never a deep proxy.
	let landing = $state.raw<{ day: string; visitId: string; before: typeof data }>();

	/*
	 * After a Visit is added or moved, the dates it is in are drawn and read
	 * again, the view moves to its day, and a narrowing it would not pass is
	 * let go, so it shows at once. The write itself dropped every held read
	 * (ADR-0078), so this one read is the only one.
	 */
	const savedWords = (saved: string, isClientEmailed: boolean) => (isClientEmailed ? `${saved}, Client emailed` : saved);

	async function land({ visitId, scheduledAt, staffId }: { visitId: string; scheduledAt: string; staffId?: string }, words: string) {
		const day = dayIn(new Date(scheduledAt), timeZone);
		const month = monthOfDay(day);
		const week = weekOf(day);
		const isOwn = staffId === undefined || staffId === session.staffId;
		const next: ScheduleView = {
			mode: view.mode,
			...(isWeek ? { week: week === currentWeek ? undefined : week } : { month: month === currentMonth ? undefined : month }),
			isMine: view.isMine && isOwn,
			doula: staffId !== undefined && severalOf(view.doula).includes(staffId) ? view.doula : '',
			needsDoula: false,
			type: ''
		};
		clearTimeout(settleTimer);
		pendingRange = undefined;
		isReloadForced = true;
		search.typed = '';
		savedMessage = words;
		landing = { day, visitId, before: data };
		await (scheduleHref(basePath, next) === scheduleHref(basePath, view) ? invalidate(SCHEDULE_READ) : go(next));
	}

	$effect(() => {
		const wanted = landing;
		if (wanted === undefined || !isFullyLoaded) return;
		const rows = byDay.get(wanted.day);
		// The saved Visit is looked for until the read made after the save lands: a
		// filter can leave it out, and a later change to the rows must not move focus.
		const isReadBack = data !== wanted.before;
		// The day may be drawn before the read holding the saved Visit lands: show the day, then the Visit.
		const isFound = rows?.some((visit) => visit.visitId === wanted.visitId) ?? false;
		untrack(() => {
			if (isFound || isReadBack) landing = undefined;
			if (rows) void showDay(wanted.day, isFound ? wanted.visitId : undefined);
		});
	});

	const waitingCount = $derived(data?.page.offEngagementCount ?? 0);
	const isNeedsDoulaDrawn = $derived(isDoulaPickerOffered && (waitingCount > 0 || view.needsDoula));
	const hasFilter = $derived(isScheduleNarrowed(view) || needle !== '');
	const emptyWords = $derived(hasFilter ? 'No Visits match' : `No Visits in ${monthTitle(shownRange).split(' ', 1)[0]}`);
	const emptyAction = $derived.by((): EmptyStateAction | undefined => {
		if (needle !== '') return { label: 'Clear search', onClick: () => (search.typed = '') };
		if (!hasFilter) return canAdd ? { label: 'Add a Visit', onClick: () => addOn() } : undefined;
		return { label: showAllLabel('Visits'), href: scheduleHref(basePath, { mode: view.mode, month: view.month, week: view.week, isMine: false, doula: '', needsDoula: false, type: '' }) };
	});
	const searchResult = $derived(
		isFullyLoaded && !schedule.loadMoreError ? searchResultWords({ count: shownVisits.length, one: 'Visit', many: 'Visits', none: 'No Visits match' }) : ''
	);

	const datesWords = $derived(isWeek ? `${shortDay(shownRange)} to ${shortDay(addDays(shownRange, 6))}` : monthTitle(shownRange));
	const unit = $derived(isWeek ? 'week' : 'month');
	const stepHref = (direction: -1 | 1) => {
		const range = isWeek ? addDays(shownRange, 7 * direction) : addMonths(shownRange, direction);
		return scheduleHref(basePath, rangeView(range));
	};
	function step(event: MouseEvent, direction: 'earlier' | 'later') {
		event.preventDefault();
		pageRange(direction === 'earlier' ? -1 : 1);
	}
</script>

{#snippet controls()}
	<div class="controls">
		<DateStepper
			label="Dates shown"
			dates={datesWords}
			earlier={{ href: stepHref(-1), label: `Earlier ${unit}` }}
			later={{ href: stepHref(1), label: `Later ${unit}` }}
			onStep={step}
		/>
		{#if shownRange !== currentRange}
			<Link href={scheduleHref(basePath, rangeView(currentRange))} label="Today" variant="outline" onClick={(event) => { event.preventDefault(); backToToday(); }} />
		{/if}
		<DoulaFilter
			{session}
			{doulas}
			isRosterLanded={data !== undefined && !data.isRosterUnavailable}
			narrowing={view}
			hrefOf={(chosen) => scheduleHref(basePath, { ...view, ...chosen })}
			onChoose={(chosen) => void go({ ...view, ...chosen })}
		/>
		{#if isTypeDrawn}
			<ChoiceFilter
				name="type"
				label="Type"
				choices={SCHEDULE_TYPE_OPTIONS}
				chosen={severalOf(view.type)}
				everyLabel="Any type"
				severalLabel={(count) => `${count} types`}
				hrefOf={(types) => scheduleHref(basePath, { ...view, type: types.join(',') })}
				onChoose={(types) => void go({ ...view, type: types.join(',') })}
			/>
		{/if}
		{#if isNeedsDoulaDrawn}
			<Link
				href={scheduleHref(basePath, { ...view, needsDoula: !view.needsDoula })}
				label={NEEDS_A_DOULA}
				variant="box"
				pressed={view.needsDoula}
				onClick={(event) => {
					event.preventDefault();
					void go({ ...view, needsDoula: !view.needsDoula });
				}}
			/>
		{/if}
	</div>
{/snippet}

{#snippet dayGroup(day: string, canAddHere = false)}
	<section class="day" aria-labelledby="day-{day}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<div class="day-head">
			<Heading level={2} variant="section" id="day-{day}" text={dayHeading(day, today)} />
			{#if canAdd && canAddHere}
				<Button label={`Add a Visit, ${dayWords(day)}`} icon="plus" iconOnly variant="secondary" onClick={() => addOn(day)} />
			{/if}
		</div>
		<ul class="rows">
			{#each byDay.get(day) ?? [] as visit (visit.visitId)}
				<li>
					<ListRow
						href={visitHref(visit)}
						name={visit.clientName}
						badge={badgeOf(visit)}
						onClick={(event) => {
							event.preventDefault();
							openDialog(visit);
						}}
					>
						{#snippet lead()}
							<Avatar size="md" personId={hasManyDoulas ? undefined : visit.clientId} />
						{/snippet}
						{#snippet detail()}
							{@render visitLine(clockOf(visit), visit)}
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}

{#snippet visitLine(when: string, visit: ScheduledVisit)}
	{#if !hasManyDoulas}
		{when}, {visitTypeLabel(visit.type)}
	{:else if visit.isOffEngagement}
		{when}
	{:else}
		<span class="visit-line"><span>{when},</span> <StaffName staffId={visit.staffId} name={staffFirstName(visit.staffName)} /></span>
	{/if}
{/snippet}

{#snippet requestsSection()}
	{#if requests.items.length > 0 || requests.hasFailed}
		<section class="requests" aria-labelledby="visit-requests"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
			<Heading level={2} id="visit-requests" text="Visit requests" />
			{#if requests.hasFailed}
				<Notice variant="error" message={unreadWords("Visit requests didn't load.")} />
				<Button label="Try again" onClick={() => requests.read()} />
			{/if}
			<VisitRequestCards
				requests={requests.items}
				{hasManyDoulas}
				{canAdd}
				recordHref={requestHref}
				onAdd={addFor}
				onReply={replyTo}
			/>
		</section>
	{/if}
{/snippet}

{#snippet glanceSection()}
	{#if glance.length > 0}
		<section class="glance" class:for-month={mode === 'month'}>
			<Heading level={2} text={todays.length > 0 ? 'Today' : 'Next'} />
			<ul class="cards">
				{#each glance as visit (visit.visitId)}
					<li>
						<ListRow
							href={visitHref(visit)}
							name={visit.clientName}
							badge={badgeOf(visit)}
							onClick={(event) => {
								event.preventDefault();
								openDialog(visit);
							}}
						>
							{#snippet lead()}
								<Avatar size="md" personId={hasManyDoulas ? undefined : visit.clientId} />
							{/snippet}
							{#snippet detail()}
								{@render visitLine(todays.length > 0 ? clockOf(visit) : formatPlannedVisit(visit, timeZone, now), visit)}
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

{#snippet listView()}
	{#if earlierCount > 0}
		<div class="earlier">
			<Button
				label={`Earlier this month (${earlierCount})`}
				variant="secondary"
				size="sm"
				expanded={isEarlierShown}
				onClick={() => (isEarlierShown = !isEarlierShown)}
			/>
		</div>
		{#if isEarlierShown}
			{#each earlierDays as day (day)}
				{@render dayGroup(day)}
			{/each}
		{/if}
	{/if}
	{#each upcomingDays as day (day)}
		{@render dayGroup(day)}
	{/each}
{/snippet}

{#snippet body()}
	{#if hasReadFailed}
		<ReadFailure message={LOAD_FAILED} {onRetry} />
	{:else if !data || !isRangeRead}
		<Skeleton variant="row" lines={6} label="Loading your schedule" />
	{:else}
		{#if mode === 'month'}
			<MonthCalendar
				month={shownRange}
				{today}
				{timeZone}
				{byDay}
				{hasManyDoulas}
				isBusy={!isFullyLoaded}
				pickedDay={shownPickedDay}
				onOpen={openDialog}
				onPickDay={(day) => (pickedDay = day)}
				onShowWeek={showWeek}
				onAddOn={canAdd ? addOn : undefined}
			/>
			{#if shownPickedDay}
				<div class="picked">{@render dayGroup(shownPickedDay, true)}</div>
			{/if}
		{:else if mode === 'week'}
			<WeekView days={weekDays(shownRange)} {today} {timeZone} {byDay} {hasManyDoulas} isBusy={!isFullyLoaded} onOpen={openDialog} onAddOn={canAdd ? addOn : undefined} />
		{:else}
			{@render listView()}
		{/if}
		{#if schedule.loadMoreError}
			<Notice message={schedule.loadMoreError} variant="error" />
			<Button label="Try again" onClick={fill} />
		{:else if isFullyLoaded && days.length === 0 && (mode === 'list' || hasFilter)}
			<EmptyState message={emptyWords} action={emptyAction} />
		{:else if !isFullyLoaded}
			<Skeleton variant="row" lines={2} label="Loading more Visits" />
		{/if}
	{/if}
{/snippet}

{#snippet content()}
	<div class="schedule" bind:clientWidth={width}>
		{#if isMeasured}
			<stack-l space="var(--space-section)">
				{@render requestsSection()}
				{#if mode !== 'list' && isRangeRead}{@render glanceSection()}{/if}
				<div class="view" bind:this={viewElement}>
					{#if savedMessage}
						<div class="landed-note"><Notice variant="status" message={savedMessage} /></div>
					{/if}
					<stack-l space="var(--space-related)">
						{#if isSearchDrawn}
							<SearchField label="Find a Visit by Client" value={search.typed} onInput={(value) => (search.typed = value)} result={searchResult} />
						{/if}
						{@render controls()}
					</stack-l>
					{@render body()}
				</div>
			</stack-l>
		{/if}
	</div>
{/snippet}

{#snippet actions()}
	<cluster-l space="var(--space-related)">
		<!-- With no view in the address the panel's width picks one, so none is marked until it is measured. -->
		<JoinedChoices isRow label="View">
			{#each MODES as choice (choice.mode)}
				<Link
					href={scheduleHref(basePath, viewFor(choice.mode))}
					label={choice.label}
					variant="part"
					current={isMeasured && choice.mode === mode}
					onClick={(event) => changeMode(event, choice.mode)}
				/>
			{/each}
		</JoinedChoices>
		{#if canAdd}<Button label="Add a Visit" icon="plus" onClick={() => addOn()} />{/if}
	</cluster-l>
{/snippet}

<svelte:document onvisibilitychange={refreshNow} />

<ListPage title="Schedule" {actions} {content} />

<VisitDialog
	bind:open={isDialogOpen}
	visit={openVisit}
	{hasManyDoulas}
	{timeZone}
	{now}
	recordHref={openVisit ? visitHref(openVisit) : basePath}
	onMove={openMove}
/>

{#if canAdd}
	<AddVisitDrawer
		bind:open={isAddOpen}
		{hasManyDoulas}
		{practiceId}
		callerStaffId={session.staffId}
		canName={isDoulaPickerOffered}
		doesCallerJoin={isAttachedByOwnVisit(session)}
		{timeZone}
		{now}
		{zoneHint}
		day={addDay}
		request={answering}
		onRequestMovedOn={movedOn}
		onAdded={async ({ visitId, scheduledAt, staffId, isClientEmailed }) => {
			void requests.read();
			if (isUnsentId(visitId)) savedMessage = KEPT_NOT_SENT;
			else if (scheduledAt) await land({ visitId, scheduledAt, staffId }, savedWords('Visit added', isClientEmailed));
		}}
	/>
{/if}

<ReplyToRequestDrawer
	bind:open={isReplyOpen}
	{practiceId}
	request={replying}
	onMovedOn={movedOn}
	onSent={({ closed, isKept }) => {
		savedMessage = closed ? 'Reply sent, request closed' : 'Reply sent';
		if (isKept) savedMessage = KEPT_NOT_SENT;
		return requests.read();
	}}
/>

<MoveVisitDrawer
	bind:open={isMoveOpen}
	{practiceId}
	visit={movingVisit}
	description={movingVisit ? `${movingVisit.clientName}, ${whenWords(movingVisit, timeZone, now)}` : undefined}
	{timeZone}
	{zoneHint}
	onMoved={({ scheduledAt, isKept, isClientEmailed }) => {
		if (isKept) {
			savedMessage = KEPT_NOT_SENT;
			return;
		}
		hasMoved = true;
		return scheduledAt ? land({ visitId: movingVisit!.visitId, scheduledAt, staffId: movingVisit!.staffId }, savedWords('Visit moved', isClientEmailed)) : undefined;
	}}
/>

<style>
	@layer components {
		.visit-line {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0 var(--space-2);
		}

		.schedule {
			container: schedule / inline-size;
			min-inline-size: 0;
		}

		.schedule > * {
			font-size: var(--text-body-size);
		}

		.view {
			display: flex;
			flex-direction: column;
			gap: var(--space-group);
			min-inline-size: 0;
		}

		/* Stays in view while the page is scrolled to the saved Visit. */
		.landed-note {
			position: sticky;
			inset-block-start: var(--space-3);
			z-index: 1;
		}

		.controls {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-related);
		}

		.requests,
		.glance {
			overflow: clip;
			overflow-clip-margin: var(--space-3);
			display: flex;
			flex-direction: column;
			gap: var(--space-related);
		}

		.cards {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-related);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.cards li {
			flex: 0 1 auto;
			min-inline-size: 0;
			max-inline-size: 100%;
			padding-inline-end: var(--space-3);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		/* Holds the plus button's hidden name inside the scrolling list, so it
		   never stretches the page below it. */
		.day-head {
			position: relative;
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3);
		}

		.day {
			overflow: clip;
			overflow-clip-margin: var(--space-3);
			margin-block-end: var(--space-related);
		}

		.picked {
			display: none;
		}

		.rows {
			display: grid;
			/* tokens:ignore -- the least width of a Visit's row, so a Client's name and the time sit on two lines */
			grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
			gap: 0 var(--space-5);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.earlier {
			margin-block-end: var(--space-group);
		}

		/* Unavoidable (ADR-0024): under the calendar's own floor the days are
		   dots, and the day pressed is the one whose Visits the screen draws
		   under it, where today's Visits above the calendar would say it twice. */
		@container schedule (width < 44rem) {
			.glance.for-month {
				display: none;
			}

			.picked {
				display: block;
			}
		}
	}
</style>
