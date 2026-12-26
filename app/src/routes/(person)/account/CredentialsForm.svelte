<script lang="ts">
	/*
	 * A person's own NPI and certification (#3389), in a drawer over Your
	 * account. Both are optional and belong to the person, so one entry
	 * follows them to every Practice they work at. Both are sent every time,
	 * and an empty one clears what was stored. The server is the one that
	 * checks the NPI, its check digit and then the public NPI Registry
	 * (#4297), so a refusal comes back on its field, and an entry that differs
	 * comes back to be read first.
	 */
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import { ownNpiCheckRows, savedNpiWords, type OwnNpiCheck } from '#lib/ownNpiCheck.js';
	import { npiCheckTitle } from '#lib/payerEnrollments.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import SaveActs from './SaveActs.svelte';
	import type { ChangeForm } from './changeForm.js';

	let { session, onSaved, onCancel }: ChangeForm = $props();

	const npiId = 'account-npi';
	const certificationId = 'account-certification';

	let npi = $state(untrack(() => session.npi));
	let certification = $state(untrack(() => session.certification));
	let check = $state<OwnNpiCheck>();
	const submission = new FormSubmission();

	async function saveCredentials(goOnWithNpiCheckId?: string): Promise<FormError[] | undefined> {
		const response = await apiFetchWithSession(
			...routeRequest(
				'PUT /api/staff/credentials',
				{},
				{ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ npi, certification, goOnWithNpiCheckId }) }
			)
		);
		if (response.status === 409) {
			const read = await apiFetchWithSession(...routeRequest('GET /api/staff/npi-check', {}));
			if (read.ok) {
				check = await readRoute('GET /api/staff/npi-check', read);
				return;
			}
		}
		if (!response.ok) return await refusalErrors(response, { npi: npiId, certification: certificationId });

		const saved = await readRoute('PUT /api/staff/credentials', response);
		onSaved({ npi: saved.npi, certification: saved.certification }, savedNpiWords(saved));
	}

	async function handleSave(event: SubmitEvent) {
		event.preventDefault();
		check = undefined;
		await submission.run(() => saveCredentials(), orServiceProblem);
	}

	async function handleGoOn(checkId: string) {
		await submission.run(() => saveCredentials(checkId), orServiceProblem);
	}

	function handleNpiInput(value: string) {
		npi = value;
		check = undefined;
	}
</script>

<StackedForm onSubmit={handleSave} {onCancel} keeps="account-credentials">
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<LabeledField
		id={npiId}
		label="NPI"
		hint="10 digits. Without one, an insurer is likely to refuse a Superbill."
		error={submission.errorFor(npiId)}
		width={10}
	>
		{#snippet children({ id, describedBy, invalid, width })}
			<TextInput {id} {describedBy} {invalid} {width} value={npi} onInput={handleNpiInput} inputmode="numeric" autocomplete="off" />
		{/snippet}
	</LabeledField>
	{#if check}
		{@const { id } = check}
		<Notice variant="warning" message={npiCheckTitle(check)} isFocusedOnAppear>
			<div class="facts">
				<SummaryList rows={ownNpiCheckRows(check)} />
			</div>
			<!-- form-actions:ignore: it answers this notice, and is not the form's own submit -->
			<Button variant="secondary" label="Go on with this NPI" loading={submission.isSubmitting} onClick={() => handleGoOn(id)} />
		</Notice>
	{/if}
	<LabeledField
		id={certificationId}
		label="Certification"
		hint="In your own words, for example CD(DONA), DONA International"
		error={submission.errorFor(certificationId)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={certification} onInput={(value) => (certification = value)} autocomplete="off" />
		{/snippet}
	</LabeledField>
	<SaveActs isSaving={submission.isSubmitting} {onCancel} />
</StackedForm>

<style>
	@layer components {
		.facts {
			color: var(--color-on-surface);
		}
	}
</style>
