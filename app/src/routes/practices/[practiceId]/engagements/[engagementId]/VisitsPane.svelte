<script lang="ts">
	import { tick, untrack, type ComponentProps } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import {
		toldWords,
		visitPlaceLabel,
		visitPlaces,
		visitTimingText,
		visitTypeLabel,
		type Visit
	} from '#lib/engagementDetail.js';
	import { assigneeBlock, birthAdditionLine, visitAssigneeOptions } from '#lib/staff.js';
	import { joinLength, LENGTH_ERROR, lengthFieldId, NO_LENGTH, splitLength } from '#lib/hours.js';
	import { staffItems } from '#lib/visitList.js';
	import { landOnRow } from '#lib/landOnRow.js';
	import { formatCalendarWeekdayDay, formatPlannedVisit, formatScheduledVisit, formatVisitClock, toDatetimeLocalValue } from '#lib/dates.js';
	import { OverlapCheck } from '#lib/visitOverlap.svelte.js';
	import { dayIn, readerTimeZone, zoneNote } from '#lib/zonedTime.js';
	import { KEPT_NOT_SENT, isUnsentId, wasKept } from '#lib/unsentWrites.svelte.js';
	import { keptVisitChange } from '#lib/keptVisitChange.svelte.js';
	import type { ShownVisit } from '#lib/unsentOverlay.js';
	import { isDoula, isAttachedByOwnVisit } from '#lib/roles.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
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
	import LengthFields from '#lib/components/molecules/LengthFields.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import VisitList from '#lib/components/organisms/VisitList.svelte';
	import AddVisitDrawer from '#lib/components/organisms/AddVisitDrawer.svelte';
	import MoveVisitDrawer from '#lib/components/organisms/MoveVisitDrawer.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import { refusedAs } from '#lib/refusalView.js';
	import OutOfDateNotice from './OutOfDateNotice.svelte';
	import type { Properties } from './VisitsPane.types.js';

	let {
		section,
		session,
		reference,
		doulas,
		onBirth,
		rosterError,
		isClientErased,
		isCareEnded,
		missingLengths,
		erasedBecause,
		loadFailure
	}: Properties = $props();

	// A Visit's day and time are the Practice's own (ADR-0036), here as on the Schedule.
	const timeZone = $derived(session.timezone);
	const callerStaffId = $derived(session.staffId);
	const erasedVisitsNote = $derived(erasedBecause('no Visit can be added'));

	// Coming up from the read's own `upcoming`, the Earlier run from the paged
	// items (#2755).
	const comingVisits = $derived(section.upcoming);
	const earlierVisits = $derived(section.before);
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
	let changeDuration = $state(NO_LENGTH);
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
			changeDuration = splitLength(change.visit.durationMinutes);
			changeType = change.visit.type;
			changePlace = change.visit.place;
		}
	}

	// Returns focus to the Button that opened the form: Change or Reassign.
	function cancelVisitChange(visit: Visit, act: 'change' | 'reassign' = 'change') {
		openVisitForm();
		refocusedVisitOpener = act === 'change' ? visit.visitId : `${visit.visitId}:reassign`;
	}

	const actName = (act: string, visit: Visit) =>
		visit.scheduledAt ? `${act} on ${formatPlannedVisit(visit, timeZone)}` : `${act} not yet scheduled`;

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
		const target = section.lastVisit;
		if (!target) return;
		while (section.earlier.hasMore && loadedVisits.every((visit) => visit.visitId !== target.visitId)) {
			await section.earlier.loadMore();
			if (section.earlier.loadMoreError) break;
		}
		await tick();
		focusVisitEntry(target);
	}

	// "Show earlier Visits": the BFF's next page, with focus on the first
	// entry it brought, so the Tab order does not skip what was added.
	async function showEarlierVisits() {
		const known = new Set(earlierVisits.map((visit) => visit.visitId));
		await section.earlier.loadMore();
		if (section.earlier.loadMoreError) return;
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

	const isMissingLength = (visit: Visit) => missingLengths.some((missing) => missing.visitId === visit.visitId);

	// The length comes first where the hours wait on it: it sits above Notes,
	// off a phone's screen once Notes has focus.
	function startWriting(visit: Visit, notes: HTMLElement) {
		const hoursId = changeFieldIds(visit).durationMinutes;
		if (isMissingLength(visit)) document.querySelector<HTMLElement>(`#${CSS.escape(hoursId)}`)?.focus();
		else focusNotesAtEnd(notes);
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
		if (hasLandedOnVisit || !landOnVisitId || !section.hasSettled) {
			return;
		}
		const visit = loadedVisits.find((row) => row.visitId === landOnVisitId);
		if (!visit) {
			// A Visit past the first page: read on, a page at a time, until it
			// is there or the Visits run out. The cap stops a link that names
			// a Visit this Engagement does not hold from reading them all.
			if (section.earlier.hasMore && !section.earlier.isLoadingMore && !section.earlier.loadMoreError && arrivalPagesRead < MAX_ARRIVAL_PAGES) {
				arrivalPagesRead += 1;
				void section.earlier.loadMore();
			}
			return;
		}
		hasLandedOnVisit = true;
		void tick().then(() => landOnRow(visitEntryId(visit)));
	});

	const VISIT_TYPES = (['prenatal', 'birth', 'postpartum'] as const).map((value) => ({ value, label: visitTypeLabel(value) }));
	const typeGroupName = (visit: Visit) => `change-visit-type-${visit.visitId}`;
	const placeGroupName = (visit: Visit) => `change-visit-place-${visit.visitId}`;
	const durationName = (visit: Visit) => `change-visit-duration-${visit.visitId}`;
	const changeFieldIds = (visit: Visit) => ({
		startedAt: `change-visit-started-at-${visit.visitId}`,
		durationMinutes: lengthFieldId(durationName(visit)),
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

	const reassignAddition = $derived(
		reassignStaffId
			? birthAdditionLine(reassignStaffId, { onBirth, assignees: doulas, callerStaffId, doesCallerJoin: isAttachedByOwnVisit(session) })
			: ''
	);

	function reassignOptionsFor(visit: Visit) {
		return visitAssigneeOptions(doulas ?? [], timeZone, { callerStaffId, currentAssigneeStaffId: visit.staffId });
	}

	function staffName(staffId: string): string {
		return doulas?.find((doula) => doula.staffId === staffId)?.name ?? 'the Doula';
	}

	/* The smallest step of #1216's scale that holds a picker's longest
	   option, which is the count `Select` asks for (a narrower box cuts the
	   chosen name off). Past the scale's top it is the top step, never the
	   whole column (#1999): a step counts `ch`, the width of a digit, and
	   a name in a proportional face is narrower than that, so the 35
	   characters of "Trish Halvorsen (no accepted Offer)" still show
	   whole in the 30 step, as the walk of 2026-10-26 saw. */
	function widthToHold(options: readonly { label: string }[]): InputWidth {
		const longest = Math.max(0, ...options.map((option) => option.label.length));
		return INPUT_WIDTHS.find((width) => width >= longest) ?? 30;
	}

	const keptChange = keptVisitChange();

	// The sends, their order and what they make stale are the section's.
	async function handleChangeVisit(event: SubmitEvent, visit: Visit) {
		event.preventDefault();
		const duration = joinLength(changeDuration);
		if (duration.invalid) {
			changeSubmission.errors = [{ message: LENGTH_ERROR, targetId: changeFieldIds(visit).durationMinutes }];
			return;
		}
		const edit = {
			startedAt: changeStartedAt,
			durationMinutes: duration.minutes,
			type: changeType,
			place: changePlace,
			notes: changeNotes
		};
		const isLengthMissing = isMissingLength(visit);
		let wasSaved = false;
		changeForbidden = '';
		let hasWritten = false;
		const isKept = await wasKept(async () => {
			hasWritten = await section.change(visit, edit, async (send) => {
				await changeSubmission.run(
					async () => {
						await send();
						wasSaved = true;
					},
					refusedAs(changeFieldIds(visit), (message) => (changeForbidden = message))
				);
				if (wasSaved) openVisitForm();
			});
		});
		if (wasSaved && hasWritten) {
			const when = visit.scheduledAt ? `Visit saved: ${formatPlannedVisit(visit, timeZone)}.` : 'Visit saved. Not yet scheduled.';
			const saved = isLengthMissing && duration.minutes === undefined ? `${when} No length recorded.` : when;
			visitsActed.say(isKept ? KEPT_NOT_SENT : saved);
			if (!isKept) return;
			keptChange.follow({
				visitId: visit.visitId,
				onSent: () => {
					// Said without taking focus: the person may be on to something else.
					if (openVisitChange !== undefined || !['', KEPT_NOT_SENT].includes(visitsActed.message)) return;
					isSavedMessageFocused = false;
					visitsActed.say(saved);
				},
				canReopen: () => openVisitChange === undefined && !isAddOpen && !isMoveOpen,
				onRefused: (words) => {
					openVisitForm({ visit: loadedVisits.find((each) => each.visitId === visit.visitId) ?? visit, act: 'change' });
					changeStartedAt = edit.startedAt;
					changeDuration = splitLength(edit.durationMinutes);
					changeType = edit.type;
					changePlace = edit.place;
					changeNotes = edit.notes;
					changeForbidden = words;
				}
			});
		}
	}

	async function handleReassignVisit(event: SubmitEvent, visit: Visit) {
		event.preventDefault();
		hasAttemptedReassign = true;
		const newStaffId = reassignStaffId;
		if (!newStaffId || reassignBlock) return;
		let emailed: string[] = [];
		let wasSaved = false;
		reassignForbidden = '';
		await section.reassign(visit.visitId, newStaffId, async (send) => {
			await reassignSubmission.run(
				async () => {
					wasSaved = await overlap.save(newStaffId, async (allowOverlap) => {
						emailed = await send(allowOverlap);
					});
				},
				refusedAs({ staffId: reassignFieldId(visit) }, (message) => (reassignForbidden = message))
			);
			if (wasSaved) openVisitForm();
		});
		if (!wasSaved) return;
		const which = visit.scheduledAt
			? `The Visit on ${formatPlannedVisit(visit, timeZone)}`
			: "The Visit that isn't yet scheduled";
		const emailedNames = emailed.map((id) => (id === newStaffId ? staffName(newStaffId) : visit.staffName));
		const told = toldWords(emailedNames, false);
		visitsActed.say(`${which} is ${staffName(newStaffId)}'s now, not ${visit.staffName}'s.${told}`);
	}

	// #268/#274: adding is offered to a reader who can actually complete
	// it -- an Owner or Admin, who picks the colleague it is for, or a
	// Doula, who logs her own. A reader who is neither is offered no
	// control rather than a button that 403s.
	// Nor while the Visits are out of date: the last save may have added it already.
	const addOpener = $derived(canAddVisit && !section.isOutOfDate ? { label: 'Add a Visit', onClick: openAdd } : undefined);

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

	const focusAdd = () =>
		focusAfterRedraw(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Add a Visit'));

	async function handleAdded({ visitId, staffId, emailed, isClientEmailed }: Parameters<ComponentProps<typeof AddVisitDrawer>['onAdded']>[0]) {
		await section.saved('visitAdded');
		if (isUnsentId(visitId)) {
			visitsActed.say(KEPT_NOT_SENT);
			await focusAdd();
			return;
		}
		// #2540: the same words a move uses when the Doula it names is emailed.
		const told = toldWords(staffId && emailed.includes(staffId) ? [staffName(staffId)] : [], isClientEmailed);
		visitsActed.say(
			staffId && staffId !== callerStaffId
				? `The Visit for ${staffName(staffId)} is added.${told}`
				: `Your Visit is added.${told}`
		);
		await focusAdd();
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

	async function handleMoved({ scheduledAt, scheduledEndAt, isKept, isClientEmailed }: Parameters<ComponentProps<typeof MoveVisitDrawer>['onMoved']>[0]) {
		const moved = movingVisit;
		await section.saved('visitMoved');
		if (isKept) visitsActed.say(KEPT_NOT_SENT);
		else visitsActed.say(
			(scheduledAt
				? `Visit saved: ${formatPlannedVisit({ scheduledAt, scheduledEndAt }, timeZone)}.`
				: 'Visit saved. Not yet scheduled.') + toldWords([], isClientEmailed)
		);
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
	<StackedForm onSubmit={(event) => handleReassignVisit(event, visit)} onCancel={() => cancelVisitChange(visit, 'reassign')} keeps="reassign-visit:{visit.visitId}">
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
		{#if reassignAddition}
			<p class="addition" role="status">{reassignAddition}</p>
		{/if}
		{#if reassignForbidden}
			<Notice variant="error" message={reassignForbidden} isFocusedOnAppear />
		{/if}
		{#if overlapWarning}
			<Notice variant="warning" message={overlapWarning} isFocusedOnAppear />
		{/if}
		<FormActions>
			<Button label={overlapWarning ? 'Reassign anyway' : 'Reassign the Visit'} type="submit" loading={reassignSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={() => cancelVisitChange(visit, 'reassign')} />
		</FormActions>
	</StackedForm>
{/snippet}

{#snippet changeVisitForm(visit: Visit)}
	<StackedForm onSubmit={(event) => handleChangeVisit(event, visit)} onCancel={() => cancelVisitChange(visit)} keeps="change-visit:{visit.visitId}">
		{@const fieldIds = changeFieldIds(visit)}
		<Heading level={4} text="Change the Visit" />
		{#if changeSubmission.errors.length > 0}
			<ErrorSummary errors={changeSubmission.errors} />
		{/if}
		<!-- #3472: when the Visit began and how long it lasted, asked of every
		     reader who may write its notes. Each is optional and clears when emptied. -->
		<FieldRow>
			<LabeledField
				id={fieldIds.startedAt}
				label="Started at"
				hint={visit.scheduledAt
					? `Leave it empty if it started at ${formatVisitClock({ scheduledAt: visit.scheduledAt }, timeZone)}, as planned.`
					: "Leave it empty if you haven't recorded it."}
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
			<LengthFields
				name={durationName(visit)}
				legend="How long it lasted"
				parts={changeDuration}
				error={changeSubmission.errorFor(fieldIds.durationMinutes)}
				onChange={(parts) => (changeDuration = parts)}
			/>
		</FieldRow>
		{#if !isUnsentId(visit.visitId)}
		<RadioGroup
			legend="Visit type"
			name={typeGroupName(visit)}
			options={VISIT_TYPES}
			value={changeType}
			onChange={(value) => (changeType = value)}
			error={changeSubmission.errorFor(fieldIds.type)}
		/>
		{/if}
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
		<div {@attach (wrapper: HTMLElement) => untrack(() => startWriting(visit, wrapper))}>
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
		<FormActions>
			<Button label="Save changes" type="submit" loading={changeSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={() => cancelVisitChange(visit)} />
		</FormActions>
	</StackedForm>
{/snippet}

<!--
	#3030: one Visit is one ruled entry: its day, type and Doula, and beside
	them the note and the acts that open its change. Pressing one swaps the
	note and the acts for the form, in the entry's own place; Cancel or Save
	puts them back.
-->
{#snippet visitEntry(visit: ShownVisit)}
	{@const dayId = `visit-${visit.visitId}-day`}
	<SwapEntry id={visitEntryId(visit)} isOpen={isVisitFormOpen(visit)}>
		{#snippet facts()}
			<strong class="visit-day" id={dayId}><VisitWhen at={visit.scheduledAt} endAt={visit.scheduledEndAt} {timeZone} /></strong>
			<span class="visit-who">{isUnsentId(visit.visitId) ? '' : `${visitTypeLabel(visit.type)}, `}<VisitDoula name={visit.staffName || staffName(visit.staffId)} isOffEngagement={visit.isOffEngagement} /></span>
			{#if visit.unsent === 'unsettled'}
				<Link href={resolve('/practices/[practiceId]/not-sent', { practiceId: reference.practiceId })} label="Not sent. Choose what to do" />
			{:else if visit.unsent}
				<div><Badge label="Not sent yet" variant="neutral" icon="clock" /></div>
			{/if}
		{/snippet}
		{#snippet acts()}
			{#if !isVisitFormOpen(visit) && !section.isOutOfDate}
				<Button
					label={visit.scheduledAt ? 'Move' : 'Schedule'}
					ariaLabel={actName(visit.scheduledAt ? 'Move the Visit' : 'Schedule the Visit', visit)}
					variant="link"
					describedBy={dayId}
					onClick={() => openMove(visit)}
				/>
				<Button
					label="Change"
					ariaLabel={actName('Change the Visit', visit)}
					variant="link"
					describedBy={dayId}
					onClick={() => openVisitForm({ visit, act: 'change' })}
					focusOnAppearing={refocusedVisitOpener === visit.visitId}
				/>
				<!-- #2231: an Owner's or an Admin's, where somebody else can take it. -->
				{#if canAssignVisits && !isUnsentId(visit.visitId) && reassignOptionsFor(visit).length > 0}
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
			{#if (visit.takesListItems && !section.isOutOfDate) || visit.listItems?.length}
				{@render visitList(visit.listItems ?? [], Boolean(visit.takesListItems) && !isClientErased, `visit-list:${visit.visitId}`)}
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

{#snippet visitList(items: NonNullable<Visit['listItems']>, canAdd: boolean, keeps: string, note?: string)}
	{@const listed = staffItems(items, timeZone, callerStaffId)}
	<VisitList
		items={section.isOutOfDate ? listed.map((item) => ({ ...item, canChange: false, canMarkDone: false })) : listed}
		level={4}
		{note}
		canAdd={canAdd && !section.isOutOfDate}
		canChange={!isCareEnded}
		{keeps}
		{...section.listActs}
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

<OutOfDateNotice what="Visits" isOutOfDate={section.isOutOfDate} onRetry={() => section.load()} />

{#if !section.error && visitsZoneNote}
	<Text text={visitsZoneNote} tone="muted" />
{/if}

{#if !section.hasSettled}
	<!-- #2258: until the read lands the section says it is loading,
	     never "No Visits yet.". -->
	<Skeleton label="Loading the Visits" />
{:else if section.error}
	{@render loadFailure('the Visits', () => section.load())}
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
			{#if section.lastVisit?.scheduledAt}
				<Link
					href="#visit-{section.lastVisit.visitId}"
					label="Last Visit: {formatCalendarWeekdayDay(dayIn(new Date(section.lastVisit.scheduledAt), timeZone), timeZone)}"
					onClick={showLastVisit}
				/>
			{/if}
		</cluster-l>
	{/if}
	{#if visitsActed.message}
		<Notice variant="status" message={visitsActed.message} isFocusedOnAppear={isSavedMessageFocused || section.isOutOfDate} />
	{/if}
	{#if erasedVisitsNote}
		<Notice variant="info" message={erasedVisitsNote} />
	{/if}
	{#if loadedVisits.length === 0}
		<!-- A list out of date does not know it is empty. -->
		{#if !section.isOutOfDate}
			<EmptyState message="No Visits yet." action={addOpener} />
			{#if addOpener}
				{@render addSeveral()}
			{/if}
		{/if}
	{:else}
		{#if comingVisits.length > 0}
			<ul class="visit-log">
				{#each comingVisits as visit (visit.visitId)}
					{@render visitEntry(visit)}
				{/each}
			</ul>
		{:else if !section.isOutOfDate}
			<Text text="No Visit scheduled." />
		{/if}
		{#if section.waitingListItems.length > 0}
			{@render visitList(section.waitingListItems, false, 'next-visit-list', 'Kept for the next Visit')}
		{/if}
		{#if earlierVisits.length > 0 || section.earlier.hasMore}
			<Heading level={3} text="Earlier" />
			{#if earlierVisits.length > 0}
				<ul class="visit-log">
					{#each earlierVisits as visit (visit.visitId)}
						{@render visitEntry(visit)}
					{/each}
				</ul>
			{/if}
			{#if section.earlier.loadMoreError}
				<Notice variant="error" message={section.earlier.loadMoreError} />
			{/if}
			{#if section.earlier.hasMore}
				<div>
					<Button
						label={section.earlier.loadMoreError ? 'Try again' : 'Show earlier Visits'}
						variant="secondary"
						loading={section.earlier.isLoadingMore}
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
		doesCallerJoin={isAttachedByOwnVisit(session)}
		knownDoulaIds={onBirth}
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

	.addition {
		margin: 0;
		color: var(--color-on-surface-variant);
		font-size: var(--text-body-sm-size);
		overflow-wrap: anywhere;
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
