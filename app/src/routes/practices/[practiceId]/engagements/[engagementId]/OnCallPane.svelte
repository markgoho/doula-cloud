<script lang="ts">
	import type { Snippet } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { formatGapTimes } from '#lib/coverageGap.js';
	import { formatCalendarWeekdayDay, formatScheduledVisit, scheduledVisitParts, toDatetimeLocalValue } from '#lib/dates.js';
	import { dayIn, instantFromWall } from '#lib/zonedTime.js';
	import { reasonHint } from '#lib/cannotBeReached.js';
	import { hasOtherOwnerOrAdmin, hasOtherStaff, isOwnerOrAdmin } from '#lib/roles.js';
	import {
		clearGap,
		describeNoWindow,
		nobodyWhen,
		saveGap,
		saveNarrowing,
		type CoverageGap,
		type EngagementDoula,
		type EngagementOnCall
	} from '#lib/onCall.js';
	import type { FormError } from '#lib/formErrors.js';
	import CoverageGapWhen from '#lib/components/molecules/CoverageGapWhen.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import type { PageData } from './$types';

	interface Properties {
		session: PageData['session'];
		reference: { practiceId: string; engagementId: string };
		onCall: EngagementOnCall | undefined;
		onCallError: string;
		isOnCallEnded: boolean;
		todayInZone: string;
		now: Date;
		isAttachQuestion: boolean;
		putDoulaOnWords: string;
		narrowFrom: Record<string, string>;
		narrowTo: Record<string, string>;
		loadFailure: Snippet<[string, () => void]>;
		loadOnCall: () => Promise<void>;
		loadActivity: () => Promise<void>;
		onPutDoulaOn: (event: MouseEvent) => void;
		onGiveDueDate?: () => void;
		canGiveDueDate?: boolean;
		isDoulaWanted?: boolean;
	}

	let {
		session,
		reference,
		onCall,
		onCallError,
		isOnCallEnded,
		todayInZone,
		now,
		isAttachQuestion,
		putDoulaOnWords,
		narrowFrom = $bindable(),
		narrowTo = $bindable(),
		loadFailure,
		loadOnCall,
		loadActivity,
		onPutDoulaOn,
		onGiveDueDate,
		canGiveDueDate = false,
		isDoulaWanted = false
	}: Properties = $props();

	const timeZone = $derived(session.timezone);
	const callerStaffId = $derived(session.staffId);
	const isPracticeOwnerOrAdmin = $derived(isOwnerOrAdmin(session));

	// Nothing is chosen when the form opens (#1916, ADR-0055): which Doula
	// cannot be reached is a fact about someone else, and every Owner and
	// Admin is told of the gap, so a report sent without reading the
	// picker would name the wrong Doula to the whole Practice.
	let gapStaffId = $state('');
	// Each question's id, keyed by the GapRequest field the BFF names in a
	// refusal's `details`, in the order the questions are on the page, so
	// the error summary lists the page's own check and the BFF's in field
	// order (GOV.UK's error summary) -- Go writes a map's keys sorted.
	const gapFieldIds = {
		staffId: 'coverage-gap-staff',
		startsAt: 'coverage-gap-starts',
		endsAt: 'coverage-gap-ends',
		coveringStaffId: 'coverage-gap-cover',
		reason: 'coverage-gap-reason'
	};
	const gapFieldOrder: string[] = Object.values(gapFieldIds);
	// Every refusal of the gap form, from the page's own check or the BFF:
	// the summary lists it, and each question reads its own entry from it.
	const gapSubmission = new FormSubmission();
	let gapStartsAt = $state('');
	let gapEndsAt = $state('');
	let gapReason = $state('');
	let gapCoveringStaffId = $state('');
	let gapError = $state('');
	// #2042: the section's facts are rows, and a change opens only when
	// asked -- one Doula's days under her row, or the gap form under the
	// list. One of them at a time, so the section never holds more than
	// the one primary its open form submits with (#2019).
	type OnCallChange = 'gap' | { staffId: string };
	let openOnCallChange = $state<OnCallChange | undefined>();
	let onCallDaysError = $state('');
	// What the last change did; it takes focus, because the control she
	// pressed went with the form it was in.
	let onCallSavedMessage = $state('');

	function isDaysChangeOpen(staffId: string): boolean {
		return typeof openOnCallChange === 'object' && openOnCallChange.staffId === staffId;
	}

	// #2103: Cancel on the gap form hands focus back to its opener, drawn
	// again once the form has gone. Only Cancel sets it: a recorded gap's
	// status takes focus instead.
	let isGapOpenerRefocused = $state(false);
	let refocusedGapId = $state<string | undefined>();
	let refocusedDaysId = $state<string | undefined>();
	let refocusedClearId = $state<string | undefined>();
	let confirmingClearId = $state<string | undefined>();
	let clearError = $state('');
	let gapBeingChangedId = $state<string | undefined>();

	function openOnCall(change?: OnCallChange) {
		const doulas = onCall?.doulas ?? [];
		for (const doula of doulas) {
			narrowFrom[doula.staffId] = doula.from ?? '';
			narrowTo[doula.staffId] = doula.to ?? '';
		}
		openOnCallChange = change;
		isGapOpenerRefocused = false;
		refocusedGapId = undefined;
		refocusedDaysId = undefined;
		refocusedClearId = undefined;
		confirmingClearId = undefined;
		clearError = '';
		if (change !== 'gap') clearGapFields();
		onCallDaysError = '';
		onCallSavedMessage = '';
		gapError = '';
	}

	function toggleDaysChange(staffId: string) {
		if (isDaysChangeOpen(staffId)) openOnCall();
		else openOnCall({ staffId });
	}

	function clearGapFields() {
		gapBeingChangedId = undefined;
		gapStaffId = '';
		gapStartsAt = '';
		gapEndsAt = '';
		gapReason = '';
		gapCoveringStaffId = '';
		gapSubmission.errors = [];
	}

	function changeGap(gap: CoverageGap) {
		openOnCall('gap');
		gapBeingChangedId = gap.id;
		gapStaffId = gap.staffId;
		gapStartsAt = toDatetimeLocalValue(gap.startsAt, timeZone);
		gapEndsAt = toDatetimeLocalValue(gap.endsAt, timeZone);
		gapReason = gap.reason ?? '';
		gapCoveringStaffId = gap.coveringStaffId ?? '';
	}

	type OnCallDoulaRow = SummaryListRow & { staffId: string; from?: string; to?: string };
	type GapRow = SummaryListRow & { gap: CoverageGap };

	/* An instant the BFF takes, from what `<input type="datetime-local">`
	   holds -- which is a wall-clock time with no zone on it, so it is read
	   in the Practice's zone rather than the reader's or UTC. An empty
	   control (or a half-typed one, which reports '') is `undefined`, never
	   `new Date('')`, whose `toISOString()` throws "Invalid time value"
	   (#1969). */
	function toInstant(local: string): Date | undefined {
		const instant = instantFromWall(local, timeZone);
		return local === '' || Number.isNaN(instant.getTime()) ? undefined : instant;
	}

	/* The page's own check, in the BFF's words (`oncall.MsgStaffIDNeeded`,
	   `MsgStartsAtRequired`, `MsgEndsAtRequired`, `MsgEndsBeforeStarts`),
	   in field order. */
	function coverageGapErrors(startsAt: Date | undefined, endsAt: Date | undefined): FormError[] {
		const errors: FormError[] = [];
		if (gapStaffId === '') {
			errors.push({ message: 'Select the Doula who cannot be reached', targetId: gapFieldIds.staffId });
		}
		if (!startsAt) errors.push({ message: 'Enter the From day and time', targetId: gapFieldIds.startsAt });
		if (!endsAt) errors.push({ message: 'Enter the Until day and time', targetId: gapFieldIds.endsAt });
		if (startsAt && endsAt && endsAt <= startsAt) {
			errors.push({ message: 'The Until time must be after the From time', targetId: gapFieldIds.endsAt });
		}
		return errors;
	}

	/* A refusal in the order the questions are on the page; one that names
	   no field has no target and goes first, as it is about the whole gap. */
	function inFieldOrder(errors: FormError[]): FormError[] {
		const place = (entry: FormError) => (entry.targetId ? gapFieldOrder.indexOf(entry.targetId) : -1);
		return errors.toSorted((a, b) => place(a) - place(b));
	}

	async function submitCoverageGap(event: SubmitEvent) {
		event.preventDefault();
		await gapSubmission.run(
			async () => {
				const startsAt = toInstant(gapStartsAt);
				const endsAt = toInstant(gapEndsAt);
				const errors = coverageGapErrors(startsAt, endsAt);
				if (!startsAt || !endsAt || errors.length > 0) return errors;

				await saveGap(
					apiFetchWithSession,
					reference.practiceId,
					reference.engagementId,
					{
						staffId: gapStaffId,
						startsAt: startsAt.toISOString(),
						endsAt: endsAt.toISOString(),
						reason: gapReason === '' ? undefined : gapReason,
						coveringStaffId:
							gapCoveringStaffId === '' || gapCoveringStaffId === gapStaffId ? undefined : gapCoveringStaffId
					},
					gapBeingChangedId
				);
				const name = onCall?.doulas.find((doula) => doula.staffId === gapStaffId)?.name ?? 'the Doula';
				const verb = gapBeingChangedId ? 'changed' : 'recorded';
				closeGapForm();
				void loadActivity();
				await loadOnCall();
				onCallSavedMessage = `The time ${name} cannot be reached is ${verb}.`;
			},
			async (refusal) => inFieldOrder(await orThrownErrors(gapFieldIds)(refusal))
		);
	}

	/* Closes the gap form blank, so it opens with nobody chosen next time
	   (#1916), and drops whatever it last refused. */
	function closeGapForm() {
		openOnCall();
	}

	function cancelGapForm() {
		const changedGapId = gapBeingChangedId;
		closeGapForm();
		if (changedGapId) refocusedGapId = changedGapId;
		else isGapOpenerRefocused = true;
	}

	function askToClearGap(gap: CoverageGap) {
		openOnCall();
		confirmingClearId = gap.id;
	}

	function cancelClearGap(gap: CoverageGap) {
		openOnCall();
		refocusedClearId = gap.id;
	}

	async function clearCoverageGap(gap: CoverageGap) {
		clearError = '';
		try {
			await clearGap(apiFetchWithSession, reference.practiceId, reference.engagementId, gap.id);
			openOnCall();
			void loadActivity();
			await loadOnCall();
			onCallSavedMessage = `${gap.staffName} can be reached again.`;
		} catch (error) {
			clearError = error instanceof Error ? error.message : 'We could not clear this time.';
		}
	}

	function cancelDaysChange(staffId: string) {
		openOnCall();
		refocusedDaysId = staffId;
	}

	function closeOnEscape(event: KeyboardEvent, close: () => void) {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		event.preventDefault();
		close();
	}

	async function saveOnCallDays(event: SubmitEvent, doula: { staffId: string; name: string }) {
		event.preventDefault();
		onCallDaysError = '';
		try {
			await saveNarrowing(apiFetchWithSession, reference.practiceId, reference.engagementId, doula.staffId, {
				from: narrowFrom[doula.staffId] === '' ? undefined : narrowFrom[doula.staffId],
				to: narrowTo[doula.staffId] === '' ? undefined : narrowTo[doula.staffId]
			});
			openOnCall();
			void loadActivity();
			await loadOnCall();
			onCallSavedMessage = `The on-call days for ${doula.name} are saved.`;
		} catch (error) {
			onCallDaysError = error instanceof Error ? error.message : 'We could not save the on-call days.';
		}
	}

	/* One row per Doula on the birth. A row carries `changes` -- and so a
	   Change -- only for an Owner or an Admin, and only while there is a
	   window to narrow; the endpoint refuses anyone else whatever is drawn.
	   With no window at all -- after a loss, say (#2220) -- the row names no
	   window that never was. */
	const sayDay = (day: string) => formatCalendarWeekdayDay(day, timeZone, now);

	const onCallDoulaRows = $derived(
		(onCall?.doulas ?? []).map(
			(doula): OnCallDoulaRow => ({
				staffId: doula.staffId,
				label: doula.name,
				from: doula.onCallFrom,
				to: doula.onCallTo,
				value:
					doula.onCallFrom && doula.onCallTo
						? `On call ${sayDay(doula.onCallFrom)} to ${sayDay(doula.onCallTo)}`
						: (onCall?.window
							? 'Not on call for any of this window'
							: 'Not on call'),
				...(isPracticeOwnerOrAdmin &&
					onCall?.window && {
						changes: `on-call days for ${doula.name}`,
						isDetailShown: isDaysChangeOpen(doula.staffId)
					})
			})
		)
	);

	/* The BFF's own rule (`mayWriteFor`): an Owner or an Admin writes any
	   gap, a Doula only the one that is about her. */
	function canWriteGap(gap: CoverageGap): boolean {
		return isPracticeOwnerOrAdmin || gap.staffId === callerStaffId;
	}

	function clockOrDay(instant: string): string {
		const { day, clock } = scheduledVisitParts(instant, timeZone, now);
		return dayIn(new Date(instant), timeZone) === todayInZone ? clock : `${day} ${clock}`;
	}

	// The gaps with nobody covering them that are in force for the rest of today.
	const tonightOutGaps = $derived(
		(onCall?.gaps ?? []).filter(
			(gap) =>
				!gap.coveringStaffName &&
				now < new Date(gap.endsAt) &&
				dayIn(new Date(gap.startsAt), timeZone) <= todayInZone
		)
	);

	// The gap behind "nobody tonight" the reader may name cover for, and the
	// Doulas who could take it: not its own Doula, nor one who is out herself.
	const coverGap = $derived(
		!isOnCallEnded && onCall?.tonight?.isNobody ? tonightOutGaps.find((gap) => canWriteGap(gap)) : undefined
	);
	const coverDoulas = $derived.by(() => {
		if (!coverGap) return [];
		const outIds = new Set(tonightOutGaps.map((gap) => gap.staffId));
		return (onCall?.doulas ?? []).filter((doula) => !outIds.has(doula.staffId));
	});
	const coverWhen = $derived(
		coverGap && nobodyWhen([coverGap], now) === 'now' ? `until ${clockOrDay(coverGap.endsAt)}` : 'tonight'
	);
	const primaryCoverId = $derived((coverDoulas.find((doula) => doula.otherBirthsTonight === 0) ?? coverDoulas[0])?.staffId);
	const isToldLineShown = $derived(!isPracticeOwnerOrAdmin && !isOnCallEnded && !!onCall?.tonight?.isNobody && tonightOutGaps.length > 0);
	let coveringId = $state<string | undefined>();
	let coverError = $state('');

	function otherBirthsWords(count: number): string {
		if (count === 0) return 'On call for no other birth today';
		return `On call for ${count} other ${count === 1 ? 'birth' : 'births'} today`;
	}

	async function coverTonight(gap: CoverageGap, doula: EngagementDoula) {
		if (coveringId) return;
		openOnCall();
		coveringId = doula.staffId;
		coverError = '';
		try {
			await saveGap(
				apiFetchWithSession,
				reference.practiceId,
				reference.engagementId,
				{
					staffId: gap.staffId,
					startsAt: gap.startsAt,
					endsAt: gap.endsAt,
					reason: gap.reason,
					coveringStaffId: doula.staffId
				},
				gap.id
			);
			void loadActivity();
			await loadOnCall();
			onCallSavedMessage = `${doula.name} covers for ${gap.staffName} until ${formatScheduledVisit(gap.endsAt, timeZone)}.`;
		} catch (error) {
			coverError = error instanceof Error ? error.message : 'We could not name the cover.';
		} finally {
			coveringId = undefined;
		}
	}

	function openNewGap() {
		openOnCall('gap');
		clearGapFields();
		coverError = '';
		if (!isPracticeOwnerOrAdmin) gapStaffId = callerStaffId;
		else if (gapStaffOptions.length === 1) gapStaffId = gapStaffOptions[0]!.value;
	}

	const coverHint = $derived(
		`Leave this unanswered where nobody is covering yet. ${hasOtherOwnerOrAdmin(session) ? 'Every Owner and Admin is told, to arrange cover. ' : ''}Only a Doula on this birth can cover.`
	);

	const gapRows = $derived(
		(onCall?.gaps ?? []).map(
			(gap): GapRow => ({
				gap,
				label: gap.staffName,
				value: formatGapTimes(gap.startsAt, gap.endsAt, timeZone, now),
				...(canWriteGap(gap) && {
					changes: `when ${gap.staffName} cannot be reached`,
					isDetailShown: (openOnCallChange === 'gap' && gapBeingChangedId === gap.id) || confirmingClearId === gap.id
				})
			})
		)
	);

	const gapStaffOptions = $derived(
		(onCall?.doulas ?? [])
			.filter((doula) => isPracticeOwnerOrAdmin || doula.staffId === callerStaffId)
			.map((doula) => ({ value: doula.staffId, label: doula.name }))
	);
	const gapCoveringOptions = $derived(
		(onCall?.doulas ?? [])
			.filter((doula) => doula.staffId !== gapStaffId)
			.map((doula) => ({ value: doula.staffId, label: doula.name }))
	);

	const isBeforeDays = $derived(
		!!onCall?.window && !onCall.tonight && !isOnCallEnded && todayInZone < onCall.window.start
	);
	const beforeDaysLine = $derived.by(() => {
		if (!isBeforeDays || !onCall?.window) return;
		const day = formatCalendarWeekdayDay(onCall.window.start, timeZone, now);
		return onCall.rule.startRule === 'gestational_week'
			? `On call starts ${day}, at ${onCall.rule.startWeek} weeks.`
			: `On call starts ${day}.`;
	});
	let isDaysListOpen = $state(false);
	let isDaysOpenerRefocused = $state(false);

	function closeDaysList() {
		openOnCall();
		isDaysListOpen = false;
		isDaysOpenerRefocused = true;
	}

	const isNoDoulaYet = $derived(isDoulaWanted && !!onCall && onCall.doulas.length === 0);
	const noWindowWords = $derived(
		describeNoWindow(isNoDoulaYet && onCall?.noWindowReason === 'no_due_date_no_doula' ? 'no_due_date' : (onCall?.noWindowReason ?? ''))
	);

	const isDueDateMissing = $derived(
		!onCall?.window && (onCall?.noWindowReason === 'no_due_date' || onCall?.noWindowReason === 'no_due_date_no_doula')
	);

	// The On call section's first line (#2755): who is on call tonight, from
	// the on-call read; nothing before the window or after an outcome.
	const tonightLine = $derived.by((): { text: string; isNobody: boolean } | undefined => {
		if (isOnCallEnded || !onCall?.tonight) return undefined;
		if (onCall.tonight.isNobody) {
			// Whose time a Doula cannot be reached it is, and until when, so the line answers "why" too.
			const out = tonightOutGaps;
			if (out.length === 0) return { text: 'Nobody on call tonight.', isNobody: true };
			const inForce = out.filter((gap) => new Date(gap.startsAt) <= now);
			const shown = inForce.length > 0 ? inForce : out;
			const outIds = [...new Set(shown.map((gap) => gap.staffId))];
			const names = outIds
				.map((staffId) => (staffId === callerStaffId ? 'you' : shown.find((gap) => gap.staffId === staffId)!.staffName))
				.toSorted((a, b) => Number(b === 'you') - Number(a === 'you'));
			const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
			const until = names.length === 1 && shown.length === 1 ? ` until ${clockOrDay(shown[0]!.endsAt)}` : '';
			const lead =
				inForce.length > 0
					? 'Nobody on call now'
					: `Nobody on call from ${clockOrDay(shown.map((gap) => gap.startsAt).toSorted((a, b) => a.localeCompare(b))[0]!)}`;
			return { text: `${lead}: ${who} cannot be reached${until}.`, isNobody: true };
		}
		const holders = onCall.tonight.holders;
		const names = holders.map((holder) => holder.name);
		const covers = holders
			.filter((holder) => holder.coveringFor)
			.map((holder) => (holders.length === 1 ? `covering for ${holder.coveringFor}` : `${holder.name} covering for ${holder.coveringFor}`));
		const cover = covers.length > 0 ? `, ${covers.join(' and ')}` : '';
		return { text: `${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} on call tonight${cover}.`, isNobody: false };
	});
</script>

<!--
	#2042: GOV.UK's Summary list with row actions, the record-page
	pattern (govuk-alignment.md, "Sections of a record page"). Each
	Doula's days are a row; an Owner's or an Admin's Change opens the
	two dates in place under it, because the first and the last day
	belong together on one form.
-->
{#snippet onCallDays()}
	{#if onCallDoulaRows.length > 0}
		<stack-l space="var(--space-2)">
		<Heading level={3} text="Doulas on this birth" focusOnAppearing={isBeforeDays} />
		<SummaryList rows={onCallDoulaRows} isStacked>
			{#snippet value(row)}
				{#if row.from && row.to}
					On call <time datetime={row.from}>{sayDay(row.from)}</time> to <time datetime={row.to}>{sayDay(row.to)}</time>
				{:else}
					{row.value}
				{/if}
			{/snippet}
			{#snippet action(row, describedBy)}
				<Button
					label="Change days"
					ariaLabel="Change days for {row.label}"
					variant="secondary"
					size="sm"
					expanded={isDaysChangeOpen(row.staffId)}
					focusOnAppearing={refocusedDaysId === row.staffId}
					{describedBy}
					onClick={() => toggleDaysChange(row.staffId)}
				/>
			{/snippet}
			{#snippet detail(row)}
				<div role="presentation" onkeydown={(event) => closeOnEscape(event, () => cancelDaysChange(row.staffId))}>
					<Heading level={3} text="Change {row.label}'s on-call days" focusOnAppearing />
					<StackedForm onSubmit={(event) => saveOnCallDays(event, { staffId: row.staffId, name: row.label })}>
						{#if onCallDaysError}
							<Notice variant="error" message={onCallDaysError} />
						{/if}
						<!-- An empty date is the window's own (`saveNarrowing`), so the
						     form says so rather than leaving a blank to guess at. -->
						<LabeledField label="First day on call" hint="Leave it empty to start when the window does.">

							{#snippet children({ id, describedBy, invalid })}
								<TextInput
									{id}
									{describedBy}
									{invalid}
									type="date"
									value={narrowFrom[row.staffId] ?? ''}
									onInput={(value) => (narrowFrom[row.staffId] = value)}
								/>
							{/snippet}
						</LabeledField>
						<LabeledField label="Last day on call" hint="Leave it empty to end when the window does.">
							{#snippet children({ id, describedBy, invalid })}
								<TextInput
									{id}
									{describedBy}
									{invalid}
									type="date"
									value={narrowTo[row.staffId] ?? ''}
									onInput={(value) => (narrowTo[row.staffId] = value)}
								/>
							{/snippet}
						</LabeledField>
						<cluster-l space="var(--space-3)">
							<Button type="submit" label="Save on-call days" />
							<Button label="Cancel" variant="secondary" size="sm" onClick={() => cancelDaysChange(row.staffId)} />
						</cluster-l>
					</StackedForm>
				</div>
			{/snippet}
		</SummaryList>
		</stack-l>
		{#if isBeforeDays}
			<div>
				<Button label="Cancel" variant="secondary" size="sm" onClick={closeDaysList} />
			</div>
		{/if}
	{/if}

{/snippet}

{#snippet daysAndRule(panel: EngagementOnCall)}
	{@render onCallDays()}
	{#if panel.window && panel.rule.startRule === 'gestational_week'}
		<Text text="On call from {panel.rule.startWeek} weeks." tone="variant" />
	{/if}
{/snippet}

{#snippet putAnotherDoulaOn()}
	{#if isAttachQuestion}
		<div>
			<Link href="#details" label="Put another Doula on this birth" onClick={onPutDoulaOn} />
		</div>
	{:else if !isPracticeOwnerOrAdmin}
		<Text text="Only an Owner or Admin can put another Doula on this birth." tone="variant" />
	{/if}
{/snippet}

{#snippet onCallGaps(panel: EngagementOnCall)}
	<stack-l space="var(--space-2)">
	<Heading level={3} text="When a Doula cannot be reached" />
	{#if gapError}
		<Notice variant="error" message={gapError} />
	{/if}
	{#if panel.gaps.length === 0}
		<EmptyState message="No times recorded yet." />
	{:else}
		<SummaryList rows={gapRows}>
			{#snippet value(row)}
				<stack-l space="var(--space-1)">
					<cluster-l space="var(--space-3)" align="baseline">
						<span>
							<CoverageGapWhen startsAt={row.gap.startsAt} endsAt={row.gap.endsAt} {timeZone} now={now} />
						</span>
						<Badge
							label={row.gap.coveringStaffName ? `${row.gap.coveringStaffName} covering` : 'Nobody covering'}
							variant={row.gap.coveringStaffName ? 'success' : 'warning'}
						/>
					</cluster-l>
					{#if row.gap.reason}
						<Text text={row.gap.reason} step="body-sm" tone="variant" />
					{/if}
				</stack-l>
			{/snippet}
			{#snippet action(row, describedBy)}
				<cluster-l space="var(--space-3)">
					<Button
						label="Change"
						ariaLabel="Change when {row.gap.staffName} cannot be reached, from {formatScheduledVisit(row.gap.startsAt, timeZone, now)}"
						variant="secondary"
						size="sm"
						expanded={row.isDetailShown}
						focusOnAppearing={refocusedGapId === row.gap.id}
						{describedBy}
						onClick={() => changeGap(row.gap)}
					/>
					<Button
						label="Clear"
						ariaLabel="Clear when {row.gap.staffName} cannot be reached, from {formatScheduledVisit(row.gap.startsAt, timeZone, now)}"
						variant="secondary"
						size="sm"
						expanded={confirmingClearId === row.gap.id}
						focusOnAppearing={refocusedClearId === row.gap.id}
						{describedBy}
						onClick={() => askToClearGap(row.gap)}
					/>
				</cluster-l>
			{/snippet}
			{#snippet detail(row)}
				{#if confirmingClearId === row.gap.id}
					<InPlaceConfirm
						heading="Clear this time a Doula cannot be reached?"
						consequence="{row.gap.staffName} is counted as reachable again for these hours. Any cover named for these hours comes off."
						confirmLabel="Clear it"
						error={clearError}
						onConfirm={() => clearCoverageGap(row.gap)}
						onCancel={() => cancelClearGap(row.gap)}
					/>
				{:else}
					{@render gapForm()}
				{/if}
			{/snippet}
		</SummaryList>
	{/if}
	</stack-l>
{/snippet}

{#snippet gapForm()}
	<div role="presentation" onkeydown={(event) => closeOnEscape(event, cancelGapForm)}>
		<Heading
			level={3}
			text={gapBeingChangedId ? 'Change when a Doula cannot be reached' : 'Add a time a Doula cannot be reached'}
			focusOnAppearing
		/>
		<StackedForm onSubmit={submitCoverageGap}>
			{#if gapSubmission.errors.length > 0}
				<ErrorSummary errors={gapSubmission.errors} />
			{/if}
			{#if isPracticeOwnerOrAdmin && gapStaffOptions.length !== 1}
				<LabeledField
					id={gapFieldIds.staffId}
					label="Doula who cannot be reached"
					error={gapSubmission.errorFor(gapFieldIds.staffId)}
				>
					{#snippet children({ id, describedBy, invalid })}
						<Select
							{id}
							{describedBy}
							{invalid}
							options={gapStaffOptions}
							placeholder="Choose a Doula"
							bind:value={gapStaffId}
							required
						/>
					{/snippet}
				</LabeledField>
			{/if}
			<LabeledField
				id={gapFieldIds.startsAt}
				label="From"
				error={gapSubmission.errorFor(gapFieldIds.startsAt)}
			>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="datetime-local"
						value={gapStartsAt}
						onInput={(value) => (gapStartsAt = value)}
					/>
				{/snippet}
			</LabeledField>
			<LabeledField
				id={gapFieldIds.endsAt}
				label="Until"
				error={gapSubmission.errorFor(gapFieldIds.endsAt)}
			>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="datetime-local"
						value={gapEndsAt}
						onInput={(value) => (gapEndsAt = value)}
					/>
				{/snippet}
			</LabeledField>
			{#if gapStaffId === ''}
				<LabeledField
					id={gapFieldIds.coveringStaffId}
					label="Who is covering"
					hint={coverHint}
				>
					{#snippet children({ id, describedBy, invalid })}
						<Select {id} {describedBy} {invalid} options={[]} placeholder="Choose the Doula first" disabled />
					{/snippet}
				</LabeledField>
			{:else if gapCoveringOptions.length === 0}
				<stack-l space="var(--space-label)">
					<Text text="Who is covering" step="label" />
					<Text text="Nobody else is on this birth yet, so nobody can cover." tone="variant" />
					{@render putAnotherDoulaOn()}
				</stack-l>
			{:else}
				<LabeledField
					id={gapFieldIds.coveringStaffId}
					label="Who is covering"
					hint={coverHint}
					error={gapSubmission.errorFor(gapFieldIds.coveringStaffId)}
				>
					{#snippet children({ id, describedBy, invalid })}
						<Select
							{id}
							{describedBy}
							{invalid}
							options={[{ value: '', label: 'Nobody yet' }, ...gapCoveringOptions]}
							bind:value={gapCoveringStaffId}
						/>
					{/snippet}
				</LabeledField>
			{/if}
			<LabeledField
				id={gapFieldIds.reason}
				label="Reason"
				hint={reasonHint('this birth', hasOtherStaff(session))}
				error={gapSubmission.errorFor(gapFieldIds.reason)}
			>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						value={gapReason}
						onInput={(value) => (gapReason = value)}
					/>
				{/snippet}
			</LabeledField>
			<cluster-l space="var(--space-3)">
				<Button type="submit" label={gapBeingChangedId ? 'Save this time' : 'Record this time'} loading={gapSubmission.isSubmitting} />
				<Button label="Cancel" variant="secondary" onClick={cancelGapForm} />
			</cluster-l>
		</StackedForm>
	</div>
{/snippet}

{#snippet tonightBlock(panel: EngagementOnCall)}
	{@const canRecordGap = !!panel.window && gapStaffOptions.length > 0}
	{@const isNewGapOpen = openOnCallChange === 'gap' && !gapBeingChangedId}
	{@const canPutOn = !!tonightLine?.isNobody && isAttachQuestion}
	{@const canChangeDays = !!beforeDaysLine && isPracticeOwnerOrAdmin && panel.doulas.length > 0 && !isDaysListOpen}
	{#if tonightLine || beforeDaysLine || canRecordGap || isNoDoulaYet}
		<stack-l class="tonight" class:ruled={!!tonightLine || !!beforeDaysLine || isNoDoulaYet} space="var(--space-4)">
			{#if tonightLine}
				<p class="answer">
					{#if tonightLine.isNobody}<span class="mark"><Icon name="warning" size={24} /></span>{/if}
					<span>{tonightLine.text}</span>
				</p>
			{:else if isNoDoulaYet}
				<p class="answer">
					<span class="mark"><Icon name="warning" size={24} /></span>
					<span>No Doula on this work yet.</span>
				</p>
				{#if putDoulaOnWords}
					<div>
						<Link href="#details" label={putDoulaOnWords} onClick={onPutDoulaOn} />
					</div>
				{/if}
				{#if beforeDaysLine}
					<Text text={beforeDaysLine} />
				{/if}
			{:else if beforeDaysLine}
				<p class="answer">{beforeDaysLine}</p>
			{/if}
			{#if coverGap && coverDoulas.length > 0}
				<ul class="cover">
					{#each coverDoulas as doula (doula.staffId)}
						<li>
							<span class="who">
								<span class="name">{doula.name}</span>
								<span class="quiet">{otherBirthsWords(doula.otherBirthsTonight)}</span>
							</span>
							<Button
								label="Put {doula.name.split(' ', 1)[0]} on call {coverWhen}"
								variant={openOnCallChange === undefined && doula.staffId === primaryCoverId ? 'primary' : 'secondary'}
								loading={coveringId === doula.staffId}
								onClick={() => coverTonight(coverGap, doula)}
							/>
						</li>
					{/each}
				</ul>
			{/if}
			{#if coverError}
				<Notice variant="error" message={coverError} />
			{/if}
			{#if isToldLineShown}
				<Text text="Every Owner and Admin has been told." tone="variant" />
			{/if}
			{#if canPutOn || canChangeDays || (canRecordGap && !isNewGapOpen)}
				<cluster-l space="var(--space-3)">
					{#if canPutOn}
						<Button label="Put another Doula on this birth" variant="secondary" onClick={onPutDoulaOn} />
					{/if}
					{#if canRecordGap && !isNewGapOpen}
						<Button
							label="Add a time a Doula cannot be reached"
							variant="secondary"
							onClick={openNewGap}
							focusOnAppearing={isGapOpenerRefocused}
						/>
					{/if}
					{#if canChangeDays}
						<Button
							label="Change days"
							variant="secondary"
							focusOnAppearing={isDaysOpenerRefocused}
							onClick={() => {
								openOnCall();
								isDaysOpenerRefocused = false;
								isDaysListOpen = true;
							}}
						/>
					{/if}
				</cluster-l>
			{/if}
			{#if canRecordGap && isNewGapOpen}
				{@render gapForm()}
			{/if}
		</stack-l>
	{/if}
{/snippet}

{#if onCallError}
	{@render loadFailure('who is on call', loadOnCall)}
{:else if onCall}
	{@render tonightBlock(onCall)}
	{#if !onCall.window}
		{#if !(isNoDoulaYet && onCall.noWindowReason === 'nobody_attached')}
			<Text text={noWindowWords} tone="muted" />
		{/if}
		{#if isDueDateMissing && canGiveDueDate && onGiveDueDate}
			<div>
				<Button label="Give the due date" variant="secondary" onClick={onGiveDueDate} />
			</div>
		{/if}
		{#if putDoulaOnWords && !isNoDoulaYet}
			<div>
				<Link href="#details" label={putDoulaOnWords} onClick={onPutDoulaOn} />
			</div>
		{/if}
	{/if}

	{#if onCallSavedMessage}
		<Notice variant="status" message={onCallSavedMessage} isFocusedOnAppear />
	{/if}

	{#if !isBeforeDays}
		{@render daysAndRule(onCall)}
	{:else if isDaysListOpen}
		<stack-l space="var(--space-4)" role="presentation" onkeydown={(event: KeyboardEvent) => closeOnEscape(event, closeDaysList)}>
			{@render daysAndRule(onCall)}
		</stack-l>
	{/if}
	{#if onCall.gaps.length > 0 || (onCall.window && !isBeforeDays)}
		{@render onCallGaps(onCall)}
	{/if}
{:else}
	<Skeleton label="Loading who is on call" />
{/if}

<style>
	/* Tonight's answer (#3028): ruled above and below, and the acts that fix it under it. */
	.tonight.ruled {
		padding-block: var(--space-4);
		border-block: var(--border-thin) solid var(--color-outline-variant);
	}

	.answer {
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		margin: 0;
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		letter-spacing: var(--text-subheading-tracking);
	}

	.answer .mark {
		flex: none;
		color: var(--color-warning);
	}

	.cover {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.cover li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		align-items: center;
		justify-content: space-between;
	}

	.who {
		display: grid;
		flex: 1 1 calc(20 * var(--digit-width));
	}

	.who .name {
		font-weight: var(--font-weight-medium);
	}

	.who .quiet {
		color: var(--color-on-surface-variant);
	}
</style>
