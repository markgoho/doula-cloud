<script lang="ts">
	/**
	 * The Engagement hub's birth-outcome section (#943): what happened to
	 * the pregnancy, the date it ended, and the one path that corrects
	 * either. ADR-0015's second fact, and #293's endpoint's only screen.
	 *
	 * ## The question is the pane until it is answered (#3036)
	 *
	 * The pane holds nothing else, so with nothing recorded and a reader who
	 * may record, the question is the pane: no opener, no Cancel. A reader
	 * who may not record is told nothing is recorded, with nothing to press.
	 *
	 * ## Recorded is read, not edited
	 *
	 * A recorded pair is frozen (00093's trigger), so it renders as a
	 * statement: what happened, the day, who recorded it and when, and what
	 * the record changed. Correcting it is a named, separate act an Owner
	 * takes, asked in place of the statement, and clearing it is a second
	 * one -- a `loss` typed onto the wrong Engagement has to be removable,
	 * not merely changeable, because `unknown` would claim the Practice
	 * looked and never learned.
	 *
	 * ## The frozen press-through
	 *
	 * `BIRTH_OUTCOME_FROZEN` reaches this component when the row was
	 * recorded by somebody else while this page was open. It is a
	 * confirmation, not an error: an Owner presses through it with
	 * `ConfirmDialog`, which is the house block-over-warn shape (#473) --
	 * a hard block with an override that names the act. A reader who may
	 * not correct one gets the BFF's own sentence instead, because for her
	 * it really is the end of the road.
	 */
	import {
		BIRTH_OUTCOMES,
		birthOutcomeEffects,
		birthOutcomeLabel,
		type BirthOutcomeRequest,
		type BirthOutcomeResult
	} from '#lib/engagementDetail.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import {
		EMPTY_DATE_PARTS,
		dateFieldId,
		dateGroupRefusal,
		dateRefusalError,
		joinDate,
		splitDate,
		type DateParts
	} from '#lib/intakeDate.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import { SectionState } from '#lib/sectionState.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';

	const MAX_BABIES = 9;

	function countIn(typed: string): number | undefined {
		return /^\d$/.test(typed.trim()) ? Number(typed) : undefined;
	}

	interface Properties {
		/** The recorded outcome, or undefined for an Engagement that has
		 * none. `undefined` is the whole difference between the two states
		 * this component renders. */
		outcome?: string;
		/** The date the pregnancy ended, `YYYY-MM-DD`. Absent for an
		 * `unknown` outcome, which is never asked for a date. */
		endedOn?: string;
		/** How many babies, and how many born alive where that is not all of
		 * them (#4255). Neither is given for one baby. */
		babies?: number;
		babiesBornAlive?: number;
		timeZone: string;
		/**
		 * What the Practice sold, which decides what a record changed.
		 */
		kind: string;
		/**
		 * Who recorded the held pair, and the day, already formatted.
		 */
		recordedBy?: string;
		recordedOn?: string;
		/** Whether this reader may record an outcome at all -- the app-side
		 * mirror of the BFF's own `refuseFactWrite` (a contractor Doula may
		 * not). Drawing only: the endpoint refuses her whether or not the
		 * control was drawn. */
		canRecord: boolean;
		/** Whether this reader is a Practice Owner, the one role ADR-0015
		 * lets correct or clear a frozen outcome. */
		canCorrect: boolean;
		/** Work completed at least once keeps its outcome (#4318): it is
		 * corrected and never removed, so no removal is offered. */
		isKept?: boolean;
		/** Owns the API call and whatever the page does with the result;
		 * this component owns what was typed and what the answer looked
		 * like on screen. */
		/**
		 * `fieldIds` maps the BFF's own field names onto this component's
		 * controls (#488) -- passed out rather than known by the caller,
		 * because the ids belong to the markup here.
		 */
		onRecord: (
			request: BirthOutcomeRequest,
			fieldIds: Record<string, string>
		) => Promise<BirthOutcomeResult>;
	}

	let {
		outcome,
		endedOn,
		babies,
		babiesBornAlive,
		timeZone,
		kind,
		recordedBy,
		recordedOn,
		canRecord,
		canCorrect,
		isKept = false,
		onRecord
	}: Properties = $props();

	const isRecorded = $derived(outcome !== undefined);

	/* The two field-id prefixes, so an error summary entry links to the
	   one control that has to change. RadioGroup names its inputs
	   `${name}-${value}` and DateFields names its boxes `${name}-${field}`. */
	const OUTCOME_NAME = 'birth-outcome';
	const DATE_NAME = 'pregnancy-ended-on';
	const BABIES_ID = 'babies';
	const BORN_ALIVE_ID = 'babies-born-alive';
	/* An error-summary entry links to a control, and a radio group's is
	   its first option -- GOV.UK's own rule, and what the hub's ending
	   reason group already does. */
	const OUTCOME_FIELD_ID = `${OUTCOME_NAME}-${BIRTH_OUTCOMES[0].value}`;
	/* Keyed by `engagement.BirthOutcomeRequest`'s json tags (#488). The
	   date's first box is the target, GOV.UK's rule for a group: the
	   group itself is a <fieldset> and is not focusable. */
	const FIELD_IDS = {
		birthOutcome: OUTCOME_FIELD_ID,
		pregnancyEndedOn: dateFieldId(DATE_NAME, 'day'),
		babies: BABIES_ID,
		babiesBornAlive: BORN_ALIVE_ID
	};

	const ONE_BABY_HINT =
		"The day the pregnancy ended, which is often not the day you're recording it. For example, 11 3 2026 for November 3, 2026.";
	const LAST_BABY_HINT = 'The day the last baby was born. For example, 11 3 2026 for November 3, 2026.';

	let isFormShown = $state(false);
	const isQuestionShown = $derived(isFormShown || (!isRecorded && canRecord));
	let choice = $state('');
	let parts = $state<DateParts>({ ...EMPTY_DATE_PARTS });
	/*
	 * One is there already, so a birth of one baby answers nothing more.
	 */
	let babiesTyped = $state('1');
	let bornAliveTyped = $state('');
	const submission = new FormSubmission();

	/* Progressive disclosure, ADR-0015's own rule read as a screen: an
	   `unknown` outcome is the Practice saying it never learned, so a date
	   is not asked for -- absent from the page, never a disabled box. */
	const isDateAsked = $derived(choice !== '' && choice !== 'unknown');
	const isSeveral = $derived((countIn(babiesTyped) ?? 1) > 1);
	const isBornAliveAsked = $derived(choice === 'live_birth' && isSeveral);

	/* The frozen press-through's own state. `pendingRequest` always holds
	   a request rather than `undefined`, so the confirm handler needs no
	   assertion for a branch that cannot run; the dialog's own `open` is
	   what decides whether it is live. */
	let isFrozenDialogShown = $state(false);
	let frozenMessage = $state('');
	/* `null` here and in handleClear below is the wire value the endpoint
	   takes for "no outcome recorded": `JSON.stringify` drops an
	   `undefined` field, which would send a body asking for nothing rather
	   than a body asking for a clear. */
	// eslint-disable-next-line unicorn/no-null
	let pendingRequest = $state<BirthOutcomeRequest>({ birthOutcome: null });
	let isClearDialogShown = $state(false);

	/* Which of the three boxes a date refusal belongs to, read back out of
	   the one array `ErrorSummary` renders rather than tracked a second
	   time beside it (#1214) -- so a refusal named by `send`'s own result
	   marks a box exactly the way a locally composed one does. */
	const dateRefusal = $derived(dateGroupRefusal(submission.errors, DATE_NAME));

	let isJustSaved = $state(false);

	function takeFocus(element: HTMLElement) {
		element.focus();
	}

	function focusQuestion(element: HTMLElement) {
		(
			element.querySelector<HTMLElement>('input[type="radio"]:checked') ??
			element.querySelector<HTMLElement>('input[type="radio"]')
		)?.focus();
	}

	function openForm(current: string, date: string | undefined) {
		choice = current;
		parts = date === undefined ? { ...EMPTY_DATE_PARTS } : splitDate(date);
		babiesTyped = String(babies ?? 1);
		bornAliveTyped = babies === undefined || current !== 'live_birth' ? '' : String(babiesBornAlive ?? babies);
		// `dateRefusal` derives from `submission.errors`, so clearing this
		// is the only reset a form reopened after a refused date needs --
		// otherwise it would render the old message against boxes nobody
		// has typed in yet.
		submission.errors = [];
		clearState.error = '';
		isOpenerRefocused = false;
		isFormShown = true;
	}

	// #2103: Cancel hands focus back to the opener, drawn again once the
	// form has gone. Only Cancel sets it: a save's answer is read instead.
	let isOpenerRefocused = $state(false);

	function cancelForm() {
		isOpenerRefocused = true;
		isFormShown = false;
	}

	/**
	 * Sends one request and reads its answer, reporting what is left to
	 * show the reader. The empty array is "nothing to report", which
	 * covers two unrelated answers on purpose: a recorded pair, and the
	 * frozen press-through, which opens a confirmation rather than
	 * refusing anything.
	 */
	async function send(request: BirthOutcomeRequest): Promise<FormError[]> {
		const result = await onRecord(request, FIELD_IDS);
		if (result.kind === 'recorded') {
			isFormShown = false;
			isJustSaved = true;
			return [];
		}
		if (result.kind === 'confirmable') {
			if (!canCorrect) return [{ message: result.message }];
			frozenMessage = result.message;
			pendingRequest = { ...request, correction: true };
			isFrozenDialogShown = true;
			return [];
		}
		return result.errors;
	}

	/*
	 * The counts to send, or the first one that has to change.
	 */
	function readCounts(): FormError | Pick<BirthOutcomeRequest, 'babies' | 'babiesBornAlive'> {
		if (!isDateAsked) return {};
		const count = countIn(babiesTyped);
		if (count === undefined || count < 1) {
			return { message: `Enter how many babies there were, from 1 to ${MAX_BABIES}`, targetId: BABIES_ID };
		}
		if (count === 1) return {};
		if (!isBornAliveAsked) return { babies: count };
		const alive = countIn(bornAliveTyped);
		if (alive === undefined || alive < 1 || alive > count) {
			return { message: `Enter how many babies were born alive, from 1 to ${count}`, targetId: BORN_ALIVE_ID };
		}
		return { babies: count, babiesBornAlive: alive };
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (choice === '') {
				return [{ message: 'Select what happened to the pregnancy', targetId: OUTCOME_FIELD_ID }];
			}
			const counts = readCounts();
			if ('message' in counts) return [counts];
			let pregnancyEndedOn: string | undefined;
			if (isDateAsked) {
				const date = joinDate(parts, 'The date the pregnancy ended');
				if (!date.ok) {
					return [dateRefusalError(DATE_NAME, date)];
				}
				if (date.value === '') {
					return [
						{ message: 'Enter the date the pregnancy ended', targetId: dateFieldId(DATE_NAME, 'month') }
					];
				}
				pregnancyEndedOn = date.value;
			}
			return send({
				birthOutcome: choice,
				pregnancyEndedOn,
				...counts,
				// A first recording carries no correction flag at all: the
				// BFF refuses one offered where nothing is recorded, and
				// sending it always would make the deliberate act the default.
				...(isRecorded && { correction: true })
			});
		}, orServiceProblem);
	}

	/* Both dialogs go back through the submission they continue, rather
	   than writing `submission.errors` by hand: `run` is also what catches
	   a thrown fetch, so a dropped connection on the pressed-through
	   correction says so instead of rejecting into nothing. */
	async function handleFrozenConfirm() {
		isFrozenDialogShown = false;
		await submission.run(() => send(pendingRequest), orServiceProblem);
	}

	/* The clear is not a refused form -- no field was filled in and there
	   is none to send her back to -- so it reports as a section-local
	   operation outcome, which is what #467 assigns this page's `Notice`
	   and what `SectionState` already holds for every other control on
	   the hub. */
	const clearState = new SectionState<void>(undefined);

	async function handleClear() {
		isClearDialogShown = false;
		await clearState.mutate(async () => {
			// eslint-disable-next-line unicorn/no-null
			const errors = await send({ birthOutcome: null, correction: true });
			if (errors.length > 0) throw new Error(errors.map((entry) => entry.message).join(' '));
			choice = '';
			parts = { ...EMPTY_DATE_PARTS };
			babiesTyped = '1';
			bornAliveTyped = '';
			submission.errors = [];
		}, "We couldn't remove the recorded outcome. Try again.");
	}
</script>

<stack-l space="var(--space-6)">
	<!-- A clear is a control's own outcome, not a refused form: it says so
	     where it happened, which is what #467 settled for this page. -->
	{#if clearState.error}
		<Notice variant="error" message={clearState.error} />
	{/if}

	{#if isQuestionShown}
		<div {@attach (isFormShown || isJustSaved) && focusQuestion}>
			<StackedForm onSubmit={handleSubmit} onCancel={isRecorded ? cancelForm : undefined} keeps="birth-outcome">
				<!--
					A refused *form*, so the summary rather than a Notice: the
					same shape the hub's own "End care" question uses
					a few hundred lines up, and the same reason #467 gives for
					it -- there are fields to send her back to. #467's Notice
					exception on this page is for a control's own outcome,
					which is what the clear renders as.
				-->
				{#if submission.errors.length > 0}
					<ErrorSummary errors={submission.errors} />
				{/if}
				<RadioGroup
					legend="What happened to the pregnancy?"
					name={OUTCOME_NAME}
					options={BIRTH_OUTCOMES}
					value={choice}
					onChange={(value) => (choice = value)}
					error={submission.errorFor(OUTCOME_FIELD_ID)}
				/>

				{#if isDateAsked}
					<FieldRow>
						<LabeledField id={BABIES_ID} label="How many babies?" width={2} error={submission.errorFor(BABIES_ID)}>
							{#snippet children({ id, describedBy, invalid, width })}
								<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={babiesTyped} onInput={(value) => (babiesTyped = value)} />
							{/snippet}
						</LabeledField>
						{#if isBornAliveAsked}
							<LabeledField id={BORN_ALIVE_ID} label="How many were born alive?" width={2} error={submission.errorFor(BORN_ALIVE_ID)}>
								{#snippet children({ id, describedBy, invalid, width })}
									<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={bornAliveTyped} onInput={(value) => (bornAliveTyped = value)} />
								{/snippet}
							</LabeledField>
						{/if}
					</FieldRow>
					<DateFields
						legend="When did the pregnancy end?"
						hint={isSeveral ? LAST_BABY_HINT : ONE_BABY_HINT}
						name={DATE_NAME}
						{parts}
						onChange={(next) => (parts = next)}
						error={dateRefusal?.message}
						invalidField={dateRefusal?.fields}
					/>
				{/if}

				<FormActions>
					<Button
						label={isRecorded ? 'Save the correction' : 'Record this outcome'}
						type="submit"
						size="sm"
						loading={submission.isSubmitting}
					/>
					{#if isRecorded}
						<Button
							label="Cancel"
							type="button"
							size="sm"
							variant="secondary"
							onClick={cancelForm}
						/>
					{/if}
				</FormActions>
			</StackedForm>
		</div>
	{:else if outcome === undefined}
		<Text text="Nothing recorded yet" />
	{:else}
		{@const effects = birthOutcomeEffects(outcome, kind, { babies, babiesBornAlive })}
		<div class="said" tabindex="-1" {@attach isJustSaved && takeFocus}>
			<p class="big">{birthOutcomeLabel(outcome, { babies, babiesBornAlive })}</p>
			{#if outcome === 'loss' && babies !== undefined}
				<p>{babies} babies</p>
			{/if}
			{#if endedOn !== undefined}
				<p class="day">{formatCalendarDayNear(endedOn, timeZone)}</p>
			{/if}
			{#if recordedBy !== undefined && recordedOn !== undefined}
				<p class="quiet">Recorded {recordedOn} by {recordedBy}</p>
			{/if}
		</div>

		{#if effects.length > 0}
			<section class="changed">
				<Heading level={3} text="What this changed" />
				<ul>
					{#each effects as effect (effect)}
						<li>{effect}</li>
					{/each}
				</ul>
			</section>
		{/if}

		<!--
			A contractor Doula is offered nothing here, matching
			api/internal/engagement/transition.go's own refuseFactWrite, and a
			reader who is not an Owner is offered nothing on a recorded pair --
			ADR-0015's role table gives the correction to an Owner alone. Both
			read the recorded value above either way: ADR-0006 puts this fact
			in front of every Staff member, and only the writing is narrowed.
		-->
		{#if canRecord && canCorrect}
			<div class="acts">
				<Button
					label="Correct what was recorded"
					size="sm"
					variant="secondary"
					onClick={() => openForm(outcome, endedOn)}
					focusOnAppearing={isOpenerRefocused}
				/>
				{#if !isKept}
					<Button
						label="Remove this record"
						size="sm"
						variant="secondary"
						onClick={() => (isClearDialogShown = true)}
					/>
				{/if}
			</div>
		{/if}
	{/if}

</stack-l>

<!-- The BFF's own sentence, not one written here: it is the only thing
     that knows this Engagement was recorded while the page was open. -->
<ConfirmDialog
	bind:open={isFrozenDialogShown}
	title="This care already has a recorded outcome"
	consequence={frozenMessage}
	confirmLabel="Overwrite the outcome"
	onConfirm={handleFrozenConfirm}
/>

<ConfirmDialog
	bind:open={isClearDialogShown}
	title="Remove the recorded outcome?"
	consequence="This clears the outcome and the date the pregnancy ended. If you never found out how it ended, record that instead."
	confirmLabel="Remove this record"
	onConfirm={handleClear}
/>

<style>
	.said {
		display: grid;
		gap: var(--space-1);
	}

	.said:focus {
		outline: none;
	}

	p,
	ul {
		margin: 0;
	}

	.big {
		font-size: var(--text-subheading-size);
		font-weight: var(--font-weight-semibold);
		line-height: 1.25;
	}

	.day {
		font-weight: var(--font-weight-medium);
	}

	.quiet {
		color: var(--color-on-surface-variant);
	}

	.changed {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container);
	}

	ul {
		display: grid;
		gap: var(--space-1);
		padding-inline-start: var(--space-5);
		list-style: disc;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
	}
</style>
