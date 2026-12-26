<script lang="ts">
	/*
	 * Your account's NPI and certification question (#3389): the Change on
	 * either of their rows on the summary. Both are optional and belong to
	 * the person, so one entry follows her to every Practice she works at.
	 * Both are sent every time, and an empty one clears what was stored.
	 * The server is the one that checks the NPI, its check digit and then
	 * the public NPI Registry (#4297), so a refusal comes back on its
	 * field, and an entry that differs comes back to be read first.
	 */
	// jscpd:ignore-start -- the import block every account question page opens with
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	// jscpd:ignore-end
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { ownNpiCheckRows, savedNpiOutcome, type OwnNpiCheck } from '#lib/ownNpiCheck.js';
	import { npiCheckTitle } from '#lib/payerEnrollments.js';
	import { loadAccountSession, resetAccountSession } from '../../session.svelte.js';

	const npiId = 'account-npi';
	const certificationId = 'account-certification';
	const accountHref = resolve('/(person)/account');

	let npi = $state('');
	let certification = $state('');
	let check = $state<OwnNpiCheck>();
	const submission = new FormSubmission();

	// What she has now, as the answer to change. Filled only where she has
	// not typed yet, so a slow read never overwrites her typing.
	onMount(async () => {
		const result = await loadAccountSession();
		if (npi !== '' || certification !== '' || !result.ok) return;
		npi = result.session.npi;
		certification = result.session.certification;
	});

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
		if (!response.ok) {
			return await refusalErrors(response, { npi: npiId, certification: certificationId });
		}

		const saved = await readRoute('PUT /api/staff/credentials', response);
		resetAccountSession();
		await gotoWithOutcome(accountHref, savedNpiOutcome(saved));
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

<!-- Passed only while there is a refusal (#1705). -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the inputs, not to arrange anything. -->
<form onsubmit={handleSave} novalidate {@attach keepsTyped(() => 'account-credentials')}>
	<QuestionPage
		journey="Changing your NPI and certification"
		steps={[]}
		cancelHref={accountHref}
		question={{ as: 'legend', text: 'What are your NPI and certification?' }}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet content()}
			<stack-l space="var(--space-5)">
				<Text
					text="You don't have to give either. Without an NPI, an insurer is likely to refuse a Superbill."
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
							onInput={handleNpiInput}
							inputmode="numeric"
							autocomplete="off"
						/>
					{/snippet}
				</LabeledField>
				{#if check}
					{@const { id } = check}
					<Notice variant="warning" message={npiCheckTitle(check)} isFocusedOnAppear>
						<div class="facts">
							<SummaryList rows={ownNpiCheckRows(check)} />
						</div>
						<Button
							variant="secondary"
							label="Go on with this NPI"
							loading={submission.isSubmitting}
							onClick={() => handleGoOn(id)}
						/>
					</Notice>
				{/if}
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
			</stack-l>
		{/snippet}

		{#snippet actions()}
			<Button type="submit" label="Save" loading={submission.isSubmitting} />
		{/snippet}
	</QuestionPage>
</form>

<style>
	@layer components {
		.facts {
			color: var(--color-on-surface);
		}
	}
</style>
