<script lang="ts">
	/*
	 * Your account's NPI and certification question (#3389): the Change on
	 * either of their rows on the summary. Both are optional and belong to
	 * the person, so one entry follows her to every Practice she works at.
	 * Both are sent every time, and an empty one clears what was stored.
	 * The server is the one that checks the NPI's check digit, so a
	 * mistyped number comes back as a refusal on its field.
	 */
	// jscpd:ignore-start -- the import block every account question page opens with
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	// jscpd:ignore-end
	import Button from '#lib/components/atoms/Button.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { loadAccountSession, resetAccountSession } from '../../session.svelte.js';

	const npiId = 'account-npi';
	const certificationId = 'account-certification';
	const accountHref = resolve('/(person)/account');

	let npi = $state('');
	let certification = $state('');
	const submission = new FormSubmission();

	// What she has now, as the answer to change. Filled only where she has
	// not typed yet, so a slow read never overwrites her typing.
	onMount(async () => {
		const result = await loadAccountSession();
		if (npi !== '' || certification !== '' || !result.ok) return;
		npi = result.session.npi;
		certification = result.session.certification;
	});

	async function saveCredentials(): Promise<FormError[] | undefined> {
		const response = await apiFetchWithSession(
			...routeRequest(
				'PUT /api/staff/credentials',
				{},
				{ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ npi, certification }) }
			)
		);
		if (!response.ok) {
			return await refusalErrors(response, { npi: npiId, certification: certificationId });
		}

		const saved = await readRoute('PUT /api/staff/credentials', response);
		resetAccountSession();
		await gotoWithOutcome(
			accountHref,
			saved.npi === '' ? 'Your NPI is not given.' : `Your NPI is ${saved.npi}.`
		);
	}

	async function handleSave(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(saveCredentials, orServiceProblem);
	}
</script>

<!-- Passed only while there is a refusal (#1705). -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the inputs, not to arrange anything. -->
<form onsubmit={handleSave} novalidate>
	<QuestionPage
		journey="Changing your NPI and certification"
		steps={[]}
		backHref={accountHref}
		question={{ as: 'legend', text: 'What are your NPI and certification?' }}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet content()}
			<Text
				text="You do not have to give either. Without an NPI, an insurer is likely to refuse a Superbill."
				tone="variant"
			/>
			<LabeledField
				id={npiId}
				label="NPI"
				hint="10 digits, for example 1234567893"
				error={submission.errorFor(npiId)}
				width={10}
			>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						{width}
						value={npi}
						onInput={(value) => (npi = value)}
						inputmode="numeric"
						autocomplete="off"
					/>
				{/snippet}
			</LabeledField>
			<LabeledField
				id={certificationId}
				label="Certification"
				hint="In your own words, for example CD(DONA), DONA International"
				error={submission.errorFor(certificationId)}
			>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						value={certification}
						onInput={(value) => (certification = value)}
						autocomplete="off"
					/>
				{/snippet}
			</LabeledField>
		{/snippet}

		{#snippet actions()}
			<Button type="submit" label="Save" loading={submission.isSubmitting} />
		{/snippet}
	</QuestionPage>
</form>
