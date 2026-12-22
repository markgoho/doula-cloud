<script lang="ts">
	/*
	 * One clearinghouse task that needs a person (#3470, spec #3461): the
	 * clearinghouse's own instructions, the form to download and sign, and a
	 * field for each thing the task asks for, under the clearinghouse's own
	 * label (#3860). They are sent together, and the task closes when the
	 * clearinghouse takes them. DoulaCloud keeps a copy of a signed PDF and
	 * not of a text answer. A task that asks for something DoulaCloud cannot
	 * send says so and offers nothing to send. The BFF answers only the person it is
	 * assigned to, an Owner or an Admin; anyone else is told it is not found.
	 *
	 * An Owner or Admin can move the task to another person at the Practice
	 * when someone else's signature is the one the form needs.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import {
		answerId,
		completeTask,
		downloadForm,
		isText,
		loadTask,
		missingAnswers,
		pdfRefusal,
		PDF_HINT,
		reassignTask,
		TASK_BLOCKED,
		type EnrollmentTask
	} from '#lib/enrollmentTasks.js';
	import { BlobDownload } from '#lib/blobDownload.js';
	import { FormSubmission, orServiceProblem, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { transactionLabel, type TransactionType } from '#lib/payerEnrollments.js';
	import { supportUrl } from '#lib/legal.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { loadStaff } from '#lib/staff.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';

	const fileId = 'enrollment-task-file';
	const reassignId = 'enrollment-task-assignee';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const practiceId = $derived(page.params.practiceId!);
	const taskId = $derived(page.params.taskId!);
	const canReassign = $derived(isOwnerOrAdmin(session));

	const taskRead = new PageRead<EnrollmentTask>();
	const task = $derived(taskRead.value);
	const upload = new FormSubmission();
	const reassign = new FormSubmission();
	const form = new BlobDownload();
	let answers = $state<Record<string, string>>({});
	let file = $state<File | undefined>();
	let fileInputKey = $state(0);
	let people = $state<{ value: string; label: string }[]>([]);
	let assignee = $state('');
	let savedMessage = $state('');

	onMount(async () => {
		await taskRead.load(async () => {
			const loaded = await loadTask(apiFetchWithSession, practiceId, taskId);
			assignee = loaded.assignedTo?.staffId ?? '';
			answers = Object.fromEntries(loaded.questions.filter((question) => isText(question)).map(({ key }) => [key, '']));
			return loaded;
		}, 'Failed to load this task');
		if (canReassign) {
			try {
				const roster = await loadStaff(apiFetchWithSession, practiceId);
				people = roster.members.map((member) => ({ value: member.staffId, label: member.name }));
			} catch {
				people = [];
			}
		}
	});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (!task) return;
		const asked = task;
		savedMessage = '';
		await upload.run(async () => {
			const refusals = missingAnswers(asked, answers);
			const refusal = asked.asksForDocument ? pdfRefusal(file) : '';
			if (refusal) refusals.push({ message: refusal, targetId: fileId });
			if (refusals.length > 0) return refusals;
			taskRead.set(await completeTask(apiFetchWithSession, practiceId, taskId, answers, asked.asksForDocument ? file : undefined));
			file = undefined;
			fileInputKey += 1;
			savedMessage = asked.asksForDocument ? 'The signed form was sent. This task is done.' : 'This task was sent to the clearinghouse.';
		}, orThrownMessage);
	}

	async function move() {
		savedMessage = '';
		await reassign.run(async () => {
			try {
				const moved = await reassignTask(apiFetchWithSession, practiceId, taskId, assignee);
				taskRead.set(moved);
				savedMessage = `The task is now on ${moved.assignedTo?.name ?? 'that person'}.`;
			} catch (error_) {
				return [{ message: error_ instanceof Error ? error_.message : 'Failed to move this task', targetId: reassignId }];
			}
		}, orServiceProblem);
	}

	const saveForm = () =>
		form.start(() => downloadForm(apiFetchWithSession, practiceId, taskId), 'enrollment-form.pdf', 'Failed to download the form');

	const sendLabel = $derived(
		task?.asksForDocument ? 'Send signed form' : ((task?.questions.length ?? 0) > 0 ? 'Send to the clearinghouse' : 'Mark as done')
	);
	const title = $derived(
		task ? `${task.payerName}: ${transactionLabel(task.transactionType as TransactionType)}` : 'Enrollment task'
	);
	const backHref = $derived(
		canReassign
			? resolve('/practices/[practiceId]/settings/billing-setup', { practiceId })
			: resolve('/(person)/account')
	);
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={[...upload.errors, ...reassign.errors]} />
{/snippet}

{#snippet intro()}
	<Text text="The clearinghouse needs this before the enrollment can go on." />
{/snippet}

{#snippet instructions()}
	{#if task}
		<stack-l space="var(--space-related)">
			{#if savedMessage}
				<Notice variant="status" message={savedMessage} />
			{/if}
			<Heading level={2} variant="section" text="What the clearinghouse asks" />
			<Text text={task.instructions || 'The clearinghouse gave no instructions for this task.'} />
			<SummaryList
				isBordered
				rows={[
					{ label: 'Assigned to', value: task.assignedTo?.name ?? 'No one yet' },
					...(task.isComplete
						? [
								{
									label: task.fileName ? 'Signed form' : 'Done',
									value: `${task.fileName ? `${task.fileName} by` : 'By'} ${task.uploadedBy?.name ?? 'the clearinghouse'}, ${formatInstant(task.completedAt, session.timezone)}`
								}
							]
						: [])
				]}
			/>
			{#if task.formUrl}
				<Link href={task.formUrl} label="Open the clearinghouse’s link" />
			{/if}
			{#if task.hasForm}
				<Button variant="secondary" label="Download the form" loading={form.isBusy} onClick={saveForm} />
			{/if}
			{#if form.error}
				<Notice variant="error" message={form.error} />
			{/if}
		</stack-l>
	{/if}
{/snippet}

{#snippet uploadForm()}
	{#if task && task.isComplete}
		<Text text="This task is done." />
	{:else if task && !task.canComplete}
		<Notice variant="warning" message={TASK_BLOCKED}>
			<Link href={supportUrl} label="Contact DoulaCloud support" />
		</Notice>
	{:else if task}
		{#each task.questions.filter((question) => isText(question)) as question (question.key)}
			<LabeledField
				id={answerId(question)}
				label={question.label}
				hint={question.description || undefined}
				error={upload.errorFor(answerId(question))}
			>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} {describedBy} {invalid} value={answers[question.key] ?? ''} onInput={(text) => (answers[question.key] = text)} />
				{/snippet}
			</LabeledField>
		{/each}
		{#if task.asksForDocument}
		<LabeledField id={fileId} label="Signed PDF" hint={PDF_HINT} error={upload.errorFor(fileId)}>
			{#snippet children({ id, describedBy, invalid })}
				{#key fileInputKey}
					<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- no atom exists for a file input (#492); the native control keeps keyboard, focus and screen reader behavior -->
					<input
						{id}
						type="file"
						accept="application/pdf"
						aria-describedby={describedBy}
						aria-invalid={invalid || undefined}
						onchange={(event) => (file = event.currentTarget.files?.[0])}
					/>
				{/key}
			{/snippet}
		</LabeledField>
		{/if}
		<Button type="submit" label={sendLabel} loading={upload.isSubmitting} />
	{/if}
{/snippet}

{#snippet moveForm()}
	{#if task && !task.isComplete && canReassign && people.length > 0}
		<LabeledField id={reassignId} label="Assigned to" error={reassign.errorFor(reassignId)}>
			{#snippet children({ id, describedBy, invalid })}
				<Select {id} {describedBy} {invalid} options={people} bind:value={assignee} />
			{/snippet}
		</LabeledField>
		<Button
			type="button"
			variant="secondary"
			label="Move this task"
			loading={reassign.isSubmitting}
			disabled={assignee === (task.assignedTo?.staffId ?? '')}
			onClick={move}
		/>
	{/if}
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks each fieldset's content itself, so the `<form>` here owns the submit and arranges nothing. -->
<form onsubmit={send} novalidate>
	<FormPage
		{title}
		{backHref}
		backLabel={canReassign ? 'Claims' : 'Your account'}
		{intro}
		fieldsets={[
			{ content: instructions },
			{ legend: 'What to send', content: uploadForm },
			...(canReassign ? [{ legend: 'Who this is for', content: moveForm }] : [])
		]}
		read={taskRead.frame('Loading this task')}
		errorSummary={upload.errors.length + reassign.errors.length > 0 ? errorSummary : undefined}
	/>
</form>
