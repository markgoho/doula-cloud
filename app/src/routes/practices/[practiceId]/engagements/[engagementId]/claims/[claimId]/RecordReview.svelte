<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import { reviewForms, type ClaimDraft, type ClaimReference } from '../claim.js';

	interface Properties {
		step: keyof typeof reviewForms;
		isAgain: boolean;
		/**
		The ways the payer takes a request. The answer has none.
		*/
		askBy?: readonly string[];
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { step, isAgain, askBy, reference, onChange }: Properties = $props();

	const form = $derived(reviewForms[step]);
	const choices = $derived(form.choices.filter(({ value }) => !askBy || askBy.includes(value)));

	let choice = $state<string>();
	let day = $state('');
	const submission = new FormSubmission();

	const choiceId = $derived(radioFieldId(step, choices[0]!.value));
	const dayId = $derived(`${step}-day`);

	function missing(): FormError[] {
		return [
			...(day ? [] : [{ message: form.dayMissing, targetId: dayId }]),
			...(choice ? [] : [{ message: form.choiceMissing, targetId: choiceId }])
		];
	}

	async function record(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const errors = missing();
			if (!choice || errors.length > 0) return errors;
			onChange(await form.record(reference, day, choice));
		}, orThrownErrors({ [form.dayField]: dayId, [form.choiceField]: choiceId }));
	}
</script>

<Details summary={isAgain ? form.again : form.summary}>
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<StackedForm onSubmit={record} keeps="claim-review:{reference.claimId}">
		<LabeledField id={dayId} label={form.dayLabel} error={submission.errorFor(dayId)}>
			{#snippet children(control)}
				<TextInput {...control} type="date" value={day} onInput={(value) => (day = value)} />
			{/snippet}
		</LabeledField>
		<RadioGroup
			name={step}
			legend={form.legend}
			options={choices}
			value={choice}
			onChange={(value) => (choice = value)}
			error={submission.errorFor(choiceId)}
		/>
		<FormActions>
			<Button label={form.button} type="submit" variant="secondary" loading={submission.isSubmitting} />
		</FormActions>
	</StackedForm>
</Details>
