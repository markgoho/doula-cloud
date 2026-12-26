<script lang="ts">
	/*
	 * Where a person works (#437), in a drawer over Your account, because
	 * picking from a list is a drawer's (ADR-0077).
	 *
	 * One deliberate act, choose a state, press Save. No confirmation, and
	 * that is a decision rather than an omission: picking the previous state
	 * again puts it back, and both are recorded. What goes wrong here is not a
	 * careless change but a move nobody reports, which leaves a Practice's
	 * sales tax quietly wrong for years, and friction pushes towards that. The
	 * drawer's one line states the consequence before the choice instead.
	 */
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import { WORK_STATE_NAMES, workStateCode, workStateName } from '#lib/workStates.js';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SaveActs from './SaveActs.svelte';
	import type { ChangeForm } from './changeForm.js';

	let { session, onSaved, onCancel }: ChangeForm = $props();

	const workStateId = 'account-work-state';

	let selectedState = $state(untrack(() => workStateName(session.workState)));
	const submission = new FormSubmission();

	/*
	 * Sent every time, also when the state has not changed: "yes, still New
	 * York, as of today" is worth saying, because the reported date is the
	 * only sign of how old the answer is.
	 */
	async function saveWorkState(): Promise<FormError[] | undefined> {
		if (selectedState === '') return [{ message: 'Choose the state you work from', targetId: workStateId }];

		const body = JSON.stringify({ workState: workStateCode(selectedState) });
		const response = await apiFetchWithSession(
			...routeRequest(
				'PUT /api/staff/work-state',
				{},
				{ headers: { 'Content-Type': 'application/json' }, body }
			)
		);
		if (!response.ok) return await refusalErrors(response, { workState: workStateId });

		const { workState, workStateReportedAt } = await readRoute('PUT /api/staff/work-state', response);
		onSaved({ workState, workStateReportedAt });
	}

	async function handleSave(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(saveWorkState, orServiceProblem);
	}
</script>

<StackedForm onSubmit={handleSave} {onCancel} keeps="account-work-state">
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<RadioGroup
		fieldId={workStateId}
		legend="Which state do you work from?"
		isLegendHidden
		findLabel="Find a state"
		options={WORK_STATE_NAMES.map((name) => ({ value: name, label: name }))}
		value={selectedState}
		onChange={(name) => (selectedState = name)}
		error={submission.errorFor(workStateId)}
	/>
	<SaveActs isSaving={submission.isSubmitting} {onCancel} />
</StackedForm>
