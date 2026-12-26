<script lang="ts">
	/*
	 * Your account's phone number question (#2937). The number belongs to the
	 * person, so one entry follows them to every Practice they work at, and
	 * an empty one clears what was stored.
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
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { formatPhoneNumber, isReadablePhone, PHONE_REFUSAL } from '#lib/contactDetails.js';
	import { loadAccountSession, resetAccountSession } from '../../session.svelte.js';

	const phoneId = 'account-phone';
	const accountHref = resolve('/(person)/account');

	let phone = $state('');
	let hasTyped = $state(false);
	const submission = new FormSubmission();

	// Filled only where nothing has been typed yet, so a slow read never
	// overwrites typing.
	onMount(async () => {
		const result = await loadAccountSession();
		if (!hasTyped && result.ok) phone = formatPhoneNumber(result.session.phone);
	});

	async function savePhone(): Promise<FormError[] | undefined> {
		if (phone.trim() !== '' && !isReadablePhone(phone)) return [{ message: PHONE_REFUSAL, targetId: phoneId }];

		const response = await apiFetchWithSession(
			...routeRequest(
				'PUT /api/staff/phone',
				{},
				{ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) }
			)
		);
		if (!response.ok) return await refusalErrors(response, { phone: phoneId });

		const saved = await readRoute('PUT /api/staff/phone', response);
		resetAccountSession();
		await gotoWithOutcome(accountHref, saved.phone ? 'Phone number saved.' : 'Phone number removed.');
	}

	async function handleSave(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(savePhone, orServiceProblem);
	}
</script>

<!-- Passed only while there is a refusal (#1705). -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the inputs, not to arrange anything. -->
<form onsubmit={handleSave} novalidate {@attach keepsTyped(() => 'account-phone')}>
	<QuestionPage
		journey="Changing your phone number"
		steps={[]}
		cancelHref={accountHref}
		question={{ as: 'legend', text: 'What is your phone number?' }}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet content()}
			<stack-l space="var(--space-5)">
				<Text
					text="You do not have to give one. Owners, Admins, and Doulas on the same birth can see it and call you."
					tone="variant"
				/>
				<LabeledField id={phoneId} label="Phone number" error={submission.errorFor(phoneId)} width={20}>
					{#snippet children({ id, describedBy, invalid, width })}
						<TextInput
							{id}
							{describedBy}
							{invalid}
							{width}
							type="tel"
							value={phone}
							onInput={(value) => {
								hasTyped = true;
								phone = value;
							}}
							autocomplete="tel"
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
