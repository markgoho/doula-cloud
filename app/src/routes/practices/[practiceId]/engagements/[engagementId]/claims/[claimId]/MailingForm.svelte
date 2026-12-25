<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import type { ClaimDraft, ClaimMailingQuestion, ClaimMailingRecord, MailingStated } from '../claim.js';

	interface Properties {
		id: string;
		summary: string;
		button: string;
		question: ClaimMailingQuestion;
		said?: ClaimMailingRecord;
		write: (mailing: MailingStated) => Promise<ClaimDraft>;
		onChange: (claim: ClaimDraft) => void;
	}

	let { id, summary, button, question, said, write, onChange }: Properties = $props();

	let mailedOn = $state(untrack(() => said?.mailedOn ?? ''));
	let delayReason = $state(untrack(() => said?.delayReasonCode));
	let reviewCause = $state(untrack(() => said?.reviewCauseCode));
	let delayEndedOn = $state(untrack(() => said?.delayEndedOn ?? ''));
	const submission = new FormSubmission();

	const isAfter = $derived(question.lastDay !== undefined && mailedOn > question.lastDay);
	const late = $derived((isAfter ? question.after : question.before) ?? question.before ?? question.after);
	const reasons = $derived(late?.reasons.filter((offered) => offered.onPaper) ?? []);
	const reason = $derived(reasons.find((offered) => offered.code === delayReason));
	const causes = $derived(late?.forReview?.causes ?? []);
	const cause = $derived(causes.find((offered) => offered.code === reviewCause));
	const dateLabel = $derived(late?.forReview ? cause?.dateLabel : reason?.dateLabel);

	const fieldIds = $derived({
		mailedOn: `${id}-day`,
		delayReason: radioFieldId(`${id}-reason`, reasons[0]?.code ?? ''),
		reviewCause: radioFieldId(`${id}-cause`, causes[0]?.code ?? ''),
		delayEndedOn: `${id}-ended`
	});

	function missing(): FormError[] {
		return [
			...(mailedOn ? [] : [{ message: 'Enter the day you mailed it', targetId: fieldIds.mailedOn }]),
			...(reason ? [] : [{ message: 'Choose why this Claim was late', targetId: fieldIds.delayReason }]),
			...(!cause && late?.forReview ? [{ message: 'Choose what caused the delay', targetId: fieldIds.reviewCause }] : []),
			...(dateLabel && !delayEndedOn ? [{ message: 'Enter this date', targetId: fieldIds.delayEndedOn }] : [])
		];
	}

	async function record(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const errors = missing();
			if (!reason || errors.length > 0) return errors;
			onChange(await write({ mailedOn, delayReason: reason.code, delayEndedOn, ...(late?.forReview && { reviewCause }) }));
		}, orThrownErrors(fieldIds));
	}
</script>

<Details {summary}>
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	<StackedForm onSubmit={record} keeps="mailing:{id}">
		<LabeledField id={fieldIds.mailedOn} label="Day you mailed it" error={submission.errorFor(fieldIds.mailedOn)}>
			{#snippet children(control)}
				<TextInput {...control} type="date" value={mailedOn} onInput={(value) => (mailedOn = value)} />
			{/snippet}
		</LabeledField>
		<RadioGroup
			name="{id}-reason"
			legend="Why was this Claim late?"
			options={reasons.map(({ code, label }) => ({ value: code, label }))}
			value={reason?.code}
			onChange={(value) => (delayReason = value)}
			error={submission.errorFor(fieldIds.delayReason)}
		/>
		{#if late?.forReview}
			<RadioGroup
				name="{id}-cause"
				legend="What caused the delay?"
				hint="The {late.forReview.review} takes only these"
				options={causes.map(({ code, label }) => ({ value: code, label }))}
				value={cause?.code}
				onChange={(value) => (reviewCause = value)}
				error={submission.errorFor(fieldIds.reviewCause)}
			/>
		{/if}
		{#if dateLabel}
			<LabeledField id={fieldIds.delayEndedOn} label={dateLabel} error={submission.errorFor(fieldIds.delayEndedOn)}>
				{#snippet children(control)}
					<TextInput {...control} type="date" value={delayEndedOn} onInput={(value) => (delayEndedOn = value)} />
				{/snippet}
			</LabeledField>
		{/if}
		<FormActions>
			<Button label={button} type="submit" variant="secondary" loading={submission.isSubmitting} />
		</FormActions>
	</StackedForm>
</Details>
