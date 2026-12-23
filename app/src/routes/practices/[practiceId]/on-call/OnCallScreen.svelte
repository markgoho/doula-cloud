<script lang="ts">
	/*
	 * Who is on call (#1093, #3669). The question an agency owner asks every
	 * evening -- who is on call tonight, and is anyone covering two births at
	 * once -- with a hole shown as a hole, and as the button that fills it.
	 *
	 * Tonight first, then one timeline: each birth over the days, or each
	 * Doula. The controls are real controls that apply when changed; the
	 * address is the state, so Back and a shared link open the same view
	 * (`onCallHref`). Typed days still wait for Apply.
	 *
	 * What a reader sees is the BFF's answer and nothing more: a contractor
	 * Doula's roster carries only births she is on, decided in the query, so
	 * this screen hides nothing and needs to hide nothing. The roster is one
	 * whole answer for the days chosen, never a page of one.
	 */
	import { beforeNavigate, goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick, untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { THIS_WEEK, addDays, isCalendarDay, rangeErrors as rangeErrorsOf, type RangeErrors } from '#lib/dayRange.js';
	import { focusResultAfterChange } from '#lib/listFocus.svelte.js';
	import { rowLinkLabeler } from '#lib/rowLinkLabel.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { daysWords } from '#lib/dayRange.js';
	import { formatCalendarWeekdayDay, weeksAlong } from '#lib/dates.js';
	import { keepListReturn, restoreList, type ListReturn } from '#lib/listReturn.js';
	import {
		ON_CALL_READ,
		DEFAULT_ON_CALL_DAYS,
		nextDaysLabel,
		MOST_ON_CALL_DAYS,
		SHORT_ON_CALL_DAYS,
		TONIGHT_DAYS,
		onCallDaysOf,
		onCallEmptyNextStep,
		onCallEmptyWords,
		onCallFromToday,
		onCallHref,
		onCallLimits,
		onCallStep,
		onCallViewFromParameters,
		ownStartWords,
		personWords,
		type OnCallBy,
		type OnCallDaysChoice,
		type OnCallView,
		type RosterDoula,
		type RosterWindow
	} from '#lib/onCall.js';
	import { journeyHref } from '#lib/cannotBeReached.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { canNarrowToMine, hasDoulaChoice, isAmbientContractor, isDoula, isOwnerOrAdmin } from '#lib/roles.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { onCallClockOf, onCallDayOf } from '#lib/onCallClock.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { backupBirths } from '#lib/findBackup.js';
	import { holeTarget, type HoleTarget } from '#lib/availableDoulas.js';
	import { axisLabels, barDoulas, barScale, barSegments, isHole, shortDay, spanList, type BarSegment } from '#lib/onCallBar.js';
	import { doulaLanes, tonightOf, type LaneItem } from '#lib/onCallTimeline.js';
	import { fitLabel, fontOf, forgetMeasured, nameCandidates, repeatedFirstNames } from '#lib/textFit.js';
	import { hueOfPerson } from '#lib/personHue.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import DateStepper from '#lib/components/molecules/DateStepper.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import AvailableDoulasDrawer from '#lib/components/organisms/AvailableDoulasDrawer.svelte';
	import OnCallBar from '#lib/components/organisms/OnCallBar.svelte';
	import OnCallDoulas from '#lib/components/molecules/OnCallDoulas.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import type { EmptyStateAction } from '#lib/components/molecules/EmptyState.svelte';
	import FindBackupDrawer from './FindBackupDrawer.svelte';
	import type { PracticeSession } from '../+layout.js';
	import type { OnCallPageData } from './+page.js';

	/*
	 * `data` is the read once it lands (#2255). Until then the screen draws
	 * what the URL and the session already say -- the controls -- and a row
	 * skeleton where the births will land.
	 */
	let {
		data,
		isReading = false,
		hasReadFailed = false,
		onRetry = async () => {}
	}: {
		data?: OnCallPageData;
		// The page's read is running, so `data` is still the one before it.
		isReading?: boolean;
		// The page's read failed in a way that may work a second time
		// (`+page.svelte`); `onRetry` runs it again.
		hasReadFailed?: boolean;
		onRetry?: () => Promise<void>;
	} = $props();

	const LOAD_FAILED = 'Who is on call did not load.';
	const ANY_DOULA = 'Any Doula';
	const NO_DOULA = 'No Doula';
	const UNKNOWN_DOULA = 'that Doula';

	// jscpd:ignore-start -- the lines a Practice-wide list opens with: its own path, and the session's zone and role, each read through its own route's typed `resolve` and `page`
	const practiceId = $derived(page.params.practiceId!);
	const basePath = $derived(resolve('/practices/[practiceId]/on-call', { practiceId: page.params.practiceId! }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	// The Practice's own zone (ADR-0036): every day and time on this screen is read in it, never the reader's.
	const timeZone = $derived(session.timezone);
	const clock = $derived(onCallClockOf(session));
	const canMine = $derived(canNarrowToMine(session));
	// jscpd:ignore-end
	// Owner and Admin only: the Doula picker and "Needing cover" are what the BFF serves them alone.
	const isOwnerView = $derived(isOwnerOrAdmin(session));
	const view = $derived(
		onCallViewFromParameters(page.url.searchParams, canMine, isOwnerView ? undefined : { staffId: session.staffId })
	);
	const viewKey = (of: OnCallView) => onCallHref('', of);
	// What the act that led here did (#2934), read once while this screen renders; the streamed read re-renders it.
	const outcome = untrack(() => takeOutcome(page.url));
	const canRecordGap = $derived(isDoula(session) || isOwnerView);
	const recordGapHref = $derived(
		journeyHref(practiceId, 'doula', { back: viewKey(view).replace(/^\?/, ''), doula: isOwnerView ? view.doula : '' })
	);
	const wantedKey = $derived(viewKey(view));
	const isSolo = $derived(!hasDoulaChoice(session));

	/*
	 * The instant "Tonight" is read from: the landed read's own, so a heading
	 * and the days cannot disagree, and a fresh one when the tab comes back to
	 * the front, so a heading left open past the changeover does not keep saying it.
	 */
	let now = $state(untrack(() => data?.now) ?? new Date());
	function refreshNow() {
		if (document.visibilityState === 'visible') now = new Date();
	}
	const today = $derived(onCallDayOf(now, clock));
	const calendarToday = $derived(dayIn(now, timeZone));

	const roster = $derived(data?.roster);
	let knownDoulas = $state.raw<RosterDoula[]>(untrack(() => data?.roster?.doulas ?? []));
	$effect(() => {
		const landed = data;
		if (landed) now = landed.now;
		const doulas = landed?.roster?.doulas;
		if (doulas) untrack(() => (knownDoulas = doulas));
	});
	const doulaNameOf = (id: string) => (id === session.staffId ? 'you' : (knownDoulas.find((doula) => doula.staffId === id)?.name ?? UNKNOWN_DOULA));

	const readFailure = $derived(hasReadFailed ? LOAD_FAILED : '');
	const isReadLanded = $derived(data !== undefined && viewKey(data.view) === wantedKey);

	/*
	 * Leaving this entry keeps how far down she was and the birth she left
	 * for (`keepListReturn`); Back puts her where she was, with focus on that
	 * row. The place is held until the read for this entry lands, and any move
	 * before it lands drops it.
	 */
	let heldReturn: ListReturn | undefined;
	let navigations = 0;
	keepListReturn({
		id: 'on-call-list',
		pagesLoaded: () => 1,
		rowOf: (to) => to.pathname.split('/engagements/', 2)[1]?.split('/', 1)[0],
		restore: (back) => {
			if (readFailure) return;
			heldReturn = back;
			if (!isReading && isReadLanded) void restoreReturn(back);
		}
	});
	beforeNavigate(() => {
		heldReturn = undefined;
		navigations += 1;
	});

	async function restoreReturn(back: ListReturn) {
		heldReturn = undefined;
		await restoreList(back, {
			pagesLoaded: () => 1,
			navigations: () => navigations,
			loadMore: async () => false,
			inFlight: () => Promise.resolve(),
			rowLink
		});
		if (back.rowId) rowLink(back.rowId)?.closest('li')?.scrollIntoView({ block: 'nearest' });
	}

	const rowDomId = (engagementId: string) => `on-call-row-${engagementId}`;

	function rowLink(engagementId: string): HTMLElement | undefined {
		return document.querySelector<HTMLElement>(`#${rowDomId(engagementId)} a`) ?? undefined;
	}

	$effect(() => {
		if (hasReadFailed) heldReturn = undefined;
	});
	$effect(() => {
		if (!data) return;
		untrack(() => {
			if (heldReturn) void restoreReturn(heldReturn);
		});
	});

	/*
	 * What the typed days hold before Apply, put back in step with the address
	 * after every navigation. "Choose days" opens the From and To fields; a
	 * range the address names that is not one is said in place, beside them.
	 */
	let draftChoice = $state<OnCallDaysChoice>('30');
	let fromValue = $state('');
	let toValue = $state('');
	let rangeErrors = $state<RangeErrors>({});

	const PRESET_OF_CHOICE = { tonight: TONIGHT_DAYS, '7': SHORT_ON_CALL_DAYS, week: THIS_WEEK, '30': DEFAULT_ON_CALL_DAYS, choose: DEFAULT_ON_CALL_DAYS } as const;
	const presetOf = (choice: OnCallDaysChoice) => PRESET_OF_CHOICE[choice];
	const limits = $derived(onCallLimits(today));
	const choiceOf = (of: OnCallView): OnCallDaysChoice => {
		if (of.chosen) return 'choose';
		if (of.preset === TONIGHT_DAYS) return 'tonight';
		if (of.preset === THIS_WEEK) return 'week';
		return of.preset === SHORT_ON_CALL_DAYS ? '7' : '30';
	};

	// The key of the days a step landed on: the fields stay shut for them, so the controls do not move.
	let steppedKey: string | undefined;
	let isStepped = $state(false);

	function seedDrafts() {
		isStepped = view.chosen !== undefined && (isStepped || steppedKey === wantedKey);
		steppedKey = undefined;
		draftChoice = choiceOf(view);
		const shown = view.chosen ?? onCallDaysOf(view, today).days!;
		fromValue = shown.from;
		toValue = shown.to;
		rangeErrors = view.chosen ? rangeErrorsOf(view.chosen.from, view.chosen.to, limits) : {};
	}
	seedDrafts();
	$effect(() => {
		const refused = data?.rangeErrors;
		if (refused) rangeErrors = refused;
	});
	let datesElement = $state<HTMLElement>();
	focusResultAfterChange({
		seed: seedDrafts,
		wantedKey: () => wantedKey,
		isLanded: () => isReadLanded,
		isOwnChange: () => changeApplies > 0,
		focus: () => datesElement?.focus()
	});

	// Picking "Choose days" starts its fields on the days the choice before it showed.
	function chooseDays(choice: OnCallDaysChoice) {
		isStepped = false;
		if (choice === 'choose' && draftChoice !== 'choose') {
			const shown = onCallDaysOf({ preset: presetOf(draftChoice) }, today).days!;
			fromValue = shown.from;
			toValue = shown.to;
		}
		draftChoice = choice;
	}

	// While the days typed are refused, the rows still answer the days before them, so none are drawn.
	const isRangeRefused = $derived(Boolean(rangeErrors.from || rangeErrors.to));
	const isRosterDrawn = $derived(!readFailure && !data?.rangeErrors && !isRangeRefused);
	const isChoosingDays = $derived(draftChoice === 'choose' && !isStepped);

	// Moves a change of control began and has not finished: the list lands without taking focus from the control.
	let changeApplies = 0;
	async function show(href: string, mode?: { replace: boolean }) {
		if (mode) changeApplies += 1;
		try {
			await goto(href, mode && { replaceState: mode.replace, reset: false });
		} finally {
			if (mode) changeApplies -= 1;
		}
	}

	// Whatever held focus may be gone once the controls change (the Earlier arrow at today, "Today"): the days shown take it.
	async function keepFocus() {
		await tick();
		const held = document.activeElement;
		if (!held || held === document.body || !held.isConnected) datesElement?.focus();
	}

	async function change(to: OnCallView) {
		await show(onCallHref(basePath, to), { replace: false });
		await keepFocus();
	}

	function onDaysChange(value: string) {
		const choice = value as OnCallDaysChoice;
		chooseDays(choice);
		if (choice === 'choose') return;
		rangeErrors = {};
		void change({ ...view, preset: presetOf(choice), chosen: undefined });
	}

	const doulaValue = $derived(view.isMine ? session.staffId! : view.doula);
	function onDoulaChange(value: string) {
		void change({ ...view, isMine: false, doula: value });
	}

	const isBirthsShown = $derived(view.by === 'births');
	function onByChange(by: OnCallBy) {
		void change({ ...view, by, needsCover: by === 'births' && view.needsCover });
	}
	const byOptions = [
		{ value: 'births' as const, label: 'Births' },
		{ value: 'doulas' as const, label: 'Doulas' }
	];

	const shownDays = $derived(onCallDaysOf(view, today).days);
	const shortRange = (days: { from: string; to: string }) => (days.from === days.to ? shortDay(days.from) : `${shortDay(days.from)} to ${shortDay(days.to)}`);
	const rangeLine = $derived(shownDays ? shortRange(shownDays) : '');
	const daysOptions = $derived<readonly { value: OnCallDaysChoice; label: string }[]>([
		{ value: 'tonight', label: 'Tonight' },
		{ value: '7', label: nextDaysLabel(SHORT_ON_CALL_DAYS) },
		{ value: 'week', label: 'This week' },
		{ value: '30', label: nextDaysLabel(DEFAULT_ON_CALL_DAYS) },
		{ value: 'choose', label: isStepped ? rangeLine : 'Choose days' }
	]);

	// The typed days are checked here first; the BFF's refusal of the same days is the second check.
	function problemsOfDraft(): RangeErrors {
		return draftChoice === 'choose' ? rangeErrorsOf(fromValue, toValue, limits) : {};
	}

	async function applyTyped(event: SubmitEvent) {
		event.preventDefault();
		const problems = problemsOfDraft();
		if (problems.from || problems.to) {
			rangeErrors = problems;
			await tick();
			document.querySelector<HTMLInputElement>(problems.from ? 'input[name="from"]' : 'input[name="to"]')?.focus();
			return;
		}
		rangeErrors = {};
		await show(onCallHref(basePath, { ...view, chosen: { from: fromValue, to: toValue } }));
	}

	// The days one step each way from the ones the rows show.
	const earlier = $derived(onCallStep(view, -1, today));
	const later = $derived(onCallStep(view, 1, today));
	const fromToday = $derived(onCallFromToday(view, today));
	async function step(event: MouseEvent, to: OnCallView | undefined) {
		event.preventDefault();
		if (!to) return;
		steppedKey = isChoosingDays ? undefined : viewKey(to);
		await show(onCallHref(basePath, to), { replace: false });
		await keepFocus();
	}

	const isDoulaFilterDrawn = $derived((isOwnerView && (hasDoulaChoice(session) || view.doula !== '')) || (canMine && hasDoulaChoice(session)));
	const doulaOptions = $derived.by(() => {
		const own = { value: session.staffId ?? '', label: 'You' };
		const others = isOwnerView ? knownDoulas.filter((doula) => doula.staffId !== session.staffId).map((doula) => ({ value: doula.staffId, label: doula.name })) : [];
		const list = isOwnerView && knownDoulas.some((doula) => doula.staffId === session.staffId) ? [own, ...others] : (isOwnerView ? others : [own]);
		return [{ value: '', label: ANY_DOULA }, ...list];
	});
	const isCoverOffered = $derived(
		hasDoulaChoice(session) || view.needsCover || (roster?.windows.some((window) => window.gaps.length > 0) ?? false)
	);
	const isNeedsCoverDrawn = $derived(isOwnerView && isBirthsShown && isCoverOffered);

	const say = (day: string) => formatCalendarWeekdayDay(day, timeZone, now);
	const engagementHref = (row: { engagementId: string }) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: row.engagementId });
	const handoffHref = (row: { engagementId: string }) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]/handoff', { practiceId, engagementId: row.engagementId });
	const birthHref = (row: { engagementId: string }) => `${engagementHref(row)}#on-call`;
	$effect(() => {
		rememberRecordNames((roster?.windows ?? []).map((row) => ({ engagementId: row.engagementId, name: row.clientName })));
	});

	// A Client's link adds the due date only once another birth in the roster is hers, so two links of one Client stay apart.
	const rowLinkLabel = $derived(
		rowLinkLabeler(
			roster?.windows ?? [],
			(row) => row.clientName,
			(row) => (row.dueDate ? say(row.dueDate) : '')
		)
	);

	const dueOf = (day: string | null | undefined) => {
		if (!day) return;
		if (day === calendarToday) return { day, label: 'Due today' };
		return { day, label: day === addDays(calendarToday, 1) ? 'Due tomorrow' : `Due ${shortDay(day)}` };
	};
	const weeksOf = (row: RosterWindow) => {
		const weeks = row.dueDate ? weeksAlong(row.dueDate, timeZone, now) : undefined;
		return weeks === undefined ? '' : `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
	};
	const births = $derived(
		(roster?.windows ?? []).map((row) => ({
			row,
			segments: barSegments(
				{
					window: row.window,
					doulas: barDoulas(row.onCall),
					gaps: row.gaps
				},
				{ today, from: roster!.from, to: roster!.to, clock, clientHueId: isSolo ? row.engagementId : undefined }
			),
			due: dueOf(row.dueDate),
			weeks: weeksOf(row)
		}))
	);
	const isEmpty = $derived(roster !== undefined && roster.windows.length === 0);
	const noDueRows = $derived(isBirthsShown ? (roster?.noWindow ?? []) : []);
	const hasDuePin = $derived(births.some((birth) => birth.due && birth.due.day >= roster!.from && birth.due.day <= roster!.to));
	const AXIS_LABEL_IN_REM = 4;
	const LABEL_ROOM_IN_REM = 2.25;
	let trackWidth = $state(0);
	let timelineElement = $state<HTMLElement>();
	let measure = $state.raw({ font: '', rem: 16 });
	$effect(() => {
		if (!timelineElement || !roster || trackWidth === 0) return;
		const element = timelineElement;
		const read = () => {
			forgetMeasured();
			measure = { font: fontOf(element.querySelector('.name') ?? element), rem: Number(getComputedStyle(document.documentElement).fontSize.replace('px', '')) };
		};
		read();
		void document.fonts.ready.then(read);
	});
	const labelOf = (labels: readonly string[], widthShare: number) => fitLabel(labels, (widthShare / 100) * trackWidth - LABEL_ROOM_IN_REM * measure.rem, measure.font);
	const laneNames = (lane: { items: readonly { kind: string; label: string }[] }) => repeatedFirstNames(lane.items.filter((item) => item.kind === 'birth').map((item) => item.label));
	const shownOn = (item: LaneItem, repeated: ReadonlySet<string>) =>
		labelOf(item.kind === 'birth' ? nameCandidates(item.label, repeated) : [item.label], spanOf(item.start, item.end).width);
	const unnamedOn = (items: readonly LaneItem[], repeated: ReadonlySet<string>) => {
		if (trackWidth === 0) return [];
		return Map.groupBy(items, (item) => item.key.split(':', 1)[0]!)
			.entries()
			.filter(([, own]) => own.some((item) => shownOn(item, repeated) === ''))
			.map(([id, own]) => ({ id, label: own[0]!.label, days: spanList(own) }))
			.toArray();
	};
	const scale = $derived(roster && barScale(isBirthsShown ? births.flatMap((birth) => birth.segments) : [], roster.from, roster.to, trackWidth));
	const axis = $derived(roster && scale ? axisLabels(roster.from, roster.to, today, scale, { lane: trackWidth, label: AXIS_LABEL_IN_REM * measure.rem }) : []);

	const emptyAction = $derived.by((): EmptyStateAction | undefined => {
		if (!data) return undefined;
		const next = onCallEmptyNextStep(data.view, roster?.nextBirth, onCallDaysOf(data.view, today).days);
		return next ? { label: next.label, href: onCallHref(basePath, next.view) } : undefined;
	});
	const emptyWords = $derived(
		onCallEmptyWords({
			isMine: data?.view.isMine || (data?.view.doula !== '' && data?.view.doula === session.staffId),
			doulaName: data && data.view.doula !== '' && data.view.doula !== session.staffId ? doulaNameOf(data.view.doula) : undefined,
			needsCover: data?.view.needsCover
		})
	);

	const COVERED_SHOWN = 6;
	const tonight = $derived(tonightOf(data?.tonight, session.staffId));
	const hasTonight = $derived(tonight.covered.length > 0 || tonight.nobody.length > 0);
	let isShowingAllCovered = $state(false);
	let cardsElement = $state<HTMLElement>();
	const shownCovered = $derived(isShowingAllCovered ? tonight.covered : tonight.covered.slice(0, COVERED_SHOWN));
	const hiddenCovered = $derived(tonight.covered.length - shownCovered.length);
	async function showAllCovered() {
		isShowingAllCovered = true;
		await tick();
		cardsElement?.querySelectorAll<HTMLElement>('li[tabindex]')[COVERED_SHOWN]?.focus();
	}

	let isHoleOpen = $state(false);
	let hole = $state<HoleTarget>();
	let holeDescription = $state('');
	let isBackupOpen = $state(false);
	let backupSpan = $state({ start: '', end: '' });
	const backupFor = $derived(backupBirths(births.map((birth) => ({ ...birth.row, segments: birth.segments })), backupSpan));

	const describeBirth = (row: RosterWindow) =>
		[weeksOf(row), row.dueDate ? `due ${shortDay(row.dueDate)}` : ''].filter(Boolean).join(', ');

	function fill(row: RosterWindow, segment: Pick<BarSegment, 'kind' | 'start' | 'end' | 'gapIds'>) {
		if (isSolo && segment.kind === 'away') {
			backupSpan = { start: segment.start, end: segment.end };
			isBackupOpen = true;
			return;
		}
		hole = holeTarget(practiceId, clock, row, segment);
		holeDescription = describeBirth(row);
		isHoleOpen = true;
	}
	const fillLabel = (segment: Pick<BarSegment, 'kind'>) => (isSolo && segment.kind === 'away' ? 'Find a backup' : 'Add a Doula');
	const refreshRead = () => invalidate(ON_CALL_READ);

	function fillTonight(row: RosterWindow) {
		const segment = barSegments(
			{
				window: row.window,
				doulas: barDoulas(row.onCall),
				gaps: row.gaps
			},
			{ today, from: today, to: today, clock }
		).find((each) => isHole(each));
		if (segment) fill(row, segment);
	}
	const tonightGapKind = (row: RosterWindow) => (isSolo && row.gaps.length > 0 ? 'away' : 'nobody');

	// A contractor's roster holds only her own births, so a colleague's days say nothing of being free.
	const isFreeDoula = (doula: RosterDoula) => doula.births.length === 0 && doula.unreachable.length === 0;
	const isFilteredToDoula = $derived(view.isMine || view.doula !== '');
	const lanes = $derived(
		roster && !isBirthsShown
			? doulaLanes(roster, clock, today).filter((each) => !isFilteredToDoula || each.staffId === doulaValue)
			: []
	);
	const freeDoulas = $derived(
		isFilteredToDoula || isAmbientContractor(session) ? [] : (roster?.doulas ?? []).filter((doula) => isFreeDoula(doula))
	);
	const hasLanes = $derived(lanes.length > 0);
	const days = $derived(roster ? Math.round((Date.parse(roster.to) - Date.parse(roster.from)) / 86_400_000) + 1 : 1);
	const shareOf = (start: string) => ((Date.parse(start) - Date.parse(roster!.from)) / 86_400_000 / days) * 100;
	const spanOf = (start: string, end: string) => ({ left: shareOf(start), width: ((Date.parse(end) - Date.parse(start)) / 86_400_000 + 1) / days * 100 });
	const nameOf = (staffId: string, name: string) => personWords(staffId, name, session.staffId, true);
</script>

{#snippet axisRow()}
	<div class="row axis-row" aria-hidden="true">
		<div class="client"></div>
		<div class="track" bind:clientWidth={trackWidth}>
			<div class="axis">
				{#each axis as label (label.day)}
					<span style:inset-inline-start="min({label.left}%, calc(100% - 3.5rem))">{label.label}</span>
				{/each}
			</div>
		</div>
	</div>
{/snippet}

{#snippet typed()}
	<!-- stacked-form:ignore: the one GET narrowing form: From, To and Apply side by side, not a stack of questions -->
	<form class="typed" method="get" action={basePath} onsubmit={applyTyped} novalidate>
		<!-- eslint-disable svelte/no-restricted-html-elements -- a hidden input carries the rest of the narrowing through a form that has no JavaScript, which no atom draws -->
		<input type="hidden" name="show" value={view.by === 'doulas' ? 'doulas' : undefined} disabled={view.by !== 'doulas'} />
		<input type="hidden" name="doula" value={doulaValue} disabled={doulaValue === ''} />
		<input type="hidden" name="cover" value="needed" disabled={!view.needsCover} />
		<!-- eslint-enable svelte/no-restricted-html-elements -->
		<DateRangeFields
			bind:from={fromValue}
			bind:to={toValue}
			fromError={rangeErrors.from}
			toError={rangeErrors.to}
			hint={`Both days are included. Up to ${MOST_ON_CALL_DAYS} days, starting today or later.`}
			earliest={today}
			latest={isCalendarDay(fromValue) ? addDays(fromValue, MOST_ON_CALL_DAYS - 1) : undefined}
		/>
		<Button label="Apply" type="submit" variant="secondary" />
	</form>
{/snippet}

{#snippet controls()}
	<div class="controls">
		<DateStepper
			label="Days shown"
			dates={rangeLine}
			earlier={{
				href: onCallHref(basePath, earlier?.view ?? view),
				label: earlier ? `Earlier, ${daysWords(earlier.days, timeZone, now)}` : 'Earlier',
				isDisabled: !earlier
			}}
			later={{
				href: onCallHref(basePath, later?.view ?? view),
				label: later ? `Later, ${daysWords(later.days, timeZone, now)}` : 'Later',
				isDisabled: !later
			}}
			onStep={(event, direction) => step(event, direction === 'earlier' ? earlier?.view : later?.view)}
			bind:datesElement
		/>
		<Select pill ariaLabel="Days" name="days" options={daysOptions} value={isStepped ? 'choose' : draftChoice} onChange={onDaysChange} />
		{#if fromToday}
			<Link href={onCallHref(basePath, fromToday)} label="Today" variant="outline" onClick={(event) => step(event, fromToday)} />
		{/if}
		{#if isDoulaFilterDrawn}
			<Select pill ariaLabel="Doula" name="doula" options={doulaOptions} disabled={isOwnerView && knownDoulas.length === 0} value={doulaValue} onChange={onDoulaChange} />
		{/if}
		{#if isNeedsCoverDrawn}
			<CheckboxGroup
				name="cover"
				options={[{ value: 'needed', label: 'Needing cover' }]}
				value={view.needsCover ? ['needed'] : []}
				onChange={(chosen) => void change({ ...view, needsCover: chosen.length > 0 })}
			/>
		{/if}
	</div>
	{#if isChoosingDays}{@render typed()}{/if}
{/snippet}

{#snippet tonightSection()}
	<section class="tonight">
		<Heading level={2} text="Tonight" />
		<ul class="cards" bind:this={cardsElement}>
			{#each tonight.nobody as row (row.engagementId)}
				{@const kind = tonightGapKind(row)}
				<li class="card gap">
					<span class="name">{row.clientName}</span>
					<span class="alert"><Icon name="warning" size={20} weight="fill" />{kind === 'away' ? 'Away' : 'Nobody on call'}</span>
					{#if isOwnerView}
						<Button
							label={fillLabel({ kind })}
							ariaLabel={`${fillLabel({ kind })}, ${row.clientName}`}
							variant="secondary"
							onClick={() => fillTonight(row)}
						/>
					{/if}
				</li>
			{/each}
			{#each shownCovered as { row, holders } (row.engagementId)}
				<li class="card" tabindex="-1">
					<span class="name">{row.clientName}</span>
					<span class="muted">
						{#if isSolo}{describeBirth(row)}{:else}<OnCallDoulas doulas={holders} readerId={session.staffId} />{/if}
					</span>
				</li>
			{/each}
		</ul>
		{#if hiddenCovered > 0}
			<div><Button label={`Show ${hiddenCovered} more`} variant="text" onClick={showAllCovered} /></div>
		{/if}
	</section>
{/snippet}

{#snippet handoff(row: { engagementId: string; clientName: string })}
	<span class="handoff"><Link href={handoffHref(row)} label="Handoff" ariaLabel={`Handoff, ${row.clientName}`} /></span>
{/snippet}

{#snippet births_()}
	{#if isEmpty}
		<EmptyState message={emptyWords} action={emptyAction} />
	{:else}
		{@render axisRow()}
		<ol class="rows"aria-label={`Births on call (${births.length})`}>
			{#each births as birth (birth.row.engagementId)}
				<li class="row" id={rowDomId(birth.row.engagementId)}>
					<div class="client with-handoff">
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the Client's name is the row's link in the card's own plain weight, as on the Clients page, which the Link atom's underlined variants do not draw -->
						<a class="name" href={birthHref(birth.row)} aria-label={rowLinkLabel(birth.row)}>{birth.row.clientName}</a>
						{#if birth.weeks || birth.row.dueDate}
							<span class="muted">{[birth.weeks, birth.row.dueDate ? `due ${shortDay(birth.row.dueDate)}` : ''].filter(Boolean).join(', ')}</span>
						{/if}
						{#if birth.row.ownStart}<span class="muted">{ownStartWords(birth.row.ownStart)}</span>{/if}
						{@render handoff(birth.row)}
					</div>
					<div class="track">
						<OnCallBar
							name={birth.row.clientName}
							segments={birth.segments}
							from={roster!.from}
							to={roster!.to}
							{today}
							{isSolo}
							due={birth.due}
							isPinOnly
							{scale}
							{fillLabel}
							onFill={isOwnerView ? (segment) => fill(birth.row, segment) : undefined}
						/>
					</div>
				</li>
			{/each}
		</ol>
	{/if}
	{#if noDueRows.length > 0}
		<ul class="rows"aria-label="Births with no due date">
			{#each noDueRows as row (row.engagementId)}
				<li class="row">
					<div class="client with-handoff">
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the Client's name is the row's link in the card's own plain weight -->
						<a class="name" href={engagementHref(row)}>{row.clientName}</a>
						<span class="muted">{row.doulas?.map((doula) => doula.name).join(', ') || NO_DOULA}</span>
						{@render handoff(row)}
					</div>
					<div class="track">
						<Link href={engagementHref(row)} label="Add due date" ariaLabel={`Add due date, ${row.clientName}`} variant="outline" icon="plus" />
					</div>
				</li>
			{/each}
		</ul>
	{/if}
	{#if hasDuePin}
		<span class="key"><span class="pin" aria-hidden="true"></span>Due date</span>
	{/if}
{/snippet}

{#snippet doulas()}
	{#if hasLanes}
		{@render axisRow()}
		<ul class="rows"aria-label="Doulas">
			{#each lanes as lane (lane.staffId)}
				{@const repeated = laneNames(lane)}
				{@const unnamed = unnamedOn(lane.items, repeated)}
				<li class="row">
					<div class="client who-row">
						<Avatar personId={lane.staffId} pictureOf={lane.staffId} size="md" />
						<span class="name">{nameOf(lane.staffId, lane.name)}</span>
					</div>
					<div class="track" style:--lanes={lane.laneCount}>
						<ul class="lane">
							{#each lane.items as item (item.key)}
								{@const span = spanOf(item.start, item.end)}
								{@const shown = shownOn(item, repeated)}
								{@const isClipped = shown !== item.label}
								<!-- a stretch with part of its name takes focus to say it; one with none is written under the lane -->
								<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
								<li
									class="item {item.kind}"
									class:end={span.left > 50}
									class:bare={shown === ''}
									tabindex={isClipped && shown !== '' ? 0 : undefined}
									style:--item-bg={item.kind === 'away' ? undefined : `var(--color-person-${hueOfPerson(lane.staffId)})`}
									style:--item-fg={item.kind === 'away' ? undefined : `var(--color-on-person-${hueOfPerson(lane.staffId)})`}
									style:inset-inline-start="{span.left}%"
									style:inline-size="calc({span.width}% - var(--space-1))"
									style:inset-block-start="calc({item.lane} * var(--hit-target-min) + var(--space-1))"
								>
									<span class="label" aria-hidden="true">{shown}</span>
									{#if isClipped}<span class="tip" aria-hidden="true">{item.text}</span>{/if}
									<span class="visually-hidden">{item.text}</span>
								</li>
							{/each}
						</ul>
						{#if unnamed.length > 0}
							<ul class="unnamed" aria-hidden="true">
								{#each unnamed as { id, label, days } (id)}
									<li>{label} <span class="muted">{#each days as span, index (span)}{index === 0 ? '' : ' '}<span class="span">{span}{index === days.length - 1 ? '' : ','}</span>{/each}</span></li>
								{/each}
							</ul>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
	{#if freeDoulas.length > 0}
		<div class="free">
			<Heading level={3} text="Free" />
			<ul class="free-list" aria-label="Free Doulas">
				{#each freeDoulas as doula (doula.staffId)}
					<li>
						<Avatar personId={doula.staffId} pictureOf={doula.staffId} size="sm" />
						<span>{nameOf(doula.staffId, doula.name)}</span>
					</li>
				{/each}
			</ul>
		</div>
	{:else if !hasLanes}
		<EmptyState message={emptyWords} action={emptyAction} />
	{/if}
{/snippet}

{#snippet content()}
	<stack-l space="var(--space-section)">
		{#if data?.tonight && hasTonight}{@render tonightSection()}{/if}

		<section class="timeline" bind:this={timelineElement}>
			{#if isSolo}
				<Heading level={2} text="Births" />
			{:else}
				<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the group's legend is read, not drawn, which RadioGroup's own legend cannot be -->
				<fieldset class="switch">
					<legend class="visually-hidden">Show</legend>
					<RadioGroup name="show" isInline options={byOptions} value={view.by} onChange={onByChange} />
				</fieldset>
			{/if}

			{@render controls()}

			<!-- T8: in place of the list, so no row from another narrowing is read as this one's; the controls keep the narrowing. -->
			{#if readFailure}
				<ReadFailure message={readFailure} {onRetry} />
			{:else if data}
				{#if roster && isRosterDrawn}
					{#if isBirthsShown}{@render births_()}{:else}{@render doulas()}{/if}
				{/if}
			{:else}
				<Skeleton variant="row" lines={6} label="Loading who is on call" />
			{/if}
		</section>
	</stack-l>
{/snippet}

<svelte:document onvisibilitychange={refreshNow} />

{#snippet actions()}
	<span class="acts">
		{#if canRecordGap}<Link href={recordGapHref} label="Add time away" variant="pill" icon="plus" />{/if}
		{#if isOwnerView}<Link href={resolve('/practices/[practiceId]/settings/on-call', { practiceId })} label="On-call rule" variant="outline" icon="gear" />{/if}
	</span>
{/snippet}

<ListPage title="On call" actions={canRecordGap || isOwnerView ? actions : undefined} {outcome} {content} />

{#if isOwnerView}
	<AvailableDoulasDrawer bind:open={isHoleOpen} {hole} fetcher={apiFetchWithSession} description={holeDescription} onDone={refreshRead} />
	{#if isSolo}
		<FindBackupDrawer
			bind:open={isBackupOpen}
			{practiceId}
			start={backupSpan.start}
			end={backupSpan.end}
			births={backupFor}
			fetcher={apiFetchWithSession}
			onDone={refreshRead}
		/>
	{/if}
{/if}

<style>
	@layer components {
		.acts {
			display: inline-flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-related);
		}

		.timeline {
			display: flex;
			flex-direction: column;
			gap: var(--space-related);
			/* tokens:ignore -- the name column's width, the longest Client name that wraps in two lines with its Handoff link beside it */
			--name-column: 16rem;
			min-inline-size: 0;
		}

		.tonight {
			display: flex;
			flex-direction: column;
			gap: var(--space-related);
		}

		.cards {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(28 * var(--digit-width))), 1fr));
			gap: var(--space-related);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.card {
			display: flex;
			flex-direction: column;
			justify-content: center;
			min-inline-size: 0;
			min-block-size: var(--hit-target-min);
			padding: var(--space-2) var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			line-height: var(--text-label-leading);
		}

		.card.gap {
			grid-column: 1 / -1;
			flex-flow: row wrap;
			justify-content: flex-start;
			align-items: center;
			gap: var(--space-1) var(--space-3);
			background-color: var(--color-warning-container);
		}

		.alert {
			display: inline-flex;
			align-items: center;
			gap: var(--space-2);
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
		}

		.card:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.name {
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		.muted {
			color: var(--color-on-surface-variant);
		}

		.switch {
			margin: 0;
			padding: 0;
			border: 0;
			min-inline-size: 0;
		}

		.controls {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-related);
		}

		a.name:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.typed {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: var(--space-related);
		}

		.rows {
			font-size: var(--text-body-size);
			display: grid;
			gap: var(--space-4);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.row {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-6);
			min-inline-size: 0;
		}

		.axis-row {
			position: sticky;
			inset-block-start: 0;
			z-index: 3;
			row-gap: 0;
			background-color: var(--color-surface-bright);
		}

		.axis-row .client {
			block-size: 0;
		}

		.client {
			flex: 0 1 var(--name-column);
			line-height: var(--text-label-leading);
			display: flex;
			flex-direction: column;
			min-inline-size: 0;
		}

		.with-handoff {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			column-gap: var(--space-3);
			align-content: center;
		}

		.with-handoff > :not(.handoff) {
			grid-column: 1;
		}

		.handoff {
			grid-column: 2;
			grid-row: 1 / span 3;
			align-self: center;
		}

		.who-row {
			flex-direction: row;
			align-items: center;
			gap: var(--space-3);
		}

		a.name {
			align-self: flex-start;
			color: var(--color-on-surface);
			text-decoration: underline;
			text-decoration-thickness: var(--border-thin);
			text-underline-offset: var(--space-1);
		}

		.axis {
			position: relative;
			block-size: var(--space-6);
			color: var(--color-on-surface-muted);
		}

		.axis span {
			position: absolute;
			white-space: nowrap;
			line-height: var(--space-6);
		}

		.track {
			flex: 1 1 20rem;
			min-inline-size: 0;
		}

		.lane {
			position: relative;
			display: block;
			block-size: calc(var(--lanes) * var(--hit-target-min) + var(--space-2));
			margin: 0;
			padding: 0;
			list-style: none;
			border-radius: var(--radius-chart);
			background-color: var(--color-surface-container);
		}

		.item {
			position: absolute;
			display: flex;
			align-items: center;
			box-sizing: border-box;
			block-size: calc(var(--hit-target-min) - var(--space-1));
			padding-inline: var(--space-3);
			border-radius: var(--radius-chart);
			background-color: var(--item-bg, var(--color-surface-container-highest));
			color: var(--item-fg, var(--color-on-surface-variant));
			font-weight: var(--font-weight-semibold);
			white-space: nowrap;
		}

		.item.bare {
			padding-inline: 0;
		}

		.item:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.item .label {
			display: flex;
			flex-wrap: wrap;
			flex: 1 1 0;
			min-inline-size: 0;
			block-size: 1lh;
			overflow: hidden;
		}

		.item .label::before {
			content: '';
			block-size: 1lh;
		}

		.unnamed {
			display: grid;
			gap: var(--space-1);
			margin: var(--space-2) 0 0;
			padding: 0;
			list-style: none;
			line-height: var(--text-label-leading);
			overflow-wrap: anywhere;
		}

		.unnamed .span {
			white-space: nowrap;
		}

		.tip {
			display: none;
			position: absolute;
			z-index: 2;
			inset-block-end: calc(100% + var(--space-1));
			inset-inline-start: 0;
			padding: var(--space-1) var(--space-3);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
			box-shadow: var(--shadow-overlay);
			font-weight: var(--font-weight-normal);
		}

		.item.end .tip {
			inset-inline-start: auto;
			inset-inline-end: 0;
		}

		.item:hover .tip,
		.item:focus .tip {
			display: block;
		}

		.free {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
		}

		.free-list {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-5);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.free-list li {
			display: inline-flex;
			align-items: center;
			gap: var(--space-2);
		}

		.key {
			display: inline-flex;
			align-items: center;
			gap: var(--space-3);
			color: var(--color-on-surface-variant);
		}

		.pin {
			flex: none;
			position: relative;
			inline-size: calc(2 * var(--space-1));
			block-size: var(--space-5);
			background: linear-gradient(var(--color-on-surface), var(--color-on-surface)) center / var(--border-active) 100% no-repeat;
		}

		.pin::before {
			content: '';
			position: absolute;
			inset-block-start: calc(-1 * var(--space-1));
			inset-inline-start: 0;
			inline-size: calc(2 * var(--space-1));
			block-size: calc(2 * var(--space-1));
			border-radius: 50%;
			background-color: var(--color-on-surface);
		}
	}
</style>
