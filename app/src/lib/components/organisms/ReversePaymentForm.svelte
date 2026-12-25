<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { tick } from 'svelte';
	/**
	 * Undoing a payment recorded by mistake (#945): a reason, then a check
	 * step, then an additive reversal the BFF writes beside the original,
	 * never an edit of it. Asked for a Client's Payment (InvoiceSection) and
	 * for a Doula's Fee Payment (DoulaFeeSection, #2271). onConfirm owns the
	 * API call; a refusal naming `reason` is read onto the Reason field.
	 */
	import { formatAmount } from '#lib/invoice.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { refusedBackToForm } from '#lib/refusalView.js';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';

	let {
		label,
		heading,
		amountCents,
		reasonMissingMessage,
		confirmLabel,
		hint,
		onConfirm,
		onCancel,
		keeps
	}: {
		/**
		 * Which form this is, for `keepsTyped`; left out where nothing typed is kept on the device.
		 */
		keeps?: string;
		/**
		One line under the heading that says what reversing means here, for the Invoice's own dialog.
		*/
		hint?: string;
		/**
		The section's accessible name.
		*/
		label: string;
		/**
		The form's own heading; left out where a Drawer's heading already names the act.
		*/
		heading?: string;
		amountCents: number;
		reasonMissingMessage: string;
		confirmLabel: string;
		onConfirm: (reason: string) => Promise<void>;
		onCancel: () => void;
	} = $props();

	let step = $state<'form' | 'review'>('form');
	let reason = $state('');
	// A refusal naming no field, such as one already reversed, is the
	// summary's one unlinked entry; `reason` is the field's own, and a 403 is
	// the error Notice above the Buttons.
	const submission = new FormSubmission();
	let forbidden = $state('');
	const reasonFieldId = 'reverse-payment-reason';

	function resetErrors() {
		forbidden = '';
		submission.errors = [];
	}

	/**
	A refused answer goes back to the question with the reason still typed;
	any other refusal stays on the check step.
	*/
	const refuse = refusedBackToForm(
		{ reason: reasonFieldId },
		(message) => (forbidden = message),
		() => (step = 'form')
	);

	function review(event: SubmitEvent) {
		event.preventDefault();
		resetErrors();
		if (reason.trim() === '') {
			submission.errors = [{ message: reasonMissingMessage, targetId: reasonFieldId }];
			return;
		}
		step = 'review';
	}

	// The review step's Change replaces what was under the keyboard, so focus goes back to the first question.
	async function changeAnswers() {
		step = 'form';
		await tick();
		document.querySelector<HTMLElement>(`#${reasonFieldId}`)?.focus();
	}

	async function confirm() {
		forbidden = '';
		await submission.run(() => onConfirm(reason.trim()), refuse);
	}

	function cancel() {
		onCancel();
	}
</script>

<section aria-label={label} {@attach cancelOnEscape(cancel)} {@attach keepsTyped(() => keeps)}>
	{#if heading}<Heading level={3} text={heading} />{/if}
	{#if hint}
		<Text text={hint} tone="variant" />
	{/if}
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	{#if step === 'form'}
		<!-- typed-work:ignore: kept by the section around it, which holds the check step too. -->
		<StackedForm onSubmit={review}>
			<LabeledField id={reasonFieldId} label="Reason" error={submission.errorFor(reasonFieldId)}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea {id} {describedBy} {invalid} value={reason} onInput={(value) => (reason = value)} />
				{/snippet}
			</LabeledField>
			<!-- jscpd:ignore-start -- the payment forms' shared foot (403 Notice, Continue, Cancel): a fourth component for six lines is the heavier choice (ADR-0018), RecordPaymentForm holds the unmarked copy -->
			{#if forbidden}
				<Notice variant="error" message={forbidden} isFocusedOnAppear />
			{/if}
			<FormActions>
				<Button label="Continue" type="submit" />
				<Button label="Cancel" variant="secondary" onClick={cancel} />
			</FormActions>
			<!-- jscpd:ignore-end -->
		</StackedForm>
	{:else}
		<Heading level={heading ? 4 : 3} text="Check the payment" focusOnAppearing />
		<SummaryList
			rows={[
				{ label: 'Amount', value: formatAmount(amountCents) },
				{ label: 'Reason', value: reason }
			]}
		/>
		<FormActions>
			<Button label={confirmLabel} onClick={confirm} loading={submission.isSubmitting} />
			<Button label="Change" variant="secondary" onClick={changeAnswers} />
		</FormActions>
	{/if}
</section>
