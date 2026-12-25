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
	import { recordPayerAnswer, spokenAnswerWords, type ClaimDraft, type ClaimReference, type PayerAnswer } from '../claim.js';

	interface Properties {
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { reference, onChange }: Properties = $props();

	let answer = $state<PayerAnswer>();
	let spokeTo = $state('');
	let answeredOn = $state('');
	let callReference = $state('');
	const submission = new FormSubmission();

	const options = (['denied', 'paid_at_zero'] as const).map((value) => ({ value, label: spokenAnswerWords[value] }));
	const radioName = 'payer-answer';
	const fieldIds = {
		answer: radioFieldId(radioName, 'denied'),
		spokeTo: 'payer-answer-spoke-to',
		answeredOn: 'payer-answer-day',
		reference: 'payer-answer-reference'
	};

	function missing(): FormError[] {
		return [
			...(answer ? [] : [{ message: 'Choose what the payer said', targetId: fieldIds.answer }]),
			...(spokeTo.trim() ? [] : [{ message: 'Enter who you spoke to', targetId: fieldIds.spokeTo }]),
			...(answeredOn ? [] : [{ message: 'Enter the day of the call', targetId: fieldIds.answeredOn }])
		];
	}

	async function record(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const errors = missing();
			if (!answer || errors.length > 0) return errors;
			onChange(await recordPayerAnswer(reference, { answer, spokeTo, answeredOn, reference: callReference }));
		}, orThrownErrors(fieldIds));
	}
</script>

<Details summary="Record what the payer said">
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<StackedForm onSubmit={record} keeps="payer-answer:{reference.claimId}">
		<RadioGroup
			name={radioName}
			legend="What did the payer say by phone?"
			{options}
			value={answer}
			onChange={(value) => (answer = value)}
			error={submission.errorFor(fieldIds.answer)}
		/>
		<LabeledField id={fieldIds.spokeTo} label="Who did you speak to?" error={submission.errorFor(fieldIds.spokeTo)}>
			{#snippet children(control)}
				<TextInput {...control} value={spokeTo} maxlength={100} onInput={(value) => (spokeTo = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField id={fieldIds.answeredOn} label="Day of the call" error={submission.errorFor(fieldIds.answeredOn)}>
			{#snippet children(control)}
				<TextInput {...control} type="date" value={answeredOn} onInput={(value) => (answeredOn = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField id={fieldIds.reference} label="Call reference (optional)" error={submission.errorFor(fieldIds.reference)}>
			{#snippet children(control)}
				<TextInput {...control} value={callReference} maxlength={100} onInput={(value) => (callReference = value)} />
			{/snippet}
		</LabeledField>
		<FormActions>
			<Button label="Record the answer" type="submit" variant="secondary" loading={submission.isSubmitting} />
		</FormActions>
	</StackedForm>
</Details>
