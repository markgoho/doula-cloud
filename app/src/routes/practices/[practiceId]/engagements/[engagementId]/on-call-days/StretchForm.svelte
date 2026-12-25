<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import type { FormError } from '#lib/formErrors.js';
	import { stretchErrors, type StretchDraft } from '#lib/onCallDays.js';

	let {
		stretch,
		others,
		onDone,
		onRemove
	}: {
		stretch: StretchDraft;
		others: readonly StretchDraft[];
		onDone: (stretch: StretchDraft) => void;
		onRemove?: () => void;
	} = $props();

	const FROM_ID = 'stretch-from';
	const TO_ID = 'stretch-to';

	let from = $state(untrack(() => stretch.from));
	let to = $state(untrack(() => stretch.to));
	let errors = $state.raw<FormError[]>([]);

	const errorFor = (id: string) => errors.find((error) => error.targetId === id)?.message;

	function done(event: SubmitEvent) {
		event.preventDefault();
		const next = { id: stretch.id, from, to };
		const found = stretchErrors(next, others);
		errors = [
			...(found.from ? [{ message: found.from, targetId: FROM_ID }] : []),
			...(found.to ? [{ message: found.to, targetId: TO_ID }] : [])
		];
		if (errors.length === 0) onDone(next);
	}
</script>

<!-- typed-work:ignore: two dates; Done puts them with the days that on-call-days/+page.svelte keeps. -->
<StackedForm onSubmit={done}>
	{#if errors.length > 0}
		<ErrorSummary {errors} />
	{/if}
	<FieldRow>
		<LabeledField id={FROM_ID} label="First day (optional)" error={errorFor(FROM_ID)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={from} onInput={(value) => (from = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField id={TO_ID} label="Last day (optional)" error={errorFor(TO_ID)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={to} onInput={(value) => (to = value)} />
			{/snippet}
		</LabeledField>
	</FieldRow>
	<FormActions>
		<Button type="submit" label="Done" />
		{#if onRemove}<Button label="Remove" variant="secondary" onClick={onRemove} />{/if}
	</FormActions>
</StackedForm>
