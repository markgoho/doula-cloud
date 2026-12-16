<script lang="ts">
	/*
	 * Who is on call (#1093). The question an agency owner asks every
	 * evening -- who is on call tonight, and is anyone covering two
	 * births at once -- with a hole shown as a hole rather than hidden.
	 *
	 * The Schedule's sibling (#2748): `ListPage` for the frame, `FilterBar`
	 * for the narrowing and its applied tags, `OnCallBar` for each birth. The
	 * narrowing is `FilterBar`'s real `<form method="get">`; `applyFilters`
	 * upgrades it to a client-side navigation rather than replacing it (Rule
	 * of Least Power), and the address is the state.
	 *
	 * What a reader sees is the BFF's answer and nothing more: a contractor
	 * Doula's roster carries only births she is on, decided in the query, so
	 * this screen hides nothing and needs to hide nothing. The roster is one
	 * whole answer for the days chosen, never a page of one: the births that
	 * need cover and each Doula's births are counted over all of it.
	 */
	import { beforeNavigate, goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick, untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { THIS_WEEK, addDays, daysIn, daysTag, daysWords, isCalendarDay, rangeErrors as rangeErrorsOf, rangeHold, type RangeErrors } from '#lib/dayRange.js';
	import { focusResultAfterChange } from '#lib/listFocus.svelte.js';
	import { rowLinkLabeler } from '#lib/rowLinkLabel.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import { formatCalendarWeekdayDay, weeksAlong } from '#lib/dates.js';
	import { keepListReturn, restoreList, type ListReturn } from '#lib/listReturn.js';
	import {
		COVER_FIRST,
		ON_CALL_READ,
		DEFAULT_ON_CALL_DAYS,
		MOST_ON_CALL_DAYS,
		SHORT_ON_CALL_DAYS,
		TONIGHT_DAYS,
		atOnceLabel,
		coveringWords,
		isOnCallNarrowed,
		onCallDaysOf,
		onCallOrderOptions,
		personWords,
		ownStartWords,
		onCallEmptyNextStep,
		onCallHref,
		onCallLimits,
		onCallResultSummary,
		onCallRuleSentence,
		onCallStep,
		onCallViewFromParameters,
		withDefaultDays,
		type OnCallDaysChoice,
		type OnCallOrder,
		type OnCallView,
		type RosterDoula,
		type UnreachableGap
	} from '#lib/onCall.js';
	import { journeyHref } from '#lib/cannotBeReached.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { canNarrowToMine, hasDoulaChoice, isAmbientContractor, isDoula, isOwnerOrAdmin } from '#lib/roles.js';
	import { practiceZoneNote } from '#lib/practiceZone.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { backupBirths } from '#lib/findBackup.js';
	import { holeTarget, type HoleTarget } from '#lib/availableDoulas.js';
	import { barSegments, isHole, shortDay, type BarSegment } from '#lib/onCallBar.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import AvailableDoulasDrawer from '#lib/components/organisms/AvailableDoulasDrawer.svelte';
	import OnCallBar from '#lib/components/organisms/OnCallBar.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import FindBackupDrawer from './FindBackupDrawer.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import type { EmptyStateAction } from '#lib/components/molecules/EmptyState.svelte';
	import CoverageGapWhen from '#lib/components/molecules/CoverageGapWhen.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import FilterBar from '#lib/components/molecules/FilterBar.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import ShowOnly from '#lib/components/molecules/ShowOnly.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import type { PracticeSession } from '../+layout.js';
	import type { OnCallPageData } from './+page.js';

	/*
	 * `data` is the read once it lands (#2255). Until then the screen draws
	 * what the URL and the session already say -- the filter bar -- and a
	 * row skeleton where the births will land.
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
	const RESULT_ID = 'on-call-result';
	const ANY_DOULA = 'Any Doula';
	const NEEDS_COVER = 'Needing cover';
	const UNKNOWN_DOULA = 'that Doula';
	const NO_DOULA = 'No Doula yet';
	const PRESET_TAGS = new Map<number, string>([
		[TONIGHT_DAYS, 'Tonight'],
		[THIS_WEEK, 'This week'],
		[SHORT_ON_CALL_DAYS, `Next ${SHORT_ON_CALL_DAYS} days`]
	]);

	// jscpd:ignore-start -- the lines a Practice-wide list opens with: its own path, and the session's zone and role, each read through its own route's typed `resolve` and `page`
	const practiceId = $derived(page.params.practiceId!);
	const basePath = $derived(resolve('/practices/[practiceId]/on-call', { practiceId: page.params.practiceId! }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	// The Practice's own zone (ADR-0036): every day and time on this screen is read in it, never the reader's.
	const timeZone = $derived(session.timezone);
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

	/*
	 * The instant "Tonight" is read from: the landed read's own, so a heading
	 * and the days cannot disagree, and a fresh one when the tab comes back to
	 * the front, so a heading left open past midnight does not keep saying it.
	 */
	let now = $state(untrack(() => data?.now) ?? new Date());
	function refreshNow() {
		if (document.visibilityState === 'visible') now = new Date();
	}
	const today = $derived(dayIn(now, timeZone));

	const roster = $derived(data?.roster);
	let knownDoulas = $state.raw<RosterDoula[]>(untrack(() => data?.roster?.doulas ?? []));
	$effect(() => {
		const landed = data;
		if (landed) now = landed.now;
		const doulas = landed?.roster?.doulas;
		if (doulas) untrack(() => (knownDoulas = doulas));
	});
	const doulaNameOf = (id: string) => knownDoulas.find((doula) => doula.staffId === id)?.name ?? UNKNOWN_DOULA;
	const doulaChoices = $derived(knownDoulas.map((doula) => ({ value: doula.staffId, label: doula.name })));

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
	 * What the controls hold before Apply, put back in step with the address
	 * after every navigation. "Choose days" opens the From and To fields; a
	 * range the address names that is not one is said in place, beside them.
	 */
	let draftChoice = $state<OnCallDaysChoice>('30');
	let fromValue = $state('');
	let toValue = $state('');
	let isMineChecked = $state(false);
	let isNeedsCoverChecked = $state(false);
	let draftDoula = $state('');
	let draftOrder = $state<OnCallOrder>('');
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

	// The key of the days a step landed on: the fields stay shut for them, so the bar does not move.
	let steppedKey: string | undefined;
	let isStepped = $state(false);

	function seedDrafts() {
		isStepped = view.chosen !== undefined && (isStepped || steppedKey === wantedKey);
		steppedKey = undefined;
		draftChoice = choiceOf(view);
		const shown = view.chosen ?? onCallDaysOf(view, timeZone, now).days!;
		fromValue = shown.from;
		toValue = shown.to;
		isMineChecked = view.isMine;
		isNeedsCoverChecked = view.needsCover;
		draftDoula = view.doula;
		draftOrder = view.order;
		rangeErrors = view.chosen ? rangeErrorsOf(view.chosen.from, view.chosen.to, limits) : {};
	}
	seedDrafts();
	$effect(() => {
		const refused = data?.rangeErrors;
		if (refused) rangeErrors = refused;
	});
	let filterBar = $state<{ focusStatus: () => void }>();
	focusResultAfterChange({
		seed: seedDrafts,
		wantedKey: () => wantedKey,
		isLanded: () => isReadLanded,
		isOwnChange: () => changeApplies > 0,
		focus: () => filterBar?.focusStatus()
	});

	// Picking "Choose days" starts its fields on the days the choice before it showed.
	function chooseDays(choice: OnCallDaysChoice) {
		isStepped = false;
		if (choice === 'choose' && draftChoice !== 'choose') {
			const shown = onCallDaysOf({ preset: presetOf(draftChoice) }, timeZone, now).days!;
			fromValue = shown.from;
			toValue = shown.to;
		}
		draftChoice = choice;
	}

	const draftView = $derived<OnCallView>({
		preset: presetOf(draftChoice),
		chosen: draftChoice === 'choose' ? { from: fromValue, to: toValue } : undefined,
		isMine: canMine && isMineChecked,
		doula: draftDoula,
		needsCover: isOwnerView && isNeedsCoverChecked,
		order: draftOrder
	});

	// While the days typed are refused, the rows and the result line still answer the days before them, so neither is drawn.
	const isRangeRefused = $derived(Boolean(rangeErrors.from || rangeErrors.to));
	const isChoosingDays = $derived(draftChoice === 'choose' && !isStepped);

	let isApplying = $state(false);
	// Moves a change of control began and has not finished: the list lands without taking focus from the control.
	let changeApplies = 0;
	async function show(href: string, change?: { replace: boolean }) {
		isApplying = true;
		if (change) changeApplies += 1;
		try {
			await goto(href, change && { replaceState: change.replace, reset: false });
		} finally {
			isApplying = false;
			if (change) changeApplies -= 1;
		}
	}

	// The screen's own check comes first; the BFF's refusal of the same days is the second.
	function problemsOfDraft(): RangeErrors {
		return draftChoice === 'choose' ? rangeErrorsOf(fromValue, toValue, limits) : {};
	}

	// A box, a radio or a select applies the bar as drawn; "Choose days" alone only opens its fields.
	function applyOnChange({ replace, changed }: { replace: boolean; changed: readonly string[] }) {
		const hold = rangeHold(draftChoice === 'choose', changed, problemsOfDraft);
		if (hold) {
			if (hold.errors) rangeErrors = hold.errors;
			return false;
		}
		rangeErrors = {};
		void show(onCallHref(basePath, draftView), { replace });
		return true;
	}

	async function applyFilters(event: SubmitEvent) {
		event.preventDefault();
		const problems = problemsOfDraft();
		if (problems.from || problems.to) {
			rangeErrors = problems;
			await tick();
			document.querySelector<HTMLInputElement>(problems.from ? 'input[name="from"]' : 'input[name="to"]')?.focus();
			return;
		}
		rangeErrors = {};
		await show(onCallHref(basePath, draftView));
	}

	/*
	 * The GOV.UK "selected filters": one removable tag for each narrowing the
	 * address names, each a link to the list minus that one. The default days
	 * and the order draw no tag; "Clear filters" goes to the bare path.
	 */
	type AppliedTag = { text: string; href: string };
	const appliedTags = $derived.by(() => {
		const tags: AppliedTag[] = [];
		const without = (change: Partial<OnCallView>) => onCallHref(basePath, { ...view, ...change });
		if (view.chosen) {
			const days = onCallDaysOf(view, timeZone, now).days;
			if (days) tags.push({ text: daysTag(days, timeZone, now), href: onCallHref(basePath, withDefaultDays(view)) });
		} else if (PRESET_TAGS.has(view.preset)) {
			tags.push({ text: PRESET_TAGS.get(view.preset)!, href: onCallHref(basePath, withDefaultDays(view)) });
		}
		if (view.isMine) tags.push({ text: 'Mine', href: without({ isMine: false }) });
		if (view.needsCover) tags.push({ text: NEEDS_COVER, href: without({ needsCover: false }) });
		if (view.doula) tags.push({ text: `Doula: ${doulaNameOf(view.doula)}`, href: without({ doula: '' }) });
		return tags;
	});

	// The days one step each way from the ones the rows show.
	const earlier = $derived(onCallStep(view, -1, timeZone, now));
	const later = $derived(onCallStep(view, 1, timeZone, now));
	function step(event: MouseEvent, to: OnCallView) {
		event.preventDefault();
		steppedKey = isChoosingDays ? undefined : viewKey(to);
		void show(onCallHref(basePath, to));
	}

	function removeTag(event: MouseEvent, tag: AppliedTag) {
		event.preventDefault();
		void show(tag.href);
	}

	/*
	 * What the rows on screen were read under. While a newer narrowing loads
	 * they still answer to the last one, so the result line and the empty
	 * state never describe rows that are not there.
	 */
	const resultSummary = $derived.by(() => {
		if (!roster || !data?.filters) return '';
		const shown = data.view;
		const isOwn = shown.isMine || shown.doula === session.staffId;
		const isPicked = shown.doula !== '' && !isOwn;
		return onCallResultSummary(
			roster,
			data.filters,
			timeZone,
			{
				isMine: isOwn,
				doulaName: isPicked ? doulaNameOf(shown.doula) : undefined,
				staffId: data.filters.staffId,
				needsCover: shown.needsCover,
				order: shown.order
			},
			now
		);
	});
	// Said once, under the result line, and only where a clock time is on the screen.
	const isBusy = $derived(isApplying || (data !== undefined && !isReadLanded && readFailure === ''));
	const isEmpty = $derived(roster !== undefined && roster.windows.length === 0);

	// H10: the way on from an empty result, by what narrowed it.
	const emptyAction = $derived.by((): EmptyStateAction | undefined => {
		if (!data) return undefined;
		const next = onCallEmptyNextStep(data.view);
		return next ? { label: next.label, href: onCallHref(basePath, next.view) } : undefined;
	});

	const isDoulaFilterDrawn = $derived(isOwnerView && (hasDoulaChoice(session) || view.doula !== ''));
	const isCoverOffered = $derived(
		hasDoulaChoice(session) || view.needsCover || view.order === COVER_FIRST || (roster?.windows.some((window) => window.gaps.length > 0) ?? false)
	);
	const isNeedsCoverDrawn = $derived(isOwnerView && isCoverOffered);
	const doulaOptions = $derived([{ value: '', label: ANY_DOULA }, ...doulaChoices]);
	const DAYS_OPTIONS: readonly { value: OnCallDaysChoice; label: string }[] = [
		{ value: 'tonight', label: 'Tonight' },
		{ value: '7', label: `Next ${SHORT_ON_CALL_DAYS} days` },
		{ value: 'week', label: 'This week' },
		{ value: '30', label: `Next ${DEFAULT_ON_CALL_DAYS} days` },
		{ value: 'choose', label: 'Choose days' }
	];

	const say = (day: string) => formatCalendarWeekdayDay(day, timeZone, now);
	const isTonightShown = $derived(onCallDaysOf(view, timeZone, now).days?.from === today);
	const orderOptions = $derived(onCallOrderOptions(isTonightShown, isCoverOffered));

	const engagementHref = (row: { engagementId: string }) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: row.engagementId });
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
	const coverings = $derived(
		new Map(
			roster?.windows.flatMap((row) =>
				row.gaps.map((gap) => [gap.id, { staffId: gap.coveringStaffId, name: gap.coveringStaffName }] as const)
			)
		)
	);
	const coverWords = (gap: UnreachableGap) => coveringWords(gap.isCovered, coverings.get(gap.gapId), session.staffId);

	const count = (n: number, one: string, many: string) => ({ n, text: n === 1 ? one : many });
	const isSolo = $derived(!hasDoulaChoice(session));
	const dueOf = (day: string | null | undefined) => {
		if (!day) return;
		if (day === today) return { day, label: 'Due today' };
		return { day, label: day === addDays(today, 1) ? 'Due tomorrow' : `Due ${shortDay(day)}` };
	};
	const births = $derived(
		(roster?.windows ?? []).map((row) => {
			const weeks = row.dueDate ? weeksAlong(row.dueDate, timeZone, now) : undefined;
			const segments = barSegments(
				{
					window: row.window,
					doulas: row.onCall.map((doula) => ({ staffId: doula.staffId, name: doula.name, from: doula.from, to: doula.to })),
					gaps: row.gaps
				},
				{ today, from: roster!.from, to: roster!.to, timeZone, clientHueId: isSolo ? row.engagementId : undefined }
			);
			return {
				row,
				segments,
				due: dueOf(row.dueDate),
				weeks: weeks === undefined ? '' : `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`,
				hole: segments.find((segment) => isHole(segment))
			};
		})
	);
	const holes = $derived(births.flatMap((birth) => birth.segments.filter((segment) => isHole(segment))));
	const awayDays = $derived(
		new Set(
			births.flatMap((birth) =>
				birth.segments
					.filter((segment) => segment.kind === 'away')
					.flatMap((segment) => Array.from({ length: daysIn({ from: segment.start, to: segment.end }) }, (_, index) => addDays(segment.start, index)))
			)
		).size
	);
	const chips = $derived.by(() => {
		const born = { ...count(births.length, 'birth', 'births'), isWarning: false };
		if (isSolo) {
			return [born, ...(awayDays > 0 ? [{ ...count(awayDays, 'day away, no backup', 'days away, no backup'), isWarning: true }] : [])];
		}
		const tonightNobody = births.filter((birth) => birth.row.tonight?.isNobody).length;
		const ahead = holes.filter((segment) => segment.start > today).length;
		return [
			...(tonightNobody > 0 ? [{ ...count(tonightNobody, 'uncovered tonight', 'uncovered tonight'), isWarning: true }] : []),
			...(ahead > 0 ? [{ ...count(ahead, 'gap ahead', 'gaps ahead'), isWarning: true }] : []),
			born
		];
	});

	let isHoleOpen = $state(false);
	let hole = $state<HoleTarget>();
	let holeDescription = $state('');
	let isBackupOpen = $state(false);
	let backupSpan = $state({ start: '', end: '' });
	const backupFor = $derived(backupBirths(births.map((birth) => ({ ...birth.row, segments: birth.segments })), backupSpan));

	type Birth = (typeof births)[number];
	const describeBirth = (birth: Birth) =>
		[birth.weeks, birth.row.dueDate ? `due ${shortDay(birth.row.dueDate)}` : ''].filter(Boolean).join(', ');

	function fill(birth: Birth, segment: BarSegment) {
		if (isSolo && segment.kind === 'away') {
			backupSpan = { start: segment.start, end: segment.end };
			isBackupOpen = true;
			return;
		}
		hole = holeTarget(practiceId, timeZone, birth.row, segment);
		holeDescription = describeBirth(birth);
		isHoleOpen = true;
	}
	const fillLabel = (segment: BarSegment) => (isSolo && segment.kind === 'away' ? 'Find a backup' : 'Add a Doula');
	const refreshRead = () => invalidate(ON_CALL_READ);

	const isDoulasShown = $derived(
		roster !== undefined &&
			roster.doulas.length > 1 &&
			data !== undefined &&
			!data.view.isMine &&
			!data.view.needsCover &&
			data.view.doula === ''
	);
	const doulaRows = $derived(
		(roster?.doulas ?? [])
			.map((doula) => ({ doula, isFree: doula.births.length === 0 && doula.unreachable.length === 0 }))
			.toSorted((a, b) => Number(a.isFree) - Number(b.isFree))
	);
	// Said once under the days, and only where a clock time is on the screen.
	const hasClock = $derived(isDoulasShown && (roster?.doulas.some((doula) => doula.unreachable.length > 0) ?? false));
	const zoneNote = $derived(hasClock ? practiceZoneNote(true, now) : undefined);
	const shortStatus = $derived.by(() => {
		const shown = onCallDaysOf(view, timeZone, now).days;
		const total = `${births.length} ${births.length === 1 ? 'birth' : 'births'}`;
		return shown ? `${total}, ${daysWords(shown, timeZone, now)}` : '';
	});

</script>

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
	<!-- The bar and the list it narrows are one group, held closer than the page's sections, as on the Schedule. -->
	<stack-l space="var(--space-related)">
		<FilterBar
			bind:this={filterBar}
			action={basePath}
			onSubmit={applyFilters}
			onChangeApply={applyOnChange}
			legend="Choose which births to show"
			status={readFailure || isRangeRefused ? '' : (isEmpty ? resultSummary : shortStatus)}
			statusNote={readFailure ? undefined : zoneNote}
			statusId={RESULT_ID}
			empty={isEmpty}
			clearHref={isOnCallNarrowed(view) ? basePath : undefined}
			applied={appliedTags.length > 0 ? applied : undefined}
			appliedCount={appliedTags.length}
			hasUntaggedFilter={view.order !== ''}
			foldsFieldsOnly
			novalidate
			foldsSwitches
			isForcedOpen={isRangeRefused}
			foldLabel={canMine || isNeedsCoverDrawn || isDoulaFilterDrawn ? 'Days and filters' : (isCoverOffered ? 'Days and order' : 'Days')}
			order={isCoverOffered ? { options: orderOptions, value: view.order, onChange: (value) => (draftOrder = value as OnCallOrder) } : undefined}
			{isBusy}
		>
			{#snippet switches()}
				<RadioGroup legend="Days" size="small" name="days" options={DAYS_OPTIONS} value={isStepped ? undefined : draftChoice} onChange={chooseDays} isInline>
					{#snippet trailing()}
						<!-- Each steps the days the reader sees by their own length; the days it lands on are in its name. Earlier is not drawn at today. -->
						<span class="steps">
							{#if earlier}
								<Link
									href={onCallHref(basePath, earlier.view)}
									label="Earlier"
									ariaLabel={`Earlier, ${daysWords(earlier.days, timeZone, now)}`}
									onClick={(event) => step(event, earlier.view)}
								/>
							{/if}
							{#if later}
								<Link
									href={onCallHref(basePath, later.view)}
									label="Later"
									ariaLabel={`Later, ${daysWords(later.days, timeZone, now)}`}
									onClick={(event) => step(event, later.view)}
								/>
							{/if}
						</span>
					{/snippet}
				</RadioGroup>
			{/snippet}
			{#snippet folded()}
				{#if canMine || isNeedsCoverDrawn}
					<ShowOnly>
						{#if canMine}
							<LabeledField label="Mine" orientation="inline">
								{#snippet children(control)}
									<Checkbox name="mine" value="true" checked={isMineChecked} onChange={(checked) => (isMineChecked = checked)} {...control} />
								{/snippet}
							</LabeledField>
						{/if}
						{#if isNeedsCoverDrawn}
							<LabeledField label={NEEDS_COVER} orientation="inline">
								{#snippet children(control)}
									<Checkbox
										name="cover"
										value="needed"
										checked={isNeedsCoverChecked}
										onChange={(checked) => (isNeedsCoverChecked = checked)}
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
								<Select {id} {describedBy} {invalid} {width} name="doula" options={doulaOptions} disabled={knownDoulas.length === 0} bind:value={draftDoula} />
							{/snippet}
						</LabeledField>
					</div>
				{/if}
			{/snippet}
			{#if isChoosingDays}
				<DateRangeFields
					bind:from={fromValue}
					bind:to={toValue}
					fromError={rangeErrors.from}
					toError={rangeErrors.to}
					hint={`Both days are included. Up to ${MOST_ON_CALL_DAYS} days, starting today or later.`}
					earliest={today}
					latest={isCalendarDay(fromValue) ? addDays(fromValue, MOST_ON_CALL_DAYS - 1) : undefined}
				/>
			{/if}
		</FilterBar>

		<!-- T8: in place of the list, so no row from another narrowing is read as this one's; the bar keeps the narrowing. -->
		{#if readFailure}
			<ReadFailure message={readFailure} {onRetry} />
		{:else if data}
			{#if roster && !data.rangeErrors && !isRangeRefused}
				{#if births.length === 0}
					<EmptyState message={resultSummary} action={emptyAction} isMessageSpoken={false} />
				{:else}
					<ul class="chips">
						{#each chips as chip (chip.text)}
							<li class:warning={chip.isWarning}><strong>{chip.n}</strong> {chip.text}</li>
						{/each}
					</ul>

						<ol class="births" aria-label={`Births on call (${births.length})`}>
							{#each births as birth, index (birth.row.engagementId)}
								<li class="birth" id={rowDomId(birth.row.engagementId)}>
									<div class="client">
										<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the Client's name is the row's link in the card's own plain weight, as on the Clients page, which the Link atom's underlined variants do not draw -->
										<a class="name" href={birthHref(birth.row)} aria-label={rowLinkLabel(birth.row)}>{birth.row.clientName}</a>
										{#if birth.weeks}<span class="muted">{birth.weeks}</span>{/if}
									</div>
									<div class="bar">
										<OnCallBar
											name={birth.row.clientName}
											segments={birth.segments}
											from={roster.from}
											to={roster.to}
											{today}
											{isSolo}
											due={birth.due}
											axis={index % 6 === 0}
											onFill={isOwnerView ? (segment) => fill(birth, segment) : undefined}
										/>
									</div>
									{#if isOwnerView}
										<div class="act">
											{#if birth.hole}
												<Button
													label={fillLabel(birth.hole)}
													ariaLabel={`${fillLabel(birth.hole)}, ${birth.row.clientName}`}
													variant="secondary"
													size="sm"
													onClick={() => fill(birth, birth.hole!)}
												/>
											{/if}
										</div>
									{/if}
										{#if birth.row.ownStart}<span class="muted note">{ownStartWords(birth.row.ownStart, roster.rule)}</span>{/if}
								</li>
							{/each}
						</ol>
					{#if holes.length > 0}
						<span class="key"><span class="swatch"></span>{isSolo ? 'Away, no backup' : 'Nobody on call'}</span>
					{/if}
				{/if}

				<div class="rule">
					<Text text={onCallRuleSentence(roster.rule)} tone="muted" />
					{#if isOwnerView}
						<Link href={resolve('/practices/[practiceId]/settings/on-call', { practiceId })} label="Change the on-call rule" />
					{/if}
				</div>

				{#if roster.noWindow.length > 0}
					<section>
						<Heading level={2} text="No due date yet" />
						<ul class="people plain">
							{#each roster.noWindow as row (row.engagementId)}
								<li>
									<span class="who">
										<span class="name"><Link href={engagementHref(row)} label={row.clientName} /></span>
										<span class="fact">{row.doulas?.map((doula) => doula.name).join(', ') || NO_DOULA}</span>
									</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				{#if isDoulasShown}
					<section>
						<Heading level={2} text="Doulas" />
						<ul class="people">
							{#each doulaRows as { doula, isFree } (doula.staffId)}
								{@const parts = doula.name.split(' ')}
								<li>
									<Avatar firstName={parts[0]!} lastName={parts.slice(1).join(' ')} personId={doula.staffId} size="md" />
									<span class="who">
										<span class="name">{personWords(doula.staffId, doula.name, session.staffId, true)}</span>
										{#if doula.births.length > 0}
											<span class="fact">
												{#each doula.births as birth, index (birth.engagementId)}{index > 0 ? ', ' : ''}{birth.clientName}{birth.covering ? ', covering' : ''}{/each}
											</span>
										{:else if isFree && !isAmbientContractor(session)}
											<span class="fact">Free</span>
										{/if}
										{#each doula.unreachable as gap (gap.gapId)}
											<span class="fact">Away <CoverageGapWhen startsAt={gap.startsAt} endsAt={gap.endsAt} {timeZone} {now} />, {gap.clientName}, {coverWords(gap)}</span>
										{/each}
									</span>
									<span class="state">
										{#if doula.isOnCallTonight}<Badge label="On call tonight" variant="accent" />{/if}
										{#each doula.atOnce ?? [] as group (group.engagementIds.join(','))}
											<Badge label={atOnceLabel(group.engagementIds.length - 1)} variant="warning" />
										{/each}
									</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/if}
		{:else}
			<Skeleton variant="row" lines={6} label="Loading who is on call" />
		{/if}
	</stack-l>
{/snippet}

<svelte:document onvisibilitychange={refreshNow} />

{#snippet actions()}
	<Link href={recordGapHref} label="Add time away" variant="pill" icon="plus" />
{/snippet}

<ListPage title="On call" actions={canRecordGap ? actions : undefined} {outcome} {content} />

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
		/* The Doula takes half of a narrow line and stands at its own width where there is room, as on the Schedule. */
		.field {
			--field-width: calc(34 * var(--digit-width));
			flex: 1 1 min(var(--field-width), calc(50% - var(--space-related) / 2));
			max-inline-size: var(--field-width);
		}

		.steps {
			display: inline-flex;
			gap: var(--space-related);
		}

		section {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
		}

		.rule {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: var(--space-1) var(--space-related);
		}

		.chips {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.chips li {
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-pill);
			background-color: var(--color-surface-container);
			color: var(--color-on-surface);
		}

		.chips li.warning {
			background-color: var(--color-warning-container);
			color: var(--color-warning);
		}

		.chips strong {
			font-size: var(--text-title-size);
			font-weight: var(--font-weight-semibold);
		}

		.births {
			display: grid;
			gap: var(--space-5) var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.birth {
			display: flex;
			flex-wrap: wrap;
			align-items: end;
			gap: var(--space-2) var(--space-5);
			min-inline-size: 0;
		}

		.client {
			display: flex;
			flex-direction: column;
			flex: 0 1 12rem;
			min-inline-size: 0;
			padding-block-end: var(--space-1);
		}

		.name {
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		a.name {
			color: var(--color-on-surface);
			text-decoration: none;
		}

		a.name:hover {
			text-decoration: underline;
		}

		a.name:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.muted,
		.fact {
			color: var(--color-on-surface-variant);
		}

		.bar {
			flex: 999 1 22rem;
			min-inline-size: 0;
		}

		.act {
			flex: 0 0 10rem;
		}

		.key {
			display: inline-flex;
			align-items: center;
			gap: var(--space-3);
			color: var(--color-on-surface-variant);
		}

		.swatch {
			inline-size: var(--space-6);
			block-size: var(--space-4);
			border-radius: var(--radius-field);
			background-color: var(--color-warning-container);
			outline: var(--border-active) dashed var(--color-warning);
			outline-offset: calc(-1 * var(--border-active));
		}

		.note {
			flex: 1 0 100%;
			display: block;
		}

		.people {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-4) var(--space-6);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.people li {
			flex: 1 1 24rem;
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3);
		}

		.people .who {
			flex: 1 1 9rem;
			display: grid;
			overflow-wrap: anywhere;
		}

		.state {
			display: flex;
			flex-wrap: wrap;
			justify-content: end;
			gap: var(--space-1) var(--space-2);
		}
	}
</style>
