<script lang="ts">
	/*
	 * A person's own phone number (#2937), in a dialog over Your account. It
	 * belongs to the person, so one entry follows them to every Practice they
	 * work at, and an empty one clears what was stored.
	 */
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { formatPhoneNumber, isReadablePhone, PHONE_REFUSAL } from '#lib/contactDetails.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SaveActs from './SaveActs.svelte';
	import type { ChangeForm } from './changeForm.js';

	let { session, onSaved, onCancel }: ChangeForm = $props();

	const phoneId = 'account-phone';

	let phone = $state(untrack(() => formatPhoneNumber(session.phone)));
	const submission = new FormSubmission();

	async function savePhone(): Promise<FormError[] | undefined> {
		if (phone.trim() !== '' && !isReadablePhone(phone)) return [{ message: PHONE_REFUSAL, targetId: phoneId }];

		const response = await apiFetchWithSession(
			...routeRequest('PUT /api/staff/phone', {}, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) })
		);
		if (!response.ok) return await refusalErrors(response, { phone: phoneId });

		const { phone: kept } = await readRoute('PUT /api/staff/phone', response);
		onSaved({ phone: kept }, kept ? undefined : 'Removed');
	}

	async function handleSave(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(savePhone, orServiceProblem);
	}
</script>

<StackedForm onSubmit={handleSave} {onCancel} keeps="account-phone">
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<LabeledField
		id={phoneId}
		label="Phone number"
		hint="Optional. Owners, Admins, and Doulas on the same birth can see it."
		error={submission.errorFor(phoneId)}
		width={20}
	>
		{#snippet children({ id, describedBy, invalid, width })}
			<TextInput {id} {describedBy} {invalid} {width} type="tel" value={phone} onInput={(value) => (phone = value)} autocomplete="tel" />
		{/snippet}
	</LabeledField>
	<SaveActs isSaving={submission.isSubmitting} {onCancel} />
</StackedForm>
