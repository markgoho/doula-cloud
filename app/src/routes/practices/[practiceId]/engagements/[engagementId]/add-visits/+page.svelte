<script lang="ts">
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { page } from '#lib/appState.svelte.js';
	import { isErased } from '#lib/clientStanding.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { WEEKDAYS } from '#lib/scheduleMonth.js';
	import {
		answerErrors,
		answerIds,
		draftFor,
		heldSeveralVisits,
		holdSeveralVisits,
		openingAnswers,
		type SeveralVisitsAnswers
	} from '#lib/severalVisits.js';
	import { isAttachedByOwnVisit } from '#lib/roles.js';
	import { birthAdditionLines, loadVisitAssigneesOrNone, newVisitAssignee, type VisitAssignee } from '#lib/staff.js';
	import { isEndNextDay } from '#lib/visitWhen.js';
	import { readerTimeZone, zoneNote } from '#lib/zonedTime.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import CheckboxGroup, { checkboxFieldId } from '#lib/components/molecules/CheckboxGroup.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../../+layout.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const TITLE = 'Add several Visits';
	const DAY_OPTIONS = WEEKDAYS.map(({ full }) => ({ value: full, label: full }));

	const read = new PageRead<{ assignees: VisitAssignee[] | undefined }>();
	// jscpd:ignore-start -- the ids and the session every page under an Engagement reads off the page
	const submission = new FormSubmission();

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	// jscpd:ignore-end
	const visitsHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#visits`);
	const checkHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]/add-visits/check', { practiceId, engagementId }));
	const isClientErased = $derived(isErased({ standing: data.clientStanding }));
	const zoneHint = $derived(zoneNote(session.timezone, readerTimeZone(), new Date()));

	let answers = $state<SeveralVisitsAnswers>(openingAnswers((page.data as { session: PracticeSession }).session.timezone, new Date()));

	const assignees = $derived(read.value?.assignees);
	const onBirth = $derived(data.doulas.map((doula) => doula.staffId));
	const assignee = $derived(newVisitAssignee(assignees, session.staffId, onBirth, session.timezone));
	const additions = $derived(
		birthAdditionLines(
			answers.weekdays.map((weekday) => answers.doulas[weekday] ?? assignee.standing).filter(Boolean),
			{ onBirth, assignees, callerStaffId: session.staffId, doesCallerJoin: isAttachedByOwnVisit(session) }
		)
	);

	onMount(() => {
		if (isClientErased) return;
		const draft = heldSeveralVisits(engagementId);
		if (draft) answers = { ...draft.answers, doulas: { ...draft.answers.doulas } };
		return read.load(
			async () => ({ assignees: await loadVisitAssigneesOrNone(apiFetchWithSession, practiceId, engagementId) }),
			"We couldn't load who can go."
		);
	});

	keepsAnswers('several-visits', () => (isClientErased ? undefined : answers), (kept) => (answers = kept));

	async function check(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const errors = answerErrors(answers, assignees, assignee.standing);
			if (errors.length > 0) return errors;
			holdSeveralVisits(draftFor(engagementId, $state.snapshot(answers), $state.snapshot(assignees), assignee.standing));
			await goto(checkHref);
		}, orThrownMessage);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet erased()}
	<Notice variant="info" message="This Client was erased, so no Visit can be added." />
{/snippet}

{#snippet days()}
	<CheckboxGroup
		legend="Days of the week"
		name={answerIds.weekdays}
		options={DAY_OPTIONS}
		value={answers.weekdays}
		onChange={(value) => (answers.weekdays = value)}
		error={submission.errorFor(checkboxFieldId(answerIds.weekdays, DAY_OPTIONS[0]!.value))}
	/>
	<FieldRow>
		<LabeledField id={answerIds.time} label="Start time" hint={zoneHint} error={submission.errorFor(answerIds.time)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="time" value={answers.time} onInput={(value) => (answers.time = value)} required />
			{/snippet}
		</LabeledField>
		<LabeledField id={answerIds.endTime} label="End time (optional)" hint={isEndNextDay(answers.time, answers.endTime) ? 'The next day' : undefined}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="time" value={answers.endTime} onInput={(value) => (answers.endTime = value)} />
			{/snippet}
		</LabeledField>
	</FieldRow>
	<FieldRow>
		<LabeledField id={answerIds.firstDay} label="First day" error={submission.errorFor(answerIds.firstDay)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={answers.firstDay} onInput={(value) => (answers.firstDay = value)} required />
			{/snippet}
		</LabeledField>
		<LabeledField id={answerIds.lastDay} label="Last day" error={submission.errorFor(answerIds.lastDay)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={answers.lastDay} onInput={(value) => (answers.lastDay = value)} required />
			{/snippet}
		</LabeledField>
	</FieldRow>
{/snippet}

{#snippet doulas()}
	{#each answers.weekdays as weekday (weekday)}
		<LabeledField id={answerIds.doula(weekday)} label={weekday} error={submission.errorFor(answerIds.doula(weekday))}>
			{#snippet children({ id, describedBy, invalid })}
				<Select
					{id}
					{describedBy}
					{invalid}
					options={assignee.options}
					placeholder="Choose a Doula"
					value={answers.doulas[weekday] ?? assignee.standing}
					onChange={(value) => (answers.doulas[weekday] = value)}
				/>
			{/snippet}
		</LabeledField>
	{/each}
	{#each additions as addition (addition)}
		<Text text={addition} tone="muted" />
	{/each}
{/snippet}

{#snippet actions()}
	<Button label="Check the Visits" type="submit" loading={submission.isSubmitting} />
{/snippet}

{#if isClientErased}
	<FormPage title={TITLE} backHref={visitsHref} backLabel={data.clientName} fieldsets={[{ content: erased }]} />
{:else}
	<!-- typed-work:ignore: `keepsAnswers` keeps the answers, whose Doula questions follow the days chosen. -->
	<!-- stacked-form:ignore: this form wraps a Template, which stacks its own fieldsets and actions; the <form> puts the submit button inside the form that owns the fields. -->
	<form onsubmit={check} novalidate>
		<FormPage
			title={TITLE}
			cancelHref={visitsHref}
			backLabel={data.clientName}
			read={read.frame('Loading who can go')}
			fieldsets={[{ content: days }, ...(assignee.isAsked && answers.weekdays.length > 0 ? [{ legend: 'Doula', content: doulas }] : [])]}
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
			{actions}
		/>
	</form>
{/if}
