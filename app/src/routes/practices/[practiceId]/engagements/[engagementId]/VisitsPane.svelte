<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { PaginatedList } from '#lib/paginatedList.svelte.js';
	import type { SectionState } from '#lib/sectionState.svelte.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import {
		reassignVisit,
		DURATION_MINUTES_ERROR,
		parseDurationMinutes,
		saveVisitNotes,
		saveVisitPlace,
		saveVisitTiming,
		saveVisitType,
		visitPlaceLabel,
		visitPlaces,
		visitTimingText,
		visitTypeLabel,
		type Visit
	} from '#lib/engagementDetail.js';
	import { assigneeBlock, unnameableHint, visitAssigneeOptions, type VisitAssignee } from '#lib/staff.js';
	import { addStaffItem, markItemDone, staffItems } from '#lib/visitList.js';
	import { landOnRow } from '#lib/landOnRow.js';
	import { formatCalendarWeekdayDay, formatPlannedVisit, formatScheduledVisit, toDatetimeLocalValue } from '#lib/dates.js';
	import { OverlapCheck } from '#lib/visitOverlap.svelte.js';
	import { dayIn, instantFromWall, readerTimeZone, zoneNote } from '#lib/zonedTime.js';
	import { isDoula } from '#lib/roles.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import VisitDoula from '#lib/components/molecules/VisitDoula.svelte';
	import VisitWhen from '#lib/components/molecules/VisitWhen.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import SwapEntry from '#lib/components/molecules/SwapEntry.svelte';
	import TextInput, { INPUT_WIDTHS, type InputWidth } from '#lib/components/atoms/TextInput.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import VisitList from '#lib/components/organisms/VisitList.svelte';
	import AddVisitDrawer from '#lib/components/organisms/AddVisitDrawer.svelte';
	import MoveVisitDrawer from '#lib/components/organisms/MoveVisitDrawer.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import { refusedAs, refusingFetcher } from '#lib/refusalView.js';
	import type { PageData } from './$types';

	interface Properties {
		session: PageData['session'];
		reference: { practiceId: string; engagementId: string };
		visits: PaginatedList<Visit>;
		/**
		Every Visit still to come and every unscheduled one, as the first page of the read names them. `visits` holds the Earlier run alone.
		*/
		upcoming: Visit[];
		/**
		The open items of the list for the next Visit (#3934), while no Visit is to come.
		*/
		waitingListItems?: Visit['listItems'];
		visitsLoad: Pick<SectionState<unknown>, 'error' | 'hasSettled'>;
		lastVisit: Visit | undefined;
		doulas: VisitAssignee[] | undefined;
		rosterError: string;
		isClientErased: boolean;
		erasedBecause: (consequence: string) => string | undefined;
		loadFailure: Snippet<[string, () => void]>;
		loadVisits: () => Promise<void>;
		loadOnCall: () => Promise<void>;
		loadActivity: () => Promise<void>;
		refreshWhoIsOn: () => Promise<void>;
		refreshStatusAfterScheduling: (scheduledAt: string | undefined) => Promise<void>;
	}

	let {
		session,
		reference,
		visits,
		upcoming,
		waitingListItems = [],
		visitsLoad,
		lastVisit,
		doulas,
		rosterError,
		isClientErased,
		erasedBecause,
		loadFailure,
		loadVisits,
		loadOnCall,
		loadActivity,
		refreshWhoIsOn,
		refreshStatusAfterScheduling
	}: Properties = $props();

	// A Visit's day and time are the Practice's own (ADR-0036), here as on the Schedule.
	const timeZone = $derived(session.timezone);
	const callerStaffId = $derived(session.staffId);
	const erasedVisitsNote = $derived(erasedBecause('no Visit can be added'));
	const refusing = refusingFetcher(apiFetchWithSession);

	// Coming up from the read's own `upcoming`, the Earlier run from the paged
	// items (#2755).
	const comingVisits = $derived(upcoming);
	const earlierVisits = $derived(visits.items);
	const loadedVisits = $derived([...comingVisits, ...earlierVisits]);
	const zoneHint = $derived(zoneNote(timeZone, readerTimeZone(), new Date()));
	const visitsZoneNote = $derived(loadedVisits.some((visit) => visit.scheduledAt) ? zoneHint : undefined);

	// Loading the first page and each form's save are separate (#841) so
	// neither action's busy flag lights up the other's control; a failed load
	// says so above the entries, a refused save in its own form, with what
	// was typed kept (item 18): a 400 as the summary naming each field, a 403
	// as one error Notice.
	const changeSubmission = new FormSubmission();
	const reassignSubmission = new FormSubmission();
	let changeForbidden = $state('');
	let reassignForbidden = $state('');

	const canAssignVisits = $derived(doulas !== undefined);
	// A Doula logging her own Visit needs no roster and no picker: an
	// absent assignee means "me". An Owner or Admin who is not a Doula has
	// no self to log, so for her the picker is the only way in.
	const canLogOwnVisit = $derived(isDoula(session));
	const canAddVisit = $derived((canAssignVisits || canLogOwnVisit) && !isClientErased);

	// #1999: the Visits are rows of facts, and a form appears only when
	// asked -- the add form, or one Visit's change, never both, so the
	// section holds at most the one primary its open form submits with
	// (#2019). The same shape as the On call section (#2042).
	// #2231: reassigning is its own act, apart from the change of when and
	// notes, so it is a form of its own.
	type VisitChange = { visit: Visit; act: 'change' | 'reassign' };
	let openVisitChange = $state<VisitChange | undefined>();
	const changingVisit = $derived(
		openVisitChange?.act === 'change' ? openVisitChange.visit : undefined
	);
	const reassigningVisit = $derived(
		openVisitChange?.act === 'reassign' ? openVisitChange.visit : undefined
	);
	// What the last add or change did; it takes focus, because the control
	// she pressed went with the form it was in.
	const visitsActed = actStatus();
	// A save from a form in the entry says so where the form was; one from a
	// drawer leaves focus on the control that opened it.
	let isSavedMessageFocused = $state(true);
	// The open change's drafts, each starting on the Visit's current value
	// when the change opens, so a field she leaves alone sends nothing.
	let changeNotes = $state('');
	let changeStartedAt = $state('');
	let changeDuration = $state('');
	let changeType = $state<Visit['type']>('prenatal');
	let changePlace = $state<Visit['place']>();
	let reassignStaffId = $state('');
	let hasAttemptedReassign = $state(false);
	const overlap = new OverlapCheck(() => timeZone);
	const overlapWarning = $derived(overlap.warningFor(reassignStaffId));
	// #2103: which opener takes focus back after a Cancel -- the id of the Visit whose row Change opened the
	// form. Only a Cancel sets it, so a save's status keeps focus.
	let refocusedVisitOpener = $state('');

	function openVisitForm(change?: VisitChange) {
		openVisitChange = change;
		refocusedVisitOpener = '';
		visitsActed.clear();
		isSavedMessageFocused = true;
		changeSubmission.errors = [];
		reassignSubmission.errors = [];
		changeForbidden = '';
		reassignForbidden = '';
		reassignStaffId = '';
		overlap.reset();
		hasAttemptedReassign = false;
		if (change) {
			changeNotes = change.visit.notes ?? '';
			changeStartedAt = toDatetimeLocalValue(change.visit.startedAt, timeZone);
			changeDuration = change.visit.durationMinutes?.toString() ?? '';
			changeType = change.visit.type;
			changePlace = change.visit.place;
		}
	}

	// Returns focus to the Button that opened the form: Change or Write notes,
	// or Reassign.
	function cancelVisitChange(visit: Visit, act: 'change' | 'reassign' = 'change') {
		openVisitForm();
		refocusedVisitOpener = act === 'change' ? visit.visitId : `${visit.visitId}:reassign`;
	}

	const actName = (act: string, visit: Visit) =>
		visit.scheduledAt ? `${act} on ${formatPlannedVisit(visit, timeZone)}` : `${act} not yet scheduled`;

	async function afterListAct() {
		await loadVisits();
		await loadActivity();
	}

	const visitEntryId = (visit: Visit) => `visit-${visit.visitId}`;
	const focusVisitEntry = (visit: Visit) => {
		const entry = document.querySelector<HTMLElement>(`#${CSS.escape(visitEntryId(visit))}`);
		entry?.scrollIntoView({ block: 'start' });
		entry?.focus({ preventScroll: true });
	};

	// Brings the entry of the last Visit to the top and focuses it, whether
	// or not its page had loaded; the same landing a `#visit-<id>` link makes
	// on arrival, but repeatable.
	async function showLastVisit(event: MouseEvent) {
		event.preventDefault();
		const target = lastVisit;
		if (!target) return;
		while (visits.hasMore && loadedVisits.every((visit) => visit.visitId !== target.visitId)) {
			await visits.loadMore();
			if (visits.loadMoreError) break;
		}
		await tick();
		focusVisitEntry(target);
	}

	// "Show earlier Visits": the BFF's next page, with focus on the first
	// entry it brought, so the Tab order does not skip what was added.
	async function showEarlierVisits() {
		const known = new Set(earlierVisits.map((visit) => visit.visitId));
		await visits.loadMore();
		if (visits.loadMoreError) return;
		await tick();
		const firstNew = earlierVisits.find((visit) => !known.has(visit.visitId));
		if (firstNew) focusVisitEntry(firstNew);
	}

	// Into Notes with the caret at the end, so a Doula writes on from what
	// she wrote.
	function focusNotesAtEnd(wrapper: HTMLElement) {
		const field = wrapper.querySelector('textarea');
		if (!field) return;
		field.focus();
		field.setSelectionRange(field.value.length, field.value.length);
	}

	// #2747: a Schedule row links here with `#visit-<id>`; its entry takes
	// focus, once, when the Visits arrive.
	const landOnVisitId = $derived(/^#visit-(.+)$/.exec(page.url.hash)?.[1]);
	const isVisitFormOpen = (visit: Visit) =>
		changingVisit?.visitId === visit.visitId || (canAssignVisits && reassigningVisit?.visitId === visit.visitId);
	const MAX_ARRIVAL_PAGES = 20;
	let arrivalPagesRead = 0;
	let hasLandedOnVisit = false;
	$effect(() => {
		if (hasLandedOnVisit || !landOnVisitId || !visitsLoad.hasSettled) {
			return;
		}
		const visit = loadedVisits.find((row) => row.visitId === landOnVisitId);
		if (!visit) {
			// A Visit past the first page: read on, a page at a time, until it
			// is there or the Visits run out. The cap stops a link that names
			// a Visit this Engagement does not hold from reading them all.
			if (visits.hasMore && !visits.isLoadingMore && !visits.loadMoreError && arrivalPagesRead < MAX_ARRIVAL_PAGES) {
				arrivalPagesRead += 1;
				void visits.loadMore();
			}
			return;
		}
		hasLandedOnVisit = true;
		void tick().then(() => landOnRow([visitEntryId(visit)]));
	});

	const VISIT_TYPES = (['prenatal', 'birth', 'postpartum'] as const).map((value) => ({ value, label: visitTypeLabel(value) }));
	const typeGroupName = (visit: Visit) => `change-visit-type-${visit.visitId}`;
	const placeGroupName = (visit: Visit) => `change-visit-place-${visit.visitId}`;
	const changeFieldIds = (visit: Visit) => ({
		startedAt: `change-visit-started-at-${visit.visitId}`,
		durationMinutes: `change-visit-duration-${visit.visitId}`,
		type: radioFieldId(typeGroupName(visit), 'prenatal'),
		place: radioFieldId(placeGroupName(visit), 'home'),
		notes: `change-visit-notes-${visit.visitId}`
	});
	const reassignFieldId = (visit: Visit) => `reassign-visit-staff-${visit.visitId}`;

	// The add step's block (#911): the reassign picker offers the same
	// people from the same list, so it refuses the same choice with the same words.
	const reassignBlock = $derived(
		reassignStaffId
			? assigneeBlock(doulas ?? [], reassignStaffId)
			: (hasAttemptedReassign ? 'Select who takes this Visit instead' : '')
	);

	function reassignOptionsFor(visit: Visit) {
		return visitAssigneeOptions(doulas ?? [], { callerStaffId, currentAssigneeStaffId: visit.staffId });
	}

	function staffName(staffId: string): string {
		return doulas?.find((doula) => doula.staffId === staffId)?.name ?? 'the Doula';
	}

	/* The smallest step of #1216's scale that holds a picker's longest
	   option, which is the count `Select` asks for (a narrower box cuts the
	   chosen name off). Past the scale's top it is the top step, never the
	   whole column (#1999): a step counts `ch`, the width of a digit, and
	   a name in a proportional face is narrower than that, so the 37
	   characters of "Trish Halvorsen (cannot be named yet)" still show
	   whole in the 30 step, as the walk of 2026-10-26 saw. */
	function widthToHold(options: readonly { label: string }[]): InputWidth {
		const longest = Math.max(0, ...options.map((option) => option.label.length));
		return INPUT_WIDTHS.find((width) => width >= longest) ?? 30;
	}

	/*
	 * #1999: one Visit's change, sent as the writes its fields call for --
	 * a field she left alone sends nothing. The writes are separate
	 * endpoints (timing #3472, type #3870, place #3865, notes #251), so they go one after the
	 * other, and a refusal stops the rest: what was already written stays
	 * written, the rows are read again so they say so, and the form stays
	 * open on what is left to send.
	 */
	async function handleChangeVisit(event: SubmitEvent, visit: Visit) {
		event.preventDefault();
		const hasNewNotes = changeNotes !== (visit.notes ?? '');
		const startedAt = changeStartedAt ? instantFromWall(changeStartedAt, timeZone).toISOString() : undefined;
		const isStartChanged = changeStartedAt !== toDatetimeLocalValue(visit.startedAt, timeZone);
		const duration = parseDurationMinutes(changeDuration);
		if (duration.invalid) {
			changeSubmission.errors = [{ message: DURATION_MINUTES_ERROR, targetId: changeFieldIds(visit).durationMinutes }];
			return;
		}
		const isDurationChanged = (duration.minutes ?? undefined) !== visit.durationMinutes;
		let hasWritten = false;
		let wasSaved = false;
		changeForbidden = '';
		await changeSubmission.run(
			async () => {
				if (isStartChanged || isDurationChanged) {
					await saveVisitTiming(refusing, reference, visit.visitId, {
						startedAt: isStartChanged ? startedAt : undefined,
						durationMinutes: isDurationChanged ? duration.minutes : undefined,
						clear: [
							...(isStartChanged && !startedAt ? (['startedAt'] as const) : []),
							...(isDurationChanged && duration.minutes === undefined ? (['durationMinutes'] as const) : [])
						]
					});
					hasWritten = true;
				}
				if (changeType !== visit.type) {
					await saveVisitType(refusing, reference, visit.visitId, changeType);
					hasWritten = true;
				}
				if (changePlace && changePlace !== visit.place) {
					await saveVisitPlace(refusing, reference, visit.visitId, changePlace);
					hasWritten = true;
				}
				if (hasNewNotes) {
					await saveVisitNotes(refusing, reference, visit.visitId, changeNotes);
					hasWritten = true;
				}
				wasSaved = true;
			},
			refusedAs(changeFieldIds(visit), (message) => (changeForbidden = message))
		);
		if (wasSaved) openVisitForm();
		if (!hasWritten) return;
		await loadVisits();
		if (wasSaved) {
			visitsActed.say(
				visit.scheduledAt
					? `Visit saved: ${formatPlannedVisit(visit, timeZone)}.`
					: 'Visit saved. Not yet scheduled.'
			);
		}
		await loadActivity();
	}

	async function handleReassignVisit(event: SubmitEvent, visit: Visit) {
		event.preventDefault();
		hasAttemptedReassign = true;
		const newStaffId = reassignStaffId;
		if (!newStaffId || reassignBlock) return;
		let emailed: string[] = [];
		let wasSaved = false;
		reassignForbidden = '';
		await reassignSubmission.run(
			async () => {
				wasSaved = await overlap.save(newStaffId, async (allowOverlap) => {
					emailed = await reassignVisit(apiFetchWithSession, reference, visit.visitId, { staffId: newStaffId, allowOverlap });
				});
			},
			refusedAs({ staffId: reassignFieldId(visit) }, (message) => (reassignForbidden = message))
		);
		if (!wasSaved) return;
		openVisitForm();
		await loadVisits();
		const which = visit.scheduledAt
			? `The Visit on ${formatPlannedVisit(visit, timeZone)}`
			: 'The Visit that is not yet scheduled';
		// #2436: who was emailed, never that anyone knows: an email can be
		// sent and still not be read.
		const emailedNames = emailed.map((id) => (id === newStaffId ? staffName(newStaffId) : visit.staffName));
		const told = emailedNames.length > 0 ? ` We emailed ${emailedNames.join(' and ')} to say so.` : '';
		visitsActed.say(`${which} is ${staffName(newStaffId)}'s now, not ${visit.staffName}'s.${told}`);
		await refreshWhoIsOn();
		await loadOnCall();
		await loadActivity();
	}

	// #268/#274: adding is offered to a reader who can actually complete
	// it -- an Owner or Admin, who picks the colleague it is for, or a
	// Doula, who logs her own. A reader who is neither is offered no
	// control rather than a button that 403s.
	const addOpener = $derived(canAddVisit ? { label: 'Add a Visit', onClick: openAdd } : undefined);

	let isAddOpen = $state(false);

	// A drawer that closes without a save puts focus back on what opened it.
	let drawerOpener: HTMLElement | undefined;
	function rememberOpener() {
		drawerOpener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
	}
	$effect(() => {
		if (isMoveOpen || isAddOpen) return;
		untrack(() => {
			drawerOpener?.focus();
			drawerOpener = undefined;
		});
	});

	function openAdd() {
		rememberOpener();
		isSavedMessageFocused = false;
		visitsActed.clear();
		isAddOpen = true;
	}

	// #2755: an address ending in `#add-visit` opens the step the way
	// `#visit-<id>` opens a Visit. The hash is what is tracked, so a Cancel
	// does not open it again.
	const isAddVisitAsked = $derived(page.url.hash === '#add-visit');
	$effect(() => {
		if (isAddVisitAsked && canAddVisit) untrack(openAdd);
	});

	async function focusAfterRedraw(find: () => Element | null | undefined) {
		await tick();
		const target = find();
		if (target instanceof HTMLElement) target.focus();
	}

	async function handleAdded({ scheduledAt, staffId, emailed }: { scheduledAt: string | undefined; staffId: string | undefined; emailed: string[] }) {
		await loadVisits();
		// #2540: the same words a move uses when the Doula it names is emailed.
		const told = staffId && emailed.includes(staffId) ? ` We emailed ${staffName(staffId)} to say so.` : '';
		visitsActed.say(
			staffId && staffId !== callerStaffId
				? `The Visit for ${staffName(staffId)} is added.${told}`
				: 'Your Visit is added.'
		);
		await refreshStatusAfterScheduling(scheduledAt);
		await refreshWhoIsOn();
		await loadOnCall();
		await loadActivity();
		await focusAfterRedraw(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Add a Visit'));
	}

	// The Move step (#3655): the Schedule's own drawer, over a snapshot of
	// the Visit taken when it opened, so a read behind the page never
	// changes what it holds.
	let movingVisit = $state<Visit>();
	let isMoveOpen = $state(false);
	function openMove(visit: Visit) {
		rememberOpener();
		isSavedMessageFocused = false;
		movingVisit = visit;
		visitsActed.clear();
		isMoveOpen = true;
	}

	const movingTarget = $derived(
		movingVisit && { visitId: movingVisit.visitId, engagementId: reference.engagementId, scheduledAt: movingVisit.scheduledAt, scheduledEndAt: movingVisit.scheduledEndAt }
	);
	const movingDescription = $derived(
		movingVisit
			? `${formatPlannedVisit(movingVisit, timeZone)}, ${movingVisit.staffName}`
			: undefined
	);

	async function handleMoved({ scheduledAt, scheduledEndAt }: { scheduledAt: string | undefined; scheduledEndAt: string | undefined }) {
		const moved = movingVisit;
		await loadVisits();
		visitsActed.say(
			scheduledAt
				? `Visit saved: ${formatPlannedVisit({ scheduledAt, scheduledEndAt }, timeZone)}.`
				: 'Visit saved. Not yet scheduled.'
		);
		await refreshStatusAfterScheduling(scheduledAt);
		await loadActivity();
		if (!moved) return;
		await focusAfterRedraw(() =>
			document.querySelector(
				`#${CSS.escape(visitEntryId(moved))} button[aria-label^="Move the Visit"], #${CSS.escape(visitEntryId(moved))} button[aria-label^="Schedule the Visit"]`
			)
		);
	}
</script>

{#snippet reassignVisitForm(visit: Visit)}
	{@const staffFieldId = reassignFieldId(visit)}
	{@const options = reassignOptionsFor(visit)}
	<!--
		#2231: who takes it instead, and the save. #268/#274: asked only of a
		reader the roster read admits, the Owner/Admin rule the BFF applies
		to the write. #909: the Doula it is for now is not offered. #911: the
		rest are marked the way the add picker marks them.
	-->
	<StackedForm onSubmit={(event) => handleReassignVisit(event, visit)}>
		<Heading level={4} text="Reassign the Visit" focusOnAppearing />
		<!-- The same gate the add form's summary carries, for #1228's reason. -->
		{#if hasAttemptedReassign && reassignBlock}
			<ErrorSummary errors={[{ message: reassignBlock, targetId: staffFieldId }]} />
		{:else if reassignSubmission.errors.length > 0}
			<ErrorSummary errors={reassignSubmission.errors} />
		{/if}
		<LabeledField
			id={staffFieldId}
			label="Who takes this Visit instead?"
			hint={unnameableHint(doulas ?? [], options)}
			error={reassignBlock || reassignSubmission.errorFor(staffFieldId)}
			width={widthToHold(options)}
		>
			{#snippet children({ id, describedBy, invalid, width })}
				<Select
					{id}
					{describedBy}
					{invalid}
					{width}
					{options}
					placeholder="Choose a Doula"
					value={reassignStaffId}
					onChange={(value) => (reassignStaffId = value)}
					required
				/>
			{/snippet}
		</LabeledField>
		{#if reassignForbidden}
			<Notice variant="error" message={reassignForbidden} isFocusedOnAppear />
		{/if}
		{#if overlapWarning}
			<Notice variant="warning" message={overlapWarning} isFocusedOnAppear />
		{/if}
		<cluster-l space="var(--space-3)">
			<Button label={overlapWarning ? 'Reassign anyway' : 'Reassign the Visit'} type="submit" loading={reassignSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={() => cancelVisitChange(visit, 'reassign')} />
		</cluster-l>
	</StackedForm>
{/snippet}

{#snippet changeVisitForm(visit: Visit)}
	<StackedForm onSubmit={(event) => handleChangeVisit(event, visit)}>
		{@const fieldIds = changeFieldIds(visit)}
		<Heading level={4} text="Change the Visit" />
		{#if changeSubmission.errors.length > 0}
			<ErrorSummary errors={changeSubmission.errors} />
		{/if}
		<!-- #3472: when the Visit began and how long it lasted, asked of every
		     reader who may write its notes. Each is optional and clears when emptied. -->
		<LabeledField
			id={fieldIds.startedAt}
			label="Started at"
			hint="Leave it empty if you have not recorded it."
			error={changeSubmission.errorFor(fieldIds.startedAt)}
		>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					type="datetime-local"
					value={changeStartedAt}
					onInput={(value) => (changeStartedAt = value)}
				/>
			{/snippet}
		</LabeledField>
		<LabeledField
			id={fieldIds.durationMinutes}
			label="How long it lasted"
			error={changeSubmission.errorFor(fieldIds.durationMinutes)}
			width={4}
		>
			{#snippet children({ id, describedBy, invalid, width })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					{width}
					inputmode="numeric"
					suffix="minutes"
					value={changeDuration}
					onInput={(value) => (changeDuration = value)}
				/>
			{/snippet}
		</LabeledField>
		<RadioGroup
			legend="Visit type"
			name={typeGroupName(visit)}
			options={VISIT_TYPES}
			value={changeType}
			onChange={(value) => (changeType = value)}
			error={changeSubmission.errorFor(fieldIds.type)}
		/>
		<RadioGroup
			legend="Where it happened"
			name={placeGroupName(visit)}
			options={visitPlaces}
			value={changePlace}
			onChange={(value) => (changePlace = value)}
			error={changeSubmission.errorFor(fieldIds.place)}
		/>
		<!-- #251: any Staff member who may read this Visit may also write its
		     notes, so this question is asked of every reader. -->
		<div {@attach focusNotesAtEnd}>
			<LabeledField id={fieldIds.notes} label="Notes" error={changeSubmission.errorFor(fieldIds.notes)}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea
						{id}
						{describedBy}
						{invalid}
						value={changeNotes}
						onInput={(value) => (changeNotes = value)}
					/>
				{/snippet}
			</LabeledField>
		</div>
		{#if changeForbidden}
			<Notice variant="error" message={changeForbidden} isFocusedOnAppear />
		{/if}
		<cluster-l space="var(--space-3)">
			<Button label="Save changes" type="submit" loading={changeSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={() => cancelVisitChange(visit)} />
		</cluster-l>
	</StackedForm>
{/snippet}

<!--
	#3030: one Visit is one ruled entry: its day, type and Doula, and beside
	them the note and the acts that open its change. Pressing one swaps the
	note and the acts for the form, in the entry's own place; Cancel or Save
	puts them back.
-->
{#snippet visitEntry(visit: Visit)}
	{@const dayId = `visit-${visit.visitId}-day`}
	<SwapEntry id={visitEntryId(visit)} isOpen={isVisitFormOpen(visit)}>
		{#snippet facts()}
			<strong class="visit-day" id={dayId}><VisitWhen at={visit.scheduledAt} endAt={visit.scheduledEndAt} {timeZone} /></strong>
			<span class="visit-who">{visitTypeLabel(visit.type)}, <VisitDoula name={visit.staffName} isOffEngagement={visit.isOffEngagement} /></span>
		{/snippet}
		{#snippet acts()}
			{#if !isVisitFormOpen(visit)}
				<Button
					label={visit.scheduledAt ? 'Move' : 'Schedule'}
					ariaLabel={actName(visit.scheduledAt ? 'Move the Visit' : 'Schedule the Visit', visit)}
					variant="link"
					describedBy={dayId}
					onClick={() => openMove(visit)}
				/>
				<Button
					label={visit.notes ? 'Change' : 'Write notes'}
					ariaLabel={actName(visit.notes ? 'Change the Visit' : 'Write notes on the Visit', visit)}
					variant="link"
					describedBy={dayId}
					onClick={() => openVisitForm({ visit, act: 'change' })}
					focusOnAppearing={refocusedVisitOpener === visit.visitId}
				/>
				<!-- #2231: an Owner's or an Admin's, where somebody else can take it. -->
				{#if canAssignVisits && reassignOptionsFor(visit).length > 0}
					<Button
						label="Reassign"
						ariaLabel={actName('Reassign the Visit', visit)}
						variant="link"
						describedBy={dayId}
						onClick={() => openVisitForm({ visit, act: 'reassign' })}
						focusOnAppearing={refocusedVisitOpener === `${visit.visitId}:reassign`}
					/>
				{/if}
			{/if}
		{/snippet}
		{#snippet body()}
			{@const timing = visitTimingText(visit, (at) => formatScheduledVisit(at, timeZone))}
			{#if timing}
				<Text text={timing} />
			{/if}
			{#if visit.place}
				<Text text={visitPlaceLabel(visit.place)} />
			{/if}
			{#if visit.notes}
				<p class="visit-note">{visit.notes}</p>
			{/if}
			{#if visit.takesListItems || visit.listItems?.length}
				{@render visitList(visit.listItems ?? [], Boolean(visit.takesListItems) && !isClientErased)}
			{/if}
		{/snippet}
		{#snippet form()}
			{#if changingVisit?.visitId === visit.visitId}
				{@render changeVisitForm(visit)}
			{:else}
				{@render reassignVisitForm(visit)}
			{/if}
		{/snippet}
	</SwapEntry>
{/snippet}

{#snippet visitList(items: NonNullable<Visit['listItems']>, canAdd: boolean, note?: string)}
	<VisitList
		items={staffItems(items, timeZone)}
		level={4}
		{note}
		{canAdd}
		onAdd={async (text) => {
			await addStaffItem(apiFetchWithSession, reference, text);
			await afterListAct();
		}}
		onMarkDone={async (itemId) => {
			await markItemDone(apiFetchWithSession, reference, itemId);
			await afterListAct();
		}}
		onMovedOn={loadVisits}
	/>
{/snippet}

{#snippet addSeveral()}
	<Link
		href={resolve('/practices/[practiceId]/engagements/[engagementId]/add-visits', { practiceId: reference.practiceId, engagementId: reference.engagementId })}
		label="Add several Visits"
	/>
{/snippet}

{#if rosterError}
	<Notice variant="error" message={rosterError} />
{/if}

{#if !visitsLoad.error && visitsZoneNote}
	<Text text={visitsZoneNote} tone="muted" />
{/if}

{#if !visitsLoad.hasSettled}
	<!-- #2258: until the read lands the section says it is loading,
	     never "No Visits yet.". -->
	<Skeleton label="Loading the Visits" />
{:else if visitsLoad.error}
	{@render loadFailure('the Visits', loadVisits)}
{:else}
	{#if loadedVisits.length > 0}
		<cluster-l space="var(--space-4)" align="center">
			<Heading level={3} text="Coming up" />
			{#if addOpener}
				<Button
					label={addOpener.label}
					variant="secondary"
					onClick={addOpener.onClick}
				/>
				{@render addSeveral()}
			{/if}
			{#if lastVisit?.scheduledAt}
				<Link
					href="#visit-{lastVisit.visitId}"
					label="Last Visit: {formatCalendarWeekdayDay(dayIn(new Date(lastVisit.scheduledAt), timeZone), timeZone)}"
					onClick={showLastVisit}
				/>
			{/if}
		</cluster-l>
	{/if}
	{#if visitsActed.message}
		<Notice variant="status" message={visitsActed.message} isFocusedOnAppear={isSavedMessageFocused} />
	{/if}
	{#if erasedVisitsNote}
		<Notice variant="info" message={erasedVisitsNote} />
	{/if}
	{#if loadedVisits.length === 0}
		<EmptyState message="No Visits yet." action={addOpener} />
		{#if addOpener}
			{@render addSeveral()}
		{/if}
	{:else}
		{#if comingVisits.length > 0}
			<ul class="visit-log">
				{#each comingVisits as visit (visit.visitId)}
					{@render visitEntry(visit)}
				{/each}
			</ul>
		{:else}
			<Text text="No Visit scheduled." />
		{/if}
		{#if waitingListItems.length > 0}
			{@render visitList(waitingListItems, false, 'Kept for the next Visit')}
		{/if}
		{#if earlierVisits.length > 0 || visits.hasMore}
			<Heading level={3} text="Earlier" />
			{#if earlierVisits.length > 0}
				<ul class="visit-log">
					{#each earlierVisits as visit (visit.visitId)}
						{@render visitEntry(visit)}
					{/each}
				</ul>
			{/if}
			{#if visits.loadMoreError}
				<Notice variant="error" message={visits.loadMoreError} />
			{/if}
			{#if visits.hasMore}
				<div>
					<Button
						label={visits.loadMoreError ? 'Try again' : 'Show earlier Visits'}
						variant="secondary"
						loading={visits.isLoadingMore}
						onClick={showEarlierVisits}
					/>
				</div>
			{/if}
		{/if}
	{/if}
{/if}

<MoveVisitDrawer
	bind:open={isMoveOpen}
	practiceId={reference.practiceId}
	visit={movingTarget}
	description={movingDescription}
	{timeZone}
	{zoneHint}
	canClear
	onMoved={handleMoved}
/>

{#if canAddVisit}
	<AddVisitDrawer
		bind:open={isAddOpen}
		practiceId={reference.practiceId}
		callerStaffId={session.staffId}
		canName={canAssignVisits}
		{timeZone}
		now={new Date()}
		{zoneHint}
		day=""
		knownEngagementId={reference.engagementId}
		isDayOptional
		onAdded={handleAdded}
	/>
{/if}

<style>
	.visit-log {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.visit-day {
		font-weight: var(--font-weight-semibold);
		font-variant-numeric: tabular-nums;
	}

	.visit-who {
		color: var(--color-on-surface-variant);
	}

	.visit-note {
		margin: 0;
		max-inline-size: var(--measure);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
