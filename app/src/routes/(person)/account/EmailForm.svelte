<script lang="ts">
	/*
	 * A person's own email address (#1650), in a dialog over Your account: the
	 * new address and the password together, because whoever holds the address
	 * can reset the password and the BFF refuses the change without a fresh
	 * sign-in (RequireRecentAuth). The address moves at once; the link that
	 * goes to it proves it can be read.
	 *
	 * What is refused is said on its field alone. An `ErrorSummary` over two
	 * fields and a hint would not fit a dialog at 320px (ADR-0077).
	 */
	import type { User } from 'firebase/auth';
	import { apiBaseURL } from '#lib/api.js';
	import { routeRequest } from '#lib/bffRoute.js';
	import { emailFormatError, errorsFromCause, refusalError } from '#lib/formErrors.js';
	import { FormSubmission, type FormError } from '#lib/formSubmission.svelte.js';
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ReauthPrompt from '#lib/components/molecules/ReauthPrompt.svelte';
	import ServiceRefusal from './ServiceRefusal.svelte';
	import type { ChangeForm } from './changeForm.js';

	let { session, onSaved, onCancel }: ChangeForm = $props();

	const fieldId = 'account-new-email';

	let newEmail = $state('');
	const address = $derived(newEmail.trim());
	const submission = new FormSubmission();

	keepsAnswers('account-email', () => newEmail, (kept) => (newEmail = kept));

	function checkAddress(): FormError[] {
		if (address === '') return [{ message: 'Enter your new email address', targetId: fieldId }];
		const malformed = emailFormatError(address);
		if (malformed) return [{ message: malformed, targetId: fieldId }];
		if (address.toLowerCase() === session.email.toLowerCase()) {
			return [{ message: 'Enter an email address that is different from your current one', targetId: fieldId }];
		}
		return [];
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
			return;
		}
		onSaved({ email: address }, 'Link sent');
	}
</script>

{#snippet fields()}
	<LabeledField
		id={fieldId}
		label="New email address"
		hint="You'll sign in with it. We'll send a link there to verify it."
		error={submission.errorFor(fieldId)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="email" name="email" autocomplete="email" value={newEmail} onInput={(value) => (newEmail = value)} />
		{/snippet}
	</LabeledField>
{/snippet}

<ReauthPrompt
	idPrefix="account-email"
	email={session.email}
	confirmLabel="Save"
	continueLabel={session.secondFactor ? undefined : 'Save'}
	{submission}
	{fields}
	check={checkAddress}
	onAuthenticated={changeEmail}
	{onCancel}
/>
<ServiceRefusal {submission} />
