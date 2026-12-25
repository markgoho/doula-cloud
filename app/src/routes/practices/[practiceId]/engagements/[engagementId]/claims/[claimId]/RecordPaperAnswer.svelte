<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import { dollarsToCents } from '#lib/money.js';
	import { recordPaperAnswer, type ClaimDraft, type ClaimPaperQuestion, type ClaimReference, type PayerAnswer } from '../claim.js';

	interface Properties {
		question: ClaimPaperQuestion;
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { question, reference, onChange }: Properties = $props();

	let answeredOn = $state('');
	let answer = $state<PayerAnswer>();
	let paid = $state('');
	let claimNumber = $state('');
	let reason = $state('');
	const submission = new FormSubmission();

	const radioName = 'paper-answer';
	const fieldIds = { answeredOn: 'paper-answer-day', answer: radioFieldId(radioName, 'paid'), paidCents: 'paper-answer-amount', claimNumber: 'paper-answer-number', reason: 'paper-answer-reason' };
	const options = $derived<{ value: PayerAnswer; label: string; conditional?: typeof amount }[]>([
		{ value: 'paid', label: 'Paid', conditional: amount },
		...(question.tooLate ? [{ value: 'denied_too_late' as const, label: question.tooLate }] : []),
		{ value: 'denied', label: question.tooLate ? 'Denied for another reason' : 'Denied', conditional: why }
	]);
	const paidCents = $derived(answer === 'paid' ? dollarsToCents(paid) : undefined);

	const missing = $derived<FormError[]>([
		...(answeredOn ? [] : [{ message: 'Enter the date on the remittance', targetId: fieldIds.answeredOn }]),
		...(answer ? [] : [{ message: 'Choose what the remittance says', targetId: fieldIds.answer }]),
		...(answer === 'paid' && paidCents === undefined ? [{ message: 'Enter what the payer paid, more than $0.00', targetId: fieldIds.paidCents }] : []),
		...(answer === 'denied' && !reason.trim() ? [{ message: 'Enter why the payer denied it', targetId: fieldIds.reason }] : [])
	]);

	async function record(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (!answer || missing.length > 0) return missing;
			onChange(await recordPaperAnswer(reference, { answer, answeredOn, paidCents, claimNumber: answer === 'paid' && claimNumber.trim() ? claimNumber : undefined, reason: answer === 'denied' ? reason : undefined }));
		}, orThrownErrors(fieldIds));
	}
</script>

{#snippet amount()}
	<stack-l space="var(--space-field)">
		<LabeledField id={fieldIds.paidCents} label="Amount paid, in dollars" error={submission.errorFor(fieldIds.paidCents)} width={10}>
			{#snippet children(control)}
				<MoneyInput {...control} value={paid} onInput={(value) => (paid = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField
			id={fieldIds.claimNumber}
			label="{question.number.name} (optional)"
			hint="The payer's claim number, {question.number.digits} digits. Needed to correct or withdraw the Claim."
			error={submission.errorFor(fieldIds.claimNumber)}
			width={20}
		>
			{#snippet children(control)}
				<TextInput {...control} inputmode="numeric" value={claimNumber} onInput={(value) => (claimNumber = value)} />
			{/snippet}
		</LabeledField>
	</stack-l>
{/snippet}

{#snippet why()}
	<LabeledField id={fieldIds.reason} label="Why the payer denied it" error={submission.errorFor(fieldIds.reason)}>
		{#snippet children(control)}
			<TextInput {...control} value={reason} maxlength={300} onInput={(value) => (reason = value)} />
		{/snippet}
	</LabeledField>
{/snippet}

<Details summary={question.again ? 'Record the paper answer again' : 'Record an answer that came on paper'}>
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<StackedForm onSubmit={record} keeps="paper-answer:{reference.claimId}">
		<LabeledField id={fieldIds.answeredOn} label="Date on the remittance" error={submission.errorFor(fieldIds.answeredOn)}>
			{#snippet children(control)}
				<TextInput {...control} type="date" value={answeredOn} onInput={(value) => (answeredOn = value)} />
			{/snippet}
		</LabeledField>
		<RadioGroup
			name={radioName}
			legend="What does the remittance say?"
			{options}
			value={answer}
			onChange={(value) => (answer = value)}
			error={submission.errorFor(fieldIds.answer)}
		/>
		<FormActions>
			<Button label="Record the paper answer" type="submit" variant="secondary" loading={submission.isSubmitting} />
		</FormActions>
	</StackedForm>
</Details>
