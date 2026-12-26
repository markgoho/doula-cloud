<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import { placeOfServiceOptions, saveClaimLine, type ClaimDraft, type ClaimLine, type ClaimReference } from '../claim.js';

	interface Properties {
		line: ClaimLine;
		position: number;
		placesOfService: readonly string[];
		diagnoses: readonly string[];
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { line, position, placesOfService, diagnoses, reference, onChange }: Properties = $props();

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
		const result = await saveClaimLine(reference, line.lineId, {
			units: Number(units),
			placeOfService: place,
			diagnosisCode: diagnosis,
			modifiers: modifiers.split(/\s+/).filter(Boolean)
		});
		isSaving = false;
		if ('refusal' in result) {
			refusal = result.refusal;
			return;
		}
		onChange(result.claim);
	}
</script>

<StackedForm
	keeps="correction-line:{line.lineId}"
	onSubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
	<LabeledField label="Units" width={3}>
		{#snippet children(control)}
			<TextInput {...control} type="number" inputmode="numeric" value={units} onInput={(value) => (units = value)} />
		{/snippet}
	</LabeledField>
	<RadioGroup
		legend="Place of service"
		findLabel="Find a place"
		options={placeOfServiceOptions(placesOfService)}
		value={place}
		onChange={(value) => (place = value)}
	/>
	<RadioGroup
		legend="Diagnosis"
		findLabel="Find a code"
		options={diagnoses.map((code) => ({ value: code, label: code }))}
		value={diagnosis}
		onChange={(value) => (diagnosis = value)}
	/>
	<LabeledField label="Modifiers" hint="Two letters or digits each, with a space between.">
		{#snippet children(control)}
			<TextInput {...control} value={modifiers} onInput={(value) => (modifiers = value)} />
		{/snippet}
	</LabeledField>
	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
	<FormActions>
		<Button label="Save line {position}" type="submit" variant="secondary" loading={isSaving} />
	</FormActions>
</StackedForm>

