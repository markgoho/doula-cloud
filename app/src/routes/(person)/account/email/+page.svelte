<script lang="ts">
	/*
	 * Your account's email address question (#1650): the new address, then
	 * the password, because whoever holds the address can reset the password
	 * and the BFF refuses the change without a fresh sign-in
	 * (RequireRecentAuth). The address moves at once; the link that goes to
	 * it proves it can be read.
	 *
	 * A refusal about the address comes back to the first step, on its field.
	 */
	import { onMount } from 'svelte';
	import type { User } from 'firebase/auth';
	import { resolve } from '$app/paths';
	import { apiBaseURL } from '#lib/api.js';
	import { routeRequest } from '#lib/bffRoute.js';
	import { emailFormatError, errorsFromCause, refusalError } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import ReauthPrompt from '#lib/components/molecules/ReauthPrompt.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { loadAccountSession, resetAccountSession } from '../../session.svelte.js';

	const fieldId = 'account-new-email';
	const accountHref = resolve('/(person)/account');

	let step = $state<'address' | 'password'>('address');
	let currentEmail = $state('');
	let newEmail = $state('');
	const address = $derived(newEmail.trim());
	const submission = new FormSubmission();
	const fieldError = $derived(submission.errorFor(fieldId));

	onMount(() => void loadAccountSession());
	keepsAnswers('account-email', () => newEmail, (kept) => (newEmail = kept));

	async function takeAddress(): Promise<FormError[] | undefined> {
		if (address === '') return [{ message: 'Enter your new email address', targetId: fieldId }];
		const malformed = emailFormatError(address);
		if (malformed) return [{ message: malformed, targetId: fieldId }];

		const account = await loadAccountSession();
		if (!account.ok) return [{ message: account.message }];
		if (address.toLowerCase() === account.session.email.toLowerCase()) {
			return [{ message: 'Enter an email address that is different from your current one', targetId: fieldId }];
		}
		currentEmail = account.session.email;
		step = 'password';
	}

	async function handleAddress(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(takeAddress, orServiceProblem);
	}

	async function changeEmail(user: User): Promise<void> {
		const idToken = await user.getIdToken();
		const [path, init] = routeRequest(
			'PUT /api/staff/email',
			{},
			{
				credentials: 'include',
				headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
				body: JSON.stringify({ newEmail: address })
			}
		);
		const response = await fetch(`${apiBaseURL()}${path}`, init);
		if (!response.ok) {
			const refusal = await refusalError(response);
			if (!refusal.details?.newEmail) throw refusal;
			submission.errors = errorsFromCause(refusal, { newEmail: fieldId });
			step = 'address';
			return;
		}

		resetAccountSession();
		await gotoWithOutcome(
			accountHref,
			`Your email address is now ${address}. We've sent a link there. Open it to verify the address.`
		);
	}
</script>

<!-- Passed only while there is a refusal (#1705). -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet password()}
	<ReauthPrompt
		idPrefix="account-email"
		email={currentEmail}
		prompt={`Enter your password to change your email address to ${address}.`}
		confirmLabel="Save email address"
		{submission}
		onAuthenticated={changeEmail}
		onCancel={() => (step = 'address')}
	/>
{/snippet}

{#if step === 'address'}
	<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the input, not to arrange anything. -->
	<!-- typed-work:ignore: kept by the page, through the password step too. -->
	<form onsubmit={handleAddress} novalidate>
		<QuestionPage
			journey="Changing your email address"
			steps={[]}
			cancelHref={accountHref}
			question={{ as: 'label', text: 'What is your new email address?', for: fieldId }}
			hint="You'll sign in with it, and we'll send a link there to verify it."
			error={fieldError}
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		>
			{#snippet content({ describedBy })}
				<TextInput
					id={fieldId}
					{describedBy}
					invalid={Boolean(fieldError)}
					type="email"
					name="email"
					autocomplete="email"
					value={newEmail}
					onInput={(value) => (newEmail = value)}
				/>
			{/snippet}

			{#snippet actions()}
				<Button type="submit" label="Continue" loading={submission.isSubmitting} />
			{/snippet}
		</QuestionPage>
	</form>
{:else}
	<FormPage
		title="Confirm your password"
		isTitleFocused
		cancelHref={accountHref}
		fieldsets={[{ content: password }]}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	/>
{/if}
