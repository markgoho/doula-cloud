<script lang="ts">
	/*
	 * Correcting a person's own name (#1537), in a dialog over Your account.
	 * Both fields are sent every time and both are needed, the same as at
	 * signup. There is no staff id in the path or the body: the endpoint only
	 * ever writes the caller's own row, and records who changed it and when.
	 */
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import StaffNameFields from '#lib/components/molecules/StaffNameFields.svelte';
	import SaveActs from './SaveActs.svelte';
	import type { ChangeForm } from './changeForm.js';

	let { session, onSaved, onCancel }: ChangeForm = $props();

	const firstNameId = 'account-first-name';
	const lastNameId = 'account-last-name';

	let firstName = $state(untrack(() => session.firstName));
	let lastName = $state(untrack(() => session.lastName));
	const submission = new FormSubmission();

	async function saveName(): Promise<FormError[] | undefined> {
		const refusals: FormError[] = [];
		if (firstName.trim() === '') refusals.push({ message: 'Enter your first name', targetId: firstNameId });
		if (lastName.trim() === '') refusals.push({ message: 'Enter your last name', targetId: lastNameId });
		if (refusals.length > 0) return refusals;

		const response = await apiFetchWithSession(
			...routeRequest('PUT /api/staff/name', {}, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ firstName, lastName }) })
		);
		if (!response.ok) return await refusalErrors(response, { firstName: firstNameId, lastName: lastNameId });

		const saved = await readRoute('PUT /api/staff/name', response);
		onSaved({ firstName: saved.firstName, lastName: saved.lastName });
	}

	async function handleSave(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(saveName, orServiceProblem);
	}
</script>

<StackedForm onSubmit={handleSave} {onCancel} keeps="account-name">
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<StaffNameFields
		bind:firstName
		bind:lastName
		firstId={firstNameId}
		lastId={lastNameId}
		firstError={submission.errorFor(firstNameId)}
		lastError={submission.errorFor(lastNameId)}
	/>
	<SaveActs isSaving={submission.isSubmitting} {onCancel} />
</StackedForm>
