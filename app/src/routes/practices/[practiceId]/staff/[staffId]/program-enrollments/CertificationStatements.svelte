<script lang="ts">
	/*
	 * The New York Certification Statements on file for one signer, a doula
	 * (Program enrollments) or the Practice's group (Claims), and the field
	 * that adds another. Earlier dates stay listed: each covers the care given
	 * in its own year (#4000).
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { orServiceProblem, type FormSubmission } from '#lib/formSubmission.svelte.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import type { Certification } from '#lib/programEnrollment.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';

	interface Properties {
		id: string;
		certification: Certification;
		submission: FormSubmission;
		add: (signedOn: string) => Promise<Response>;
		remove: (signedOn: string) => Promise<Response>;
		onSaved: (response: Response) => Promise<void>;
	}

	let { id, certification, submission, add, remove, onSaved }: Properties = $props();

	let signedOn = $state('');
	let message = $state('');

	type Row = SummaryListRow & { signedOn?: string };
	const rows = $derived<Row[]>(
		certification.dueOn
			? [
					{ label: 'Due again', value: formatCalendarDay(certification.dueOn) },
					...certification.dates.map((date) => ({
						label: 'Signed',
						value: formatCalendarDay(date),
						changes: `the statement signed ${formatCalendarDay(date)}`,
						signedOn: date
					}))
				]
			: []
	);

	async function save(send: () => Promise<Response>, done: string) {
		message = '';
		await submission.run(async () => {
			const response = await send();
			if (!response.ok) return await refusalErrors(response, { signedOn: id });
			await onSaved(response);
			message = done;
		}, orServiceProblem);
	}

	const addDate = () =>
		save(async () => {
			const response = await add(signedOn);
			if (response.ok) signedOn = '';
			return response;
		}, 'Date added.');
</script>

<stack-l space="var(--space-related)" {@attach keepsTyped(() => 'certification-date')}>
	{#if message}
		<Notice variant="status" {message} />
	{/if}
	<SummaryList {rows}>
		{#snippet action(row, describedBy)}
			<Button variant="link" label="Remove" {describedBy} onClick={() => save(() => remove(row.signedOn!), 'Date removed.')} />
		{/snippet}
	</SummaryList>
	<LabeledField {id} label="Date signed" hint="If the form has an earlier “As of” date, enter that one." error={submission.errorFor(id)}>
		{#snippet children({ id: inputId, describedBy, invalid })}
			<TextInput id={inputId} {describedBy} {invalid} type="date" value={signedOn} onInput={(value) => (signedOn = value)} />
		{/snippet}
	</LabeledField>
	<Button variant="secondary" label="Add date" loading={submission.isSubmitting} onClick={addDate} />
</stack-l>
