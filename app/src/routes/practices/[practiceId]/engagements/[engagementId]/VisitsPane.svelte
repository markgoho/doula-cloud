<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { PaginatedList } from '#lib/paginatedList.svelte.js';
	import type { SectionState } from '#lib/sectionState.svelte.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import {
		createVisit,
		reassignVisit,
		DURATION_MINUTES_ERROR,
		parseDurationMinutes,
		saveVisitNotes,
		saveVisitTiming,
		scheduleVisit,
		visitTimingText,
		visitTypeLabel,
		type Visit
	} from '#lib/engagementDetail.js';
	import { assigneeBlock, unnameableHint, visitAssigneeOptions, type VisitAssignee } from '#lib/staff.js';
	import { landOnRow } from '#lib/landOnRow.js';
	import { formatCalendarWeekdayDay, formatScheduledVisit, toDatetimeLocalValue } from '#lib/dates.js';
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
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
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
		visitsLoad: SectionState<void>;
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
	const visitsZoneNote = $derived(
		loadedVisits.some((visit) => visit.scheduledAt) ? zoneNote(timeZone, readerTimeZone(), new Date()) : undefined
	);

	// Loading the first page and each form's save are separate (#841) so
	// neither action's busy flag lights up the other's control; a failed load
	// says so above the entries, a refused save in its own form, with what
	// was typed kept (item 18): a 400 as the summary naming each field, a 403
	// as one error Notice.
	const createSubmission = new FormSubmission();
	const changeSubmission = new FormSubmission();
	const reassignSubmission = new FormSubmission();
	let createForbidden = $state('');
	let changeForbidden = $state('');
	let reassignForbidden = $state('');
	const isCreatingVisit = $derived(createSubmission.isSubmitting);

	// #250: optional at creation, the same as it is afterward -- a Doula
	// logging a meeting that already happened leaves this blank.
	let newVisitScheduledAt = $state('');
	// #268: who the new Visit is for. Empty until she picks somebody, and
	// only ever rendered for a reader who has a roster to pick from -- a
	// plain Doula sends no assignee at all and the Visit is logged for
	// her, exactly as it was before this field existed.
	// `undefined` is "she has not touched the picker" (#909), which is what
	// falls back to the standing answer below; anything she chooses herself
	// is kept as-is, including after the roster finishes loading. The same
	// Owner also books her colleagues' Visits, so a default that overwrote
	// her own choice would be worse than no default at all.
	let newVisitStaffId = $state<string | undefined>();

	const canAssignVisits = $derived(doulas !== undefined);
	// What the "(cannot be named yet)" marker in those labels means, said
	// once above the field rather than left for a reader to discover by
	// choosing somebody. The empty string when nobody is marked.
	const assigneeHint = $derived(unnameableHint(doulas ?? []));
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
	type VisitChange = 'add' | { visit: Visit; act: 'change' | 'reassign' };
	let openVisitChange = $state<VisitChange | undefined>();
	const changingVisit = $derived(
		typeof openVisitChange === 'object' && openVisitChange.act === 'change' ? openVisitChange.visit : undefined
	);
	const reassigningVisit = $derived(
		typeof openVisitChange === 'object' && openVisitChange.act === 'reassign' ? openVisitChange.visit : undefined
	);
	// What the last add or change did; it takes focus, because the control
	// she pressed went with the form it was in.
	let visitsSavedMessage = $state('');
	// The open change's drafts, each starting on the Visit's current value
	// when the change opens, so a field she leaves alone sends nothing.
	let changeScheduledAt = $state('');
	let changeNotes = $state('');
	let changeStartedAt = $state('');
	let changeDuration = $state('');
	let reassignStaffId = $state('');
	let hasAttemptedReassign = $state(false);
	// #2103: which opener takes focus back after a Cancel -- 'add' for
	// "Add a Visit", or the id of the Visit whose row Change opened the
	// form. Only a Cancel sets it, so a save's status keeps focus.
	let refocusedVisitOpener = $state('');

	function openVisitForm(change?: VisitChange) {
		openVisitChange = change;
		refocusedVisitOpener = '';
		visitsSavedMessage = '';
		changeSubmission.errors = [];
		reassignSubmission.errors = [];
		changeForbidden = '';
		reassignForbidden = '';
		reassignStaffId = '';
		hasAttemptedReassign = false;
		if (typeof change === 'object') {
			changeScheduledAt = toDatetimeLocalValue(change.visit.scheduledAt, timeZone);
			changeNotes = change.visit.notes ?? '';
			changeStartedAt = toDatetimeLocalValue(change.visit.startedAt, timeZone);
			changeDuration = change.visit.durationMinutes?.toString() ?? '';
		}
	}

	// Returns focus to the Button that opened the form: Change or Write notes,
	// or Reassign.
	function cancelVisitChange(visit: Visit, act: 'change' | 'reassign' = 'change') {
		openVisitForm();
		refocusedVisitOpener = act === 'change' ? visit.visitId : `${visit.visitId}:reassign`;
	}

	const actName = (act: string, visit: Visit) =>
		visit.scheduledAt ? `${act} on ${formatScheduledVisit(visit.scheduledAt, timeZone)}` : `${act} not yet scheduled`;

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

	// #2755: an address ending in `#add-visit` opens the form the way
	// `#visit-<id>` opens a Visit. The hash is what is tracked, so a Cancel
	// does not open the form again.
	const isAddVisitAsked = $derived(page.url.hash === '#add-visit');
	$effect(() => {
		if (isAddVisitAsked && canAddVisit) {
			untrack(() => {
				if (openVisitChange !== 'add') openVisitForm('add');
			});
		}
	});

	// #909: the standing answer to "Who is this Visit for?" for a reader who is
	// herself on the roster: a Doula-Owner is being asked a question the
	// service can already answer -- `assignee` in api/internal/visit reads
	// an absent assignee as the caller, which is exactly why a plain Doula
	// is never asked at all. Derived from the loaded roster rather than
	// from her roles, so the value is always an option the picker really
	// offers: an Owner or Admin who holds no Doula role is not on this
	// list, gets `''`, and must answer for herself.
	const defaultVisitStaffId = $derived(
		doulas?.some((doula) => doula.staffId === callerStaffId) ? callerStaffId : ''
	);
	// One derivation, both pickers (#911), taking #909's per-caller axis on
	// the way through: two independently built lists on one page is the
	// failure this closes, so neither picker can come to disagree with the
	// other about who is on offer or about how she is drawn. The reassign
	// picker adds its own per-Visit exclusion at the call site.
	const createAssigneeOptions = $derived(visitAssigneeOptions(doulas ?? [], { callerStaffId }));
	// A question with one answer is not a question: one nameable option is
	// the Visit's Doula, sent without being asked.
	const isVisitQuestion = $derived(
		canAssignVisits && (createAssigneeOptions.length !== 1 || !!assigneeBlock(doulas ?? [], createAssigneeOptions[0]!.value))
	);
	const soleVisitStaffId = $derived(canAssignVisits && !isVisitQuestion ? createAssigneeOptions[0]!.value : '');
	const visitStaffId = $derived(newVisitStaffId ?? (soleVisitStaffId || defaultVisitStaffId));
	// The hard block, derived rather than raised on submit: the refusal
	// and its remedy are on screen the moment she picks the name, and
	// handleCreateVisit below returns without sending anything. Prevented
	// here, still enforced at the BFF (api/internal/visit/roles.go).
	//
	// #1228: an empty pick used to fall to the Select's own `required` --
	// StackedForm's `novalidate` (ADR-0021) takes that away, so an empty
	// visitStaffId is refused here too, but only once a submit has been
	// attempted (hasAttemptedCreateVisit): there is no live indicator for
	// "nothing chosen yet" the way #911's ineligible-pick block already is
	// one. Guarded on canAssignVisits, because visitStaffId also reads ''
	// for a plain Doula logging her own Visit, who is never shown this
	// picker at all and so has nothing to refuse.
	let hasAttemptedCreateVisit = $state(false);
	const newVisitBlock = $derived(
		canAssignVisits && !visitStaffId
			? (hasAttemptedCreateVisit ? 'Select who this Visit is for' : '')
			: assigneeBlock(doulas ?? [], visitStaffId)
	);

	// The same block the create picker carries (#911): the reassign picker
	// offers the same people from the same list, so it refuses the same
	// choice with the same words.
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

	/* Closes the add form blank. Back to untouched, not to empty: the next
	   Visit she logs starts on the same standing answer this one did. */
	function closeAddVisit() {
		newVisitScheduledAt = '';
		newVisitStaffId = undefined;
		hasAttemptedCreateVisit = false;
		createSubmission.errors = [];
		createForbidden = '';
		openVisitForm();
	}

	// The BFF's `details` keys, in the order each form asks its questions.
	const addDateFieldId = 'new-visit-scheduled-at';
	const addFieldIds = $derived({
		staffId: isVisitQuestion ? 'new-visit-staff' : addDateFieldId,
		scheduledAt: addDateFieldId
	});
	const changeFieldIds = (visit: Visit) => ({
		scheduledAt: `change-visit-scheduled-at-${visit.visitId}`,
		startedAt: `change-visit-started-at-${visit.visitId}`,
		durationMinutes: `change-visit-duration-${visit.visitId}`,
		notes: `change-visit-notes-${visit.visitId}`
	});
	const reassignFieldId = (visit: Visit) => `reassign-visit-staff-${visit.visitId}`;

	function cancelAddVisit() {
		closeAddVisit();
		// The opener is the Visits section's own button, beside its state line
		// or, with no Visit, in the empty line.
		refocusedVisitOpener = 'add';
	}

	// #268: an empty picker means "for me", which is what a Doula logging
	// her own Visit sends -- the same absent assignee this route sent
	// before the field existed.
	async function handleCreateVisit(event: SubmitEvent) {
		event.preventDefault();
		hasAttemptedCreateVisit = true;
		// #911: the request is never sent for somebody this Engagement
		// cannot admit. The refusal and its remedy are already on screen,
		// beside the field, from the moment she was picked.
		if (newVisitBlock) return;
		const scheduledAt = newVisitScheduledAt ? instantFromWall(newVisitScheduledAt, timeZone).toISOString() : undefined;
		const staffId = visitStaffId || undefined;
		let emailed: string[] = [];
		let isAdded = false;
		createForbidden = '';
		await createSubmission.run(
			async () => {
				emailed = await createVisit(refusing, reference, scheduledAt, staffId);
				isAdded = true;
			},
			refusedAs(addFieldIds, (message) => (createForbidden = message))
		);
		if (!isAdded) return;
		closeAddVisit();
		await loadVisits();
		// #2540: the same words a move uses when the Doula it names is emailed.
		const told = staffId && emailed.includes(staffId) ? ` We emailed ${staffName(staffId)} to say so.` : '';
		visitsSavedMessage =
			staffId && staffId !== callerStaffId
				? `The Visit for ${staffName(staffId)} is added.${told}`
				: 'Your Visit is added.';
		await refreshStatusAfterScheduling(scheduledAt);
		await refreshWhoIsOn();
		await loadOnCall();
		await loadActivity();
	}

	/*
	 * #1999: one Visit's change, sent as the writes its fields call for --
	 * a field she left alone sends nothing. The two writes are separate
	 * endpoints (schedule #250, notes #251), so they go one after the
	 * other, and a refusal stops the rest: what was already written stays
	 * written, the rows are read again so they say so, and the form stays
	 * open on what is left to send.
	 */
	async function handleChangeVisit(event: SubmitEvent, visit: Visit) {
		event.preventDefault();
		const scheduledAt = changeScheduledAt ? instantFromWall(changeScheduledAt, timeZone).toISOString() : undefined;
		const isRescheduled = changeScheduledAt !== toDatetimeLocalValue(visit.scheduledAt, timeZone);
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
				if (isRescheduled) {
					// An empty control clears the schedule: `undefined` is
					// scheduleVisit's own way of saying so (engagementDetail.ts).
					await scheduleVisit(refusing, reference, visit.visitId, scheduledAt);
					hasWritten = true;
				}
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
			const savedAt = isRescheduled ? scheduledAt : visit.scheduledAt;
			visitsSavedMessage = savedAt
				? `Visit saved: ${formatScheduledVisit(savedAt, timeZone)}.`
				: 'Visit saved. Not yet scheduled.';
		}
		if (isRescheduled) await refreshStatusAfterScheduling(scheduledAt);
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
				emailed = await reassignVisit(refusing, reference, visit.visitId, newStaffId);
				wasSaved = true;
			},
			refusedAs({ staffId: reassignFieldId(visit) }, (message) => (reassignForbidden = message))
		);
		if (!wasSaved) return;
		openVisitForm();
		await loadVisits();
		const which = visit.scheduledAt
			? `The Visit on ${formatScheduledVisit(visit.scheduledAt, timeZone)}`
			: 'The Visit that is not yet scheduled';
		// #2436: who was emailed, never that anyone knows: an email can be
		// sent and still not be read.
		const emailedNames = emailed.map((id) => (id === newStaffId ? staffName(newStaffId) : visit.staffName));
		const told = emailedNames.length > 0 ? ` We emailed ${emailedNames.join(' and ')} to say so.` : '';
		visitsSavedMessage = `${which} is ${staffName(newStaffId)}'s now, not ${visit.staffName}'s.${told}`;
		await refreshWhoIsOn();
		await loadOnCall();
		await loadActivity();
	}

	// #268/#274: adding is offered to a reader who can actually complete
	// it -- an Owner or Admin, who picks the colleague it is for, or a
	// Doula, who logs her own. A reader who is neither is offered no
	// control rather than a button that 403s. #1999: one secondary
	// opener, beside "Coming up"; the form, and its one primary, only when
	// asked.
	const addOpener = $derived(
		canAddVisit && openVisitChange !== 'add'
			? {
					label: 'Add a Visit',
					onClick: () => openVisitForm('add'),
					focusOnAppearing: refocusedVisitOpener === 'add'
				}
			: undefined
	);
</script>

{#snippet addVisitForm()}
	<StackedForm onSubmit={handleCreateVisit}>
		<Heading level={4} text="Add a Visit" id="add-visit" focusOnAppearing />
		<!--
			Gated on hasAttemptedCreateVisit, not on newVisitBlock alone:
			#911's own live block (an ineligible pick) fires the instant
			she chooses a name, well before any submit, and ErrorSummary's
			own contract ("cannot steal focus from someone who has not
			submitted") assumes errors only ever arrive from a submit.
			Without this gate, picking an ineligible name would yank focus
			to the summary mid-selection (#1228).
		-->
		{#if hasAttemptedCreateVisit && newVisitBlock}
			<ErrorSummary errors={[{ message: newVisitBlock, targetId: 'new-visit-staff' }]} />
		{:else if createSubmission.errors.length > 0}
			<ErrorSummary errors={createSubmission.errors} />
		{/if}
		{#if isVisitQuestion}
			<!--
				#909: this picker opens on the reader herself when she is on
				the roster, with her own option first and marked "(you)".
				GOV.UK's Select guidance says not to pre-select an option for
				a question, and this departs from it on purpose -- the reason
				is recorded in docs/design/govuk-alignment.md, on the commit
				that departed.
				#911: and every name says whether this Engagement can admit
				her, with the hint explaining the marker and the error
				refusing the choice before anything is sent.
			-->
			<LabeledField
				id="new-visit-staff"
				label="Who is this Visit for?"
				hint={assigneeHint}
				error={newVisitBlock || createSubmission.errorFor('new-visit-staff')}
				width={widthToHold(createAssigneeOptions)}
			>
				{#snippet children({ id, describedBy, invalid, width })}
					<Select
						{id}
						{describedBy}
						{invalid}
						{width}
						options={createAssigneeOptions}
						placeholder="Choose a Doula"
						value={visitStaffId}
						onChange={(value) => (newVisitStaffId = value)}
						required
					/>
				{/snippet}
			</LabeledField>
		{/if}
		<!-- A date-time control sizes to its own segments (#1216). -->
		<LabeledField
			id={addDateFieldId}
			label="Scheduled date and time (optional)"
			error={createSubmission.errorFor(addDateFieldId)}
		>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					type="datetime-local"
					value={newVisitScheduledAt}
					onInput={(value) => (newVisitScheduledAt = value)}
				/>
			{/snippet}
		</LabeledField>
		{#if createForbidden}
			<Notice variant="error" message={createForbidden} isFocusedOnAppear />
		{/if}
		<cluster-l space="var(--space-3)">
			<Button label="Save Visit" type="submit" loading={isCreatingVisit} />
			<Button label="Cancel" variant="secondary" onClick={cancelAddVisit} />
		</cluster-l>
	</StackedForm>
{/snippet}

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
			hint={assigneeHint}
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
		<cluster-l space="var(--space-3)">
			<Button label="Reassign the Visit" type="submit" loading={reassignSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={() => cancelVisitChange(visit, 'reassign')} />
		</cluster-l>
	</StackedForm>
{/snippet}

{#snippet changeVisitForm(visit: Visit)}
	<StackedForm onSubmit={(event) => handleChangeVisit(event, visit)}>
		<!-- The form is one typed answer, opened by pressing to write it, so
		     focus goes into Notes, the caret at the end (T3). -->
		{@const fieldIds = changeFieldIds(visit)}
		<Heading level={4} text="Change the Visit" />
		{#if changeSubmission.errors.length > 0}
			<ErrorSummary errors={changeSubmission.errors} />
		{/if}
		<!-- #250: an empty value clears the schedule; emptying the control
		     is the plainer way to ask for that than a separate Clear. -->
		<LabeledField
			id={fieldIds.scheduledAt}
			label="Scheduled date and time"
			hint="Leave it empty if the Visit is not scheduled."
			error={changeSubmission.errorFor(fieldIds.scheduledAt)}
		>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					type="datetime-local"
					value={changeScheduledAt}
					onInput={(value) => (changeScheduledAt = value)}
				/>
			{/snippet}
		</LabeledField>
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
			<strong class="visit-day" id={dayId}><VisitWhen at={visit.scheduledAt} {timeZone} /></strong>
			<span class="visit-who">{visitTypeLabel(visit.type)}, <VisitDoula name={visit.staffName} isOffEngagement={visit.isOffEngagement} /></span>
		{/snippet}
		{#snippet acts()}
			{#if !isVisitFormOpen(visit)}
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
			{#if visit.notes}
				<p class="visit-note">{visit.notes}</p>
			{:else}
				<Text text="No notes yet." tone="muted" />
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
					focusOnAppearing={addOpener.focusOnAppearing}
				/>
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
	{#if visitsSavedMessage}
		<Notice variant="status" message={visitsSavedMessage} isFocusedOnAppear />
	{/if}
	{#if erasedVisitsNote}
		<Notice variant="info" message={erasedVisitsNote} />
	{/if}
	{#if openVisitChange === 'add' && canAddVisit}
		{@render addVisitForm()}
	{/if}
	{#if loadedVisits.length === 0}
		<EmptyState message="No Visits yet." action={addOpener} />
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
