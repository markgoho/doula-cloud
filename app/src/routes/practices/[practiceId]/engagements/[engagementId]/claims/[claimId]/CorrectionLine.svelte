<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import { diagnoses, placesOfService, type ClaimDraft, type ClaimLine } from '../claim.js';

	interface Properties {
		line: ClaimLine;
		position: number;
		linePath: string;
		onChange: (claim: ClaimDraft) => void;
	}

	let { line, position, linePath, onChange }: Properties = $props();

	// svelte-ignore state_referenced_locally
	let units = $state(String(line.units));
	// svelte-ignore state_referenced_locally
	let place = $state(line.placeOfService);
	// svelte-ignore state_referenced_locally
	let diagnosis = $state(line.diagnosisCode);
	// svelte-ignore state_referenced_locally
	let modifiers = $state(line.modifiers.join(' '));
	let isSaving = $state(false);
	let refusal = $state('');

	async function save() {
		refusal = '';
		isSaving = true;
		const response = await apiFetchWithSession(linePath, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				units: Number(units),
				placeOfService: place,
				diagnosisCode: diagnosis,
				modifiers: modifiers.split(/\s+/).filter(Boolean)
			})
		});
		isSaving = false;
		if (!response.ok) {
			refusal = await apiErrorMessage(response);
			return;
		}
		onChange((await response.json()) as ClaimDraft);
	}
</script>

<StackedForm
	onSubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
>
	<LabeledField label="Units" width={3}>
		{#snippet children(control)}
			<TextInput {...control} type="number" inputmode="numeric" value={units} onInput={(value) => (units = value)} />
		{/snippet}
	</LabeledField>
	<LabeledField label="Place of service">
		{#snippet children(control)}
			<Select {...control} options={placesOfService} bind:value={place} />
		{/snippet}
	</LabeledField>
	<LabeledField label="Diagnosis">
		{#snippet children(control)}
			<Select {...control} options={diagnoses} bind:value={diagnosis} />
		{/snippet}
	</LabeledField>
	<LabeledField label="Modifiers" hint="Two letters or digits each, with a space between.">
		{#snippet children(control)}
			<TextInput {...control} value={modifiers} onInput={(value) => (modifiers = value)} />
		{/snippet}
	</LabeledField>
	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
	<div>
		<Button label="Save line {position}" type="submit" variant="secondary" loading={isSaving} />
	</div>
</StackedForm>

