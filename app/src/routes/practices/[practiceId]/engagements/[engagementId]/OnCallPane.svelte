<script lang="ts">
	import type { Snippet } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { addDays } from '#lib/dayRange.js';
	import { formatCalendarWeekdayDay, formatScheduledVisit, toDatetimeLocalValue } from '#lib/dates.js';
	import { instantFromWall } from '#lib/zonedTime.js';
	import { reasonHint } from '#lib/cannotBeReached.js';
	import { hasOtherOwnerOrAdmin, hasOtherStaff, isOwnerOrAdmin } from '#lib/roles.js';
	import { clearGap, describeNoWindow, saveGap, saveNarrowing, type CoverageGap, type EngagementOnCall } from '#lib/onCall.js';
	import { holeTarget, type HoleTarget } from '#lib/availableDoulas.js';
	import { shortDay, type BarSegment } from '#lib/onCallBar.js';
	import type { FormError } from '#lib/formErrors.js';
	import CoverageGapWhen from '#lib/components/molecules/CoverageGapWhen.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import OnCallBar from '#lib/components/organisms/OnCallBar.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import AvailableDoulasDrawer from '#lib/components/organisms/AvailableDoulasDrawer.svelte';
	import { BAR_DAYS, barSegmentsOf } from './onCallGap.js';
	import type { PageData } from './$types';

	interface Properties {
		session: PageData['session'];
		reference: { practiceId: string; engagementId: string };
		clientName: string;
		clientId: string;
		dueDate?: string;
		/**
		The one line under the Client's name a drawer opened from here repeats.
		*/
		description: string;
		isSolo: boolean;
		onCall: EngagementOnCall | undefined;
		onCallError: string;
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
		onFilled: (message: string) => void | Promise<void>;
		onGiveDueDate?: () => void;
		canGiveDueDate?: boolean;
		isDoulaWanted?: boolean;
	}

	let {
		session,
		reference,
		clientName,
		clientId,
		dueDate,
		description,
		isSolo,
		onCall,
		onCallError,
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
		onFilled,
		onGiveDueDate,
		canGiveDueDate = false,
		isDoulaWanted = false
	}: Properties = $props();

	const timeZone = $derived(session.timezone);
	const callerStaffId = $derived(session.staffId);
	const isPracticeOwnerOrAdmin = $derived(isOwnerOrAdmin(session));
	const sayDay = (day: string) => formatCalendarWeekdayDay(day, timeZone, now);

	const segments = $derived(onCall ? barSegmentsOf(onCall, timeZone, todayInZone, isSolo ? clientId : undefined) : []);
	const due = $derived(dueDate ? { day: dueDate, label: `Due ${shortDay(dueDate)}` } : undefined);

	// Nothing is chosen when the form opens (#1916, ADR-0055): which Doula
	// cannot be reached is a fact about someone else, and every Owner and
	// Admin is told of the gap, so a report sent without reading the
	// picker would name the wrong Doula to the whole Practice.
	let gapStaffId = $state('');
	const gapFieldIds = {
		staffId: 'coverage-gap-staff',
		startsAt: 'coverage-gap-starts',
		endsAt: 'coverage-gap-ends',
		coveringStaffId: 'coverage-gap-cover',
		reason: 'coverage-gap-reason'
	};
	const gapFieldOrder: string[] = Object.values(gapFieldIds);
	const gapSubmission = new FormSubmission();
	let gapStartsAt = $state('');
	let gapEndsAt = $state('');
	let gapReason = $state('');
	let gapCoveringStaffId = $state('');
	let gapBeingChangedId = $state<string | undefined>();
	let confirmingClearId = $state<string | undefined>();
	let clearError = $state('');
	let onCallDaysError = $state('');
	let onCallSavedMessage = $state('');

	let isDaysOpen = $state(false);
	let daysFor = $state<string | undefined>();
	let isAwayOpen = $state(false);
	let isGapFormOpen = $state(false);
	let refocusedGapId = $state<string | undefined>();
	let refocusedClearId = $state<string | undefined>();
	let refocusedDaysId = $state<string | undefined>();

	function resetNarrowing() {
		const doulas = onCall?.doulas ?? [];
		for (const doula of doulas) {
			narrowFrom[doula.staffId] = doula.from ?? '';
			narrowTo[doula.staffId] = doula.to ?? '';
		}
	}

	function openDays() {
		refocusedDaysId = undefined;
		resetNarrowing();
		onCallSavedMessage = '';
		onCallDaysError = '';
		daysFor = onCall?.doulas.length === 1 ? onCall.doulas[0]!.staffId : undefined;
		isDaysOpen = true;
	}

	function closeDays() {
		isDaysOpen = false;
		daysFor = undefined;
		onCallDaysError = '';
	}

	function cancelDaysChange() {
		refocusedDaysId = daysFor;
		resetNarrowing();
		if ((onCall?.doulas.length ?? 0) <= 1) closeDays();
		else daysFor = undefined;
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

	function openAway() {
		refocusedGapId = undefined;
		refocusedClearId = undefined;
		onCallSavedMessage = '';
		confirmingClearId = undefined;
		clearError = '';
		clearGapFields();
		isAwayOpen = true;
		if ((onCall?.gaps.length ?? 0) === 0) openNewGap();
		else isGapFormOpen = false;
	}

	function closeAway() {
		isAwayOpen = false;
		isGapFormOpen = false;
		confirmingClearId = undefined;
		clearGapFields();
	}

	function openNewGap() {
		clearGapFields();
		isGapFormOpen = true;
		if (!isPracticeOwnerOrAdmin) gapStaffId = callerStaffId;
		else if (gapStaffOptions.length === 1) gapStaffId = gapStaffOptions[0]!.value;
	}

	function changeGap(gap: CoverageGap) {
		confirmingClearId = undefined;
		clearGapFields();
		isGapFormOpen = true;
		gapBeingChangedId = gap.id;
		gapStaffId = gap.staffId;
		gapStartsAt = toDatetimeLocalValue(gap.startsAt, timeZone);
		gapEndsAt = toDatetimeLocalValue(gap.endsAt, timeZone);
		gapReason = gap.reason ?? '';
		gapCoveringStaffId = gap.coveringStaffId ?? '';
	}

	function cancelGapForm() {
		refocusedGapId = gapBeingChangedId;
		if ((onCall?.gaps.length ?? 0) === 0) {
			closeAway();
			return;
		}
		isGapFormOpen = false;
		clearGapFields();
	}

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

	/*
	 * The page's own check, in the BFF's words, in field order.
	 */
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
				closeAway();
				void loadActivity();
				await loadOnCall();
				onCallSavedMessage = `The time ${name} cannot be reached is ${verb}.`;
			},
			async (refusal) => inFieldOrder(await orThrownErrors(gapFieldIds)(refusal))
		);
	}

	async function clearCoverageGap(gap: CoverageGap) {
		clearError = '';
		try {
			await clearGap(apiFetchWithSession, reference.practiceId, reference.engagementId, gap.id);
			closeAway();
			void loadActivity();
			await loadOnCall();
			onCallSavedMessage = `${gap.staffName} can be reached again.`;
		} catch (error) {
			clearError = error instanceof Error ? error.message : 'We could not clear this time.';
		}
	}

	async function saveOnCallDays(event: SubmitEvent, doula: { staffId: string; name: string }) {
		event.preventDefault();
		onCallDaysError = '';
		try {
			await saveNarrowing(apiFetchWithSession, reference.practiceId, reference.engagementId, doula.staffId, {
				from: narrowFrom[doula.staffId] === '' ? undefined : narrowFrom[doula.staffId],
				to: narrowTo[doula.staffId] === '' ? undefined : narrowTo[doula.staffId]
			});
			closeDays();
			void loadActivity();
			await loadOnCall();
			onCallSavedMessage = `The on-call days for ${doula.name} are saved.`;
		} catch (error) {
			onCallDaysError = error instanceof Error ? error.message : 'We could not save the on-call days.';
		}
	}

	/* The BFF's own rule (`mayWriteFor`): an Owner or an Admin writes any
	   gap, a Doula only the one that is about her. */
	function canWriteGap(gap: CoverageGap): boolean {
		return isPracticeOwnerOrAdmin || gap.staffId === callerStaffId;
	}

	const coverHint = $derived(
		`Leave this unanswered where nobody is covering yet. ${hasOtherOwnerOrAdmin(session) ? 'Every Owner and Admin is told, to arrange cover. ' : ''}Only a Doula on this birth can cover.`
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

	const isNoDoulaYet = $derived(isDoulaWanted && !!onCall && onCall.doulas.length === 0);
	const noWindowWords = $derived(
		describeNoWindow(isNoDoulaYet && onCall?.noWindowReason === 'no_due_date_no_doula' ? 'no_due_date' : (onCall?.noWindowReason ?? ''))
	);
	const isDueDateMissing = $derived(
		!onCall?.window && (onCall?.noWindowReason === 'no_due_date' || onCall?.noWindowReason === 'no_due_date_no_doula')
	);

	const canChangeDays = $derived(isPracticeOwnerOrAdmin && !!onCall?.window && (onCall?.doulas.length ?? 0) > 0);
	const canRecordGap = $derived(!!onCall?.window && gapStaffOptions.length > 0);
	const hasGaps = $derived((onCall?.gaps.length ?? 0) > 0);

	let fill = $state<HoleTarget>();
	let isFillOpen = $state(false);

	function fillHole(segment: BarSegment) {
		fill = holeTarget(reference.practiceId, timeZone, { engagementId: reference.engagementId, clientName, dueDate }, segment);
		isFillOpen = true;
	}

	const BAR_END = $derived(addDays(todayInZone, BAR_DAYS));
</script>

{#snippet gapForm()}
	<StackedForm onSubmit={submitCoverageGap}>
		<Heading
			level={3}
			text={gapBeingChangedId ? 'Change when a Doula cannot be reached' : 'Add a time a Doula cannot be reached'}
		/>
		{#if gapSubmission.errors.length > 0}
			<ErrorSummary errors={gapSubmission.errors} />
		{/if}
		{#if isPracticeOwnerOrAdmin && gapStaffOptions.length !== 1}
			<LabeledField id={gapFieldIds.staffId} label="Doula who cannot be reached" error={gapSubmission.errorFor(gapFieldIds.staffId)}>
				{#snippet children({ id, describedBy, invalid })}
					<Select {id} {describedBy} {invalid} options={gapStaffOptions} placeholder="Choose a Doula" bind:value={gapStaffId} required />
				{/snippet}
			</LabeledField>
		{/if}
		<LabeledField id={gapFieldIds.startsAt} label="From" error={gapSubmission.errorFor(gapFieldIds.startsAt)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="datetime-local" value={gapStartsAt} onInput={(value) => (gapStartsAt = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField id={gapFieldIds.endsAt} label="Until" error={gapSubmission.errorFor(gapFieldIds.endsAt)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="datetime-local" value={gapEndsAt} onInput={(value) => (gapEndsAt = value)} />
			{/snippet}
		</LabeledField>
		{#if gapStaffId === ''}
			<LabeledField id={gapFieldIds.coveringStaffId} label="Who is covering" hint={coverHint}>
				{#snippet children({ id, describedBy, invalid })}
					<Select {id} {describedBy} {invalid} options={[]} placeholder="Choose the Doula first" disabled />
				{/snippet}
			</LabeledField>
		{:else if gapCoveringOptions.length === 0}
			<stack-l space="var(--space-label)">
				<Text text="Who is covering" step="label" />
				<Text text="Nobody else is on this birth yet, so nobody can cover." tone="variant" />
				{#if isAttachQuestion}
					<div><Link href="#details" label="Add a Doula" onClick={onPutDoulaOn} /></div>
				{:else if !isPracticeOwnerOrAdmin}
					<Text text="Only an Owner or Admin can put another Doula on this birth." tone="variant" />
				{/if}
			</stack-l>
		{:else}
			<LabeledField
				id={gapFieldIds.coveringStaffId}
				label="Who is covering"
				hint={coverHint}
				error={gapSubmission.errorFor(gapFieldIds.coveringStaffId)}
			>
				{#snippet children({ id, describedBy, invalid })}
					<Select {id} {describedBy} {invalid} options={[{ value: '', label: 'Nobody yet' }, ...gapCoveringOptions]} bind:value={gapCoveringStaffId} />
				{/snippet}
			</LabeledField>
		{/if}
		<LabeledField id={gapFieldIds.reason} label="Reason" hint={reasonHint('this birth', hasOtherStaff(session))} error={gapSubmission.errorFor(gapFieldIds.reason)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} value={gapReason} onInput={(value) => (gapReason = value)} />
			{/snippet}
		</LabeledField>
		<cluster-l space="var(--space-3)">
			<Button type="submit" label={gapBeingChangedId ? 'Save this time' : 'Record this time'} loading={gapSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={cancelGapForm} />
		</cluster-l>
	</StackedForm>
{/snippet}

{#snippet daysForm(doula: { staffId: string; name: string })}
	<StackedForm onSubmit={(event) => saveOnCallDays(event, doula)}>
		<Heading level={3} text="Change {doula.name}'s on-call days" />
		{#if onCallDaysError}
			<Notice variant="error" message={onCallDaysError} />
		{/if}
		<LabeledField label="First day on call" hint="Leave it empty to start when the window does.">
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={narrowFrom[doula.staffId] ?? ''} onInput={(value) => (narrowFrom[doula.staffId] = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField label="Last day on call" hint="Leave it empty to end when the window does.">
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={narrowTo[doula.staffId] ?? ''} onInput={(value) => (narrowTo[doula.staffId] = value)} />
			{/snippet}
		</LabeledField>
		<cluster-l space="var(--space-3)">
			<Button type="submit" label="Save on-call days" />
			<Button label="Cancel" variant="secondary" onClick={cancelDaysChange} />
		</cluster-l>
	</StackedForm>
{/snippet}

{#if onCallError}
	{@render loadFailure('who is on call', loadOnCall)}
{:else if onCall}
	{#if onCall.window}
		<OnCallBar
			name={clientName}
			{segments}
			from={todayInZone}
			to={BAR_END}
			today={todayInZone}
			{isSolo}
			{due}
			axis
			onFill={isPracticeOwnerOrAdmin ? fillHole : undefined}
		/>
	{:else}
		<Text text={noWindowWords} tone="muted" />
		{#if isDueDateMissing && canGiveDueDate && onGiveDueDate}
			<div><Button label="Give the due date" variant="secondary" onClick={onGiveDueDate} /></div>
		{/if}
		{#if putDoulaOnWords}
			<div><Link href="#details" label={putDoulaOnWords} onClick={onPutDoulaOn} /></div>
		{/if}
	{/if}

	{#if canChangeDays || isAttachQuestion || canRecordGap || hasGaps}
		<cluster-l class="quiet" space="var(--space-2)">
			{#if canChangeDays}
				<Button label="Change days" variant="text" size="sm" onClick={openDays} />
			{/if}
			{#if isAttachQuestion && onCall.doulas.length > 0}
				<Button label="Add a Doula" variant="text" size="sm" onClick={onPutDoulaOn} />
			{/if}
			{#if canRecordGap || hasGaps}
				<Button label="Time away" variant="text" size="sm" onClick={openAway} />
			{/if}
		</cluster-l>
	{/if}

	{#if onCallSavedMessage}
		<Notice variant="status" message={onCallSavedMessage} isFocusedOnAppear />
	{/if}

	<Drawer bind:open={() => isDaysOpen, (value) => (value ? (isDaysOpen = true) : closeDays())} heading="Change days" description={clientName} initialFocus={daysFor ? 'first-field' : 'panel'}>
		{#if isDaysOpen}
			{#if daysFor}
				{@render daysForm({ staffId: daysFor, name: onCall.doulas.find((doula) => doula.staffId === daysFor)?.name ?? '' })}
			{:else}
				<ul class="rows">
					{#each onCall.doulas as doula (doula.staffId)}
						<li>
							<span class="who">
								<span class="name">{doula.name}</span>
								<span class="fact">
									{#if doula.onCallFrom && doula.onCallTo}
										On call <time datetime={doula.onCallFrom}>{sayDay(doula.onCallFrom)}</time> to <time datetime={doula.onCallTo}>{sayDay(doula.onCallTo)}</time>
									{:else}
										Not on call for any of this window
									{/if}
								</span>
							</span>
							<Button label="Change" variant="secondary" size="sm" ariaLabel="Change days for {doula.name}" focusOnAppearing={refocusedDaysId === doula.staffId} onClick={() => (daysFor = doula.staffId)} />
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</Drawer>

	<Drawer bind:open={() => isAwayOpen, (value) => (value ? (isAwayOpen = true) : closeAway())} heading="Time away" description={clientName} initialFocus={isGapFormOpen ? 'first-field' : 'panel'}>
		{#if isAwayOpen}
			{#if isGapFormOpen}
				{@render gapForm()}
			{:else}
				<stack-l space="var(--space-4)">
					{#if onCall.gaps.length === 0}
						<Text text="No times recorded yet." tone="muted" />
					{:else}
						<ul class="rows">
							{#each onCall.gaps as gap (gap.id)}
								<li class="gap">
									{#if confirmingClearId === gap.id}
										<InPlaceConfirm
											heading="Clear this time a Doula cannot be reached?"
											consequence="{gap.staffName} is counted as reachable again for these hours. Any cover named for these hours comes off."
											confirmLabel="Clear it"
											error={clearError}
											onConfirm={() => clearCoverageGap(gap)}
											onCancel={() => {
												refocusedClearId = gap.id;
												confirmingClearId = undefined;
											}}
										/>
									{:else}
										<span class="who">
											<span class="name">{gap.staffName}</span>
											<span class="fact">
												<CoverageGapWhen startsAt={gap.startsAt} endsAt={gap.endsAt} {timeZone} {now} />
											</span>
											<span class="badge">
												<Badge
													label={gap.coveringStaffName ? `${gap.coveringStaffName} covering` : 'Nobody covering'}
													variant={gap.coveringStaffName ? 'success' : 'warning'}
												/>
											</span>
											{#if gap.reason}<span class="fact">{gap.reason}</span>{/if}
										</span>
										{#if canWriteGap(gap)}
											<cluster-l space="var(--space-2)">
												<Button
													label="Change"
													ariaLabel="Change when {gap.staffName} cannot be reached, from {formatScheduledVisit(gap.startsAt, timeZone, now)}"
													variant="secondary"
													size="sm"
													focusOnAppearing={refocusedGapId === gap.id}
													onClick={() => changeGap(gap)}
												/>
												<Button
													label="Clear"
													ariaLabel="Clear when {gap.staffName} cannot be reached, from {formatScheduledVisit(gap.startsAt, timeZone, now)}"
													variant="secondary"
													size="sm"
													focusOnAppearing={refocusedClearId === gap.id}
													onClick={() => (confirmingClearId = gap.id)}
												/>
											</cluster-l>
										{/if}
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
					{#if canRecordGap}
						<div><Button label="Add a time a Doula cannot be reached" variant="secondary" onClick={openNewGap} /></div>
					{/if}
				</stack-l>
			{/if}
		{/if}
	</Drawer>

	{#if fill}
		<AvailableDoulasDrawer
			bind:open={isFillOpen}
			hole={fill}
			fetcher={apiFetchWithSession}
			{description}
			onDone={() => onFilled('Doula put on call.')}
		/>
	{/if}
{:else}
	<Skeleton label="Loading who is on call" />
{/if}

<style>
	@layer components {
		.quiet {
			margin-inline-start: calc(-1 * var(--space-4));
		}

		.rows {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.rows li {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-2) var(--space-4);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.who {
			display: grid;
			flex: 1 1 calc(14 * var(--digit-width));
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.name {
			font-weight: var(--font-weight-semibold);
		}

		.fact {
			color: var(--color-on-surface-variant);
		}

		.badge {
			justify-self: start;
		}
	}
</style>
