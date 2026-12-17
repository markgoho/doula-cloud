<script lang="ts">
	/*
	 * The Practice-wide schedule (#263), as a month beside the list of its
	 * Visits (ADR-0077, #3510). The address is the state: `?month=`, `?doula=`,
	 * `?type=`, `?mine=` and `?needsDoula=`. `load` reads the month's first
	 * page; this screen follows the cursor until the whole month is here, with
	 * the list and the calendar drawing what has landed, so nothing waits for
	 * the last page. A Client's name typed to find a Visit narrows what is
	 * loaded and goes in no address (#1829).
	 *
	 * Paging months is the one move that can be made many times a second, so
	 * the calendar turns at once and the read waits for the reader to stop.
	 */
	import { goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick, untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { scheduledVisitParts } from '#lib/dates.js';
	import { NO_LONGER_ON_THIS_ENGAGEMENT, visitTypeLabel } from '#lib/engagementDetail.js';
	import { isSearchShown } from '#lib/listSearch.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { canNarrowToMine, doulaFilterOptions, hasDoulaChoice, isDoula, isDoulaFilterOffered, isOwnerOrAdmin } from '#lib/roles.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { addMonths, dayHeading, dayWords, monthAt, monthOfDay, monthTitle, visitsByDay, whenWords } from '#lib/scheduleMonth.js';
	import { dayIn, readerTimeZone, zoneNote } from '#lib/zonedTime.js';
	import {
		SCHEDULE_READ,
		SCHEDULE_TYPE_OPTIONS,
		isScheduleNarrowed,
		loadPracticeSchedule,
		scheduleHref,
		scheduleViewFromParameters,
		type ScheduleType,
		type ScheduledVisit,
		type ScheduleView
	} from '#lib/visitSchedule.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import EmptyState, { type EmptyStateAction } from '#lib/components/molecules/EmptyState.svelte';
	import { showAllLabel } from '#lib/emptyFilter.js';
	import FilterRow from '#lib/components/molecules/FilterRow.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import type { PracticeSession } from '../+layout.js';
	import type { SchedulePageData } from './+page.js';
	import AddVisitDrawer from '#lib/components/organisms/AddVisitDrawer.svelte';
	import MonthCalendar from './MonthCalendar.svelte';
	import MoveVisitDrawer from '#lib/components/organisms/MoveVisitDrawer.svelte';
	import VisitDialog from './VisitDialog.svelte';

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

	const LOAD_FAILED = 'Your schedule did not load.';
	const LOAD_MORE_FAILED = 'More Visits did not load.';
	const SETTLE_MS = 300;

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
	const isDoulaFilterDrawn = $derived(isDoulaFilterOffered(session, isDoulaPickerOffered, view.doula !== ''));

	// jscpd:ignore-start -- the refreshed "now" the On call screen keeps the same way
	let now = $state(untrack(() => data?.now) ?? new Date());
	function refreshNow() {
		if (document.visibilityState === 'visible') now = new Date();
	}
	const today = $derived(dayIn(now, timeZone));
	// jscpd:ignore-end
	const currentMonth = $derived(monthAt(now, timeZone));
	const wantedMonth = $derived(view.month ?? currentMonth);

	let pendingMonth = $state<string>();
	const shownMonth = $derived(pendingMonth ?? wantedMonth);
	let settleTimer: ReturnType<typeof setTimeout> | undefined;

	const go = (to: ScheduleView) => goto(scheduleHref(basePath, to), { reset: false });

	function pageMonth(direction: -1 | 1) {
		pendingMonth = addMonths(shownMonth, direction);
		clearTimeout(settleTimer);
		settleTimer = setTimeout(settle, SETTLE_MS);
	}

	async function settle() {
		const month = pendingMonth;
		if (month === undefined) return;
		await go({ ...view, month: month === currentMonth ? undefined : month });
		if (pendingMonth === month) pendingMonth = undefined;
	}

	function backToToday() {
		clearTimeout(settleTimer);
		pendingMonth = undefined;
		void go({ ...view, month: undefined });
	}

	function stopSettling() {
		clearTimeout(settleTimer);
	}

	$effect(() => stopSettling);

	const doulas = $derived(data?.doulas ?? []);
	const doulaOptions = $derived(doulaFilterOptions(session, doulas, isDoulaPickerOffered));
	const doulaValue = $derived(view.isMine ? (session.staffId ?? '') : view.doula);
	function onDoulaChange(chosen: string) {
		const isOwn = canMine && chosen !== '' && chosen === session.staffId;
		void go({ ...view, isMine: isOwn, doula: isOwn ? '' : chosen });
	}
	const readMonth = $derived(data?.filters.month);
	const isMonthRead = $derived(readMonth === shownMonth);

	const schedule = new PaginatedList<ScheduledVisit>({
		first: untrack(() => data?.page) ?? { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadPracticeSchedule(apiFetchWithSession, page.params.practiceId!, data!.filters, cursor);
			} catch {
				throw new Error(LOAD_MORE_FAILED);
			}
		},
		failureMessage: LOAD_MORE_FAILED
	});

	let filling = 0;
	async function fill() {
		const mine = ++filling;
		while (mine === filling && schedule.hasMore) {
			await schedule.loadMore();
			if (schedule.loadMoreError) return;
		}
	}

	$effect(() => {
		const landed = data;
		if (!landed) return;
		untrack(() => {
			schedule.reset(landed.page);
			now = landed.now;
			void fill();
		});
	});

	$effect(() => {
		rememberRecordNames(schedule.items.map((visit) => ({ engagementId: visit.engagementId, name: visit.clientName })));
	});

	let draftSearch = $state('');
	const needle = $derived(draftSearch.trim().toLocaleLowerCase());
	const monthVisits = $derived(isMonthRead ? schedule.items : []);
	const shownVisits = $derived(
		needle === '' ? monthVisits : monthVisits.filter((visit) => visit.clientName.toLocaleLowerCase().includes(needle))
	);
	const byDay = $derived(visitsByDay(shownVisits, timeZone));
	const days = $derived(byDay.keys().toArray().toSorted((a, b) => a.localeCompare(b)));
	const isCurrentMonth = $derived(shownMonth === currentMonth);

	const onlyDoulaId = $derived(isDoula(session) ? session.staffId : (doulas.length === 1 ? doulas[0]!.value : undefined));
	const hasManyDoulas = $derived(
		hasDoulaChoice(session) || schedule.items.some((visit) => visit.isOffEngagement || visit.staffId !== onlyDoulaId)
	);

	let isEarlierShown = $state(false);
	const earlierDays = $derived(isCurrentMonth ? days.filter((day) => day < today) : []);
	const upcomingDays = $derived(isCurrentMonth ? days.filter((day) => day >= today) : days);
	const earlierCount = $derived(earlierDays.reduce((total, day) => total + byDay.get(day)!.length, 0));
	const isTypeDrawn = $derived(view.type !== '' || new Set(monthVisits.map((visit) => visit.type)).size > 1);
	const isFullyLoaded = $derived(isMonthRead && !isReading && !schedule.hasMore);
	const isSearchDrawn = $derived(isSearchShown({ count: monthVisits.length, hasNextPage: schedule.hasMore, isSearching: needle !== '' }));

	const engagementHref = (visit: ScheduledVisit) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: visit.engagementId });
	const visitHref = (visit: ScheduledVisit) => `${engagementHref(visit)}#visit-${visit.visitId}`;
	const clockOf = (visit: ScheduledVisit) => scheduledVisitParts(visit.scheduledAt, timeZone, now).clock;
	const firstName = (name: string) => name.trim().split(/\s+/, 1)[0]!;
	const statusOf = (visit: ScheduledVisit) => {
		if (!hasManyDoulas) return `${clockOf(visit)}, ${visitTypeLabel(visit.type)}`;
		return `${clockOf(visit)}, ${visit.isOffEngagement ? NO_LONGER_ON_THIS_ENGAGEMENT : firstName(visit.staffName)}`;
	};

	let openVisit = $state<ScheduledVisit>();
	let isDialogOpen = $state(false);
	function openDialog(visit: ScheduledVisit) {
		openVisit = visit;
		isDialogOpen = true;
	}

	let pressedDay = $state('');
	function pressDay(day: string) {
		pressedDay = day;
		void showDay(day);
	}

	async function showDay(day: string) {
		if (isCurrentMonth && day < today) isEarlierShown = true;
		await tick();
		const heading = document.querySelector<HTMLElement>(`[id="day-${CSS.escape(day)}"]`);
		if (!heading) return;
		heading.tabIndex = -1;
		heading.scrollIntoView({ block: 'start' });
		heading.focus({ preventScroll: true });
	}

	// #3631: a Doula adds her own Visits, an Owner or an Admin anyone's.
	const canAdd = $derived(isDoula(session) || isDoulaPickerOffered);
	const zoneHint = $derived(zoneNote(timeZone, readerTimeZone(), now));
	let isAddOpen = $state(false);
	let addDay = $state('');
	function addOn(day = '') {
		addDay = day;
		savedMessage = '';
		isAddOpen = true;
	}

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
	// returns to the Visit's row.
	$effect(() => {
		if (isMoveOpen || !movingVisit || hasMoved) return;
		const visit = movingVisit;
		untrack(() => {
			movingVisit = undefined;
			document.querySelector<HTMLElement>(`a[href="${CSS.escape(visitHref(visit))}"]`)?.focus();
		});
	});

	let savedMessage = $state('');
	let landingDay = $state<string>();

	/*
	 * After a Visit is added or moved, the month it is in is drawn and read
	 * again, the list moves to its day, and a narrowing it would not pass is
	 * let go, so it shows at once. The write itself dropped every held read
	 * (ADR-0078), so this one read is the only one.
	 */
	async function land(scheduledAt: string, words: string, staffId?: string) {
		const day = dayIn(new Date(scheduledAt), timeZone);
		const month = monthOfDay(day);
		const isOwn = staffId === undefined || staffId === session.staffId;
		const next: ScheduleView = {
			month: month === currentMonth ? undefined : month,
			isMine: view.isMine && isOwn,
			doula: view.doula !== '' && view.doula === staffId ? view.doula : '',
			needsDoula: false,
			type: ''
		};
		clearTimeout(settleTimer);
		pendingMonth = undefined;
		draftSearch = '';
		savedMessage = words;
		landingDay = day;
		await (scheduleHref(basePath, next) === scheduleHref(basePath, view) ? invalidate(SCHEDULE_READ) : go(next));
	}

	$effect(() => {
		const day = landingDay;
		if (day === undefined || !isFullyLoaded || !byDay.has(day)) return;
		untrack(() => {
			landingDay = undefined;
			void showDay(day);
		});
	});

	const waitingCount = $derived(data?.page.offEngagementCount ?? 0);
	const narrowCount = $derived([view.doula !== '', view.type !== '', view.isMine, view.needsDoula].filter(Boolean).length);
	const isNeedsDoulaDrawn = $derived(isDoulaPickerOffered && (waitingCount > 0 || view.needsDoula));
	const narrowControls = $derived([isDoulaFilterDrawn, isTypeDrawn, isNeedsDoulaDrawn].filter(Boolean).length);
	const hasFilter = $derived(isScheduleNarrowed(view) || needle !== '');
	const emptyWords = $derived(hasFilter ? 'No Visits match' : `No Visits in ${monthTitle(shownMonth).split(' ', 1)[0]}`);
	const emptyAction = $derived<EmptyStateAction | undefined>(
		hasFilter ? { label: showAllLabel('Visits'), href: scheduleHref(basePath, { isMine: false, doula: '', needsDoula: false, type: '', month: view.month }) } : undefined
	);
</script>

{#snippet searchField()}
	{#if isSearchDrawn}
		<TextInput pill ariaLabel="Client" type="search" maxlength={100} autocomplete="off" value={draftSearch} onInput={(value) => (draftSearch = value)} />
	{/if}
{/snippet}

{#snippet filters()}
	<FilterRow action={basePath} label="Which Visits" onSubmit={(event) => event.preventDefault()} search={searchField} {narrow} {narrowCount} {narrowControls} />
{/snippet}

{#snippet narrow()}
		{#if isDoulaFilterDrawn}
			<Select
				pill
				ariaLabel="Doula"
				name="doula"
				options={doulaOptions}
				value={doulaValue}
				disabled={isDoulaPickerOffered && (!data || data.isRosterUnavailable)}
				onChange={onDoulaChange}
			/>
		{/if}
		{#if isTypeDrawn}
			<Select
				pill
				ariaLabel="Type"
				name="type"
				options={SCHEDULE_TYPE_OPTIONS}
				value={view.type}
				onChange={(type) => void go({ ...view, type: type as ScheduleType })}
			/>
		{/if}
		{#if isNeedsDoulaDrawn}
			<Link
				href={scheduleHref(basePath, { ...view, needsDoula: !view.needsDoula })}
				label="Needs a Doula"
				variant="box"
				pressed={view.needsDoula}
				onClick={(event) => {
					event.preventDefault();
					void go({ ...view, needsDoula: !view.needsDoula });
				}}
			/>
		{/if}
{/snippet}

{#snippet dayGroup(day: string)}
	<section class="day" aria-labelledby="day-{day}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<div class="day-head">
			<Heading level={2} variant="section" id="day-{day}" text={dayHeading(day, today)} />
			{#if canAdd && day === pressedDay}
				<Button label={`Add a Visit, ${dayWords(day)}`} icon="plus" iconOnly variant="secondary" onClick={() => addOn(day)} />
			{/if}
		</div>
		<ul>
			{#each byDay.get(day)! as visit (visit.visitId)}
				<li>
					<ListRow
						href={visitHref(visit)}
						name={visit.clientName}
						status={statusOf(visit)}
						onClick={(event) => {
							event.preventDefault();
							openDialog(visit);
						}}
					>
						{#snippet lead()}
							{#if hasManyDoulas}
								<Avatar size="md" personId={visit.staffId} />
							{:else}
								<Avatar size="md" personId={visit.engagementId} />
							{/if}
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}

{#snippet list()}
	{#if hasReadFailed}
		<ReadFailure message={LOAD_FAILED} onRetry={onRetry} />
	{:else if !data || !isMonthRead}
		<Skeleton variant="row" lines={6} label="Loading your schedule" />
	{:else}
		{#if savedMessage}
			<div class="saved"><Notice variant="status" message={savedMessage} /></div>
		{/if}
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
		{#if schedule.loadMoreError}
			<Notice message={schedule.loadMoreError} variant="error" />
			<Button label="Try again" onClick={fill} />
		{:else if isFullyLoaded && days.length === 0}
			<EmptyState message={emptyWords} action={emptyAction} />
		{:else if !isFullyLoaded}
			<Skeleton variant="row" lines={2} label="Loading more Visits" />
		{/if}
	{/if}
{/snippet}

{#snippet detail()}
	<MonthCalendar
		month={shownMonth}
		{today}
		{timeZone}
		{now}
		{byDay}
		{hasManyDoulas}
		isBusy={!isFullyLoaded}
		{isCurrentMonth}
		onPage={pageMonth}
		onToday={backToToday}
		onOpen={openDialog}
		onShowDay={pressDay}
		onAddOn={canAdd ? addOn : undefined}
	/>
{/snippet}

{#snippet actions()}
	<Button label="Add a Visit" icon="plus" onClick={() => addOn()} />
{/snippet}

<svelte:document onvisibilitychange={refreshNow} />

<TwoLayer
	title="Schedule"
	actions={canAdd ? actions : undefined}
	intro={filters}
	{list}
	{detail}
	hasSelection={false}
	isPanelAlwaysShown
	listHref={basePath}
	listLabel="Schedule"
/>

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
		{practiceId}
		callerStaffId={session.staffId}
		canName={isDoulaPickerOffered}
		{timeZone}
		{now}
		{zoneHint}
		day={addDay}
		onAdded={({ scheduledAt, staffId }) => (scheduledAt ? land(scheduledAt, 'Visit added', staffId) : undefined)}
	/>
{/if}

<MoveVisitDrawer
	bind:open={isMoveOpen}
	{practiceId}
	visit={movingVisit}
	description={movingVisit ? `${movingVisit.clientName}, ${whenWords(movingVisit.scheduledAt, timeZone, now)}` : undefined}
	{timeZone}
	{zoneHint}
	onMoved={({ scheduledAt }) => {
		hasMoved = true;
		return scheduledAt ? land(scheduledAt, 'Visit moved', movingVisit?.staffId) : undefined;
	}}
/>

<style>
	@layer components {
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
			margin-block-end: var(--space-group);
		}

		.saved {
			margin-block-end: var(--space-group);
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.earlier {
			margin-block-end: var(--space-group);
		}
	}
</style>
