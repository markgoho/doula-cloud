<script lang="ts">
	/**
	 * Recording money that moved outside DoulaCloud, by hand: how it was
	 * paid, an optional note, and the day, then a check step before it is
	 * written (#271, GOV.UK's check answers per ADR-0021). The amount is
	 * never asked: a record always covers the whole sum.
	 *
	 * Two records ask these questions: a Payment a Client made against an
	 * Invoice (InvoiceSection) and a Fee Payment the Practice made to a
	 * contractor Doula (DoulaFeeSection, #2271). onConfirm owns the API
	 * call; a refusal it throws is read back onto the field it names. What
	 * the record said once written is the caller's status line, because
	 * this form is gone by then.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { tick, untrack } from 'svelte';
	import {
		formatAmount,
		paymentMethodLabels,
		paymentMethodOptions,
		type PaymentMethod,
		type RecordPaymentInput
	} from '#lib/invoice.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { refusedBackToForm } from '#lib/refusalView.js';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import PaymentMethodFields from '#lib/components/molecules/PaymentMethodFields.svelte';
	import { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';

	let {
		label,
		heading,
		amountCents,
		dateLabel,
		dateMissingMessage,
		practiceTimezone,
		onConfirm,
		onCancel,
		keeps
	}: {
		/**
		 * Which form this is, for `keepsTyped`; left out where nothing typed is kept on the device.
		 */
		keeps?: string;
		/**
		The section's accessible name.
		*/
		label: string;
		/**
		The form's own heading; left out where a Drawer's heading already names the act.
		*/
		heading?: string;
		amountCents: number;
		/**
		"Date received" for a Client's Payment, "Date paid" for a fee.
		*/
		dateLabel: string;
		dateMissingMessage: string;
		/** The Practice's own IANA zone (ADR-0036): what "today" is read
		 * in, for the date's default and its future-date ceiling, so both
		 * agree with the BFF's own guard (#1167, #1280). */
		practiceTimezone: string;
		onConfirm: (input: RecordPaymentInput) => Promise<void>;
		onCancel: () => void;
	} = $props();

	let step = $state<'form' | 'review'>('form');
	// No method is chosen when the form opens (#1913, ADR-0055): how the
	// money moved is a fact the service does not know.
	let method = $state<PaymentMethod | undefined>();
	let note = $state('');
	// Pre-filled with today on purpose: a recorded departure from GOV.UK's
	// "nothing pre-filled" rule, decided 2026-10-24 on #1923 -- see "A
	// pre-filled answer: Date received" in docs/design/govuk-alignment.md.
	let paidOn = $state(untrack(() => dayIn(new Date(), practiceTimezone)));
	// A refusal is read into the summary and its field alike; one naming no
	// field here is the summary's untargeted entry, and a 403 is the error
	// Notice above the Buttons.
	const submission = new FormSubmission();
	let forbidden = $state('');

	const methodName = 'record-payment-method';
	// A radio group's refusal belongs to the question, so the summary link
	// lands on its first option.
	const methodFieldId = radioFieldId(methodName, paymentMethodOptions[0].value);
	const noteFieldId = 'record-payment-note';
	const dateFieldId = 'record-payment-date';
	// In the order the form asks them: the summary lists them so.
	const fieldIds = { paidOn: dateFieldId, method: methodFieldId, note: noteFieldId };

	function resetErrors() {
		forbidden = '';
		submission.errors = [];
	}

	/**
	A refused answer goes back to the questions, where the field it names is
	drawn and what was typed is still in it; a refusal that is not about an
	answer stays on the check step with the summary's one untargeted line.
	*/
	const refuse = refusedBackToForm(
		fieldIds,
		(message) => (forbidden = message),
		() => (step = 'form')
	);

	/**
	The BFF's own checks, before the review step, each on its field.
	*/
	function review(event: SubmitEvent) {
		event.preventDefault();
		resetErrors();
		if (method === undefined) {
			submission.errors = [{ message: 'Select how the payment was made', targetId: methodFieldId }];
			return;
		}
		if (paidOn.trim() === '') {
			submission.errors = [{ message: dateMissingMessage, targetId: dateFieldId }];
			return;
		}
		if (method === 'other' && note.trim() === '') {
			submission.errors = [{ message: 'Enter a note for "Other"', targetId: noteFieldId }];
			return;
		}
		if (paidOn > dayIn(new Date(), practiceTimezone)) {
			submission.errors = [{ message: 'The date cannot be in the future', targetId: dateFieldId }];
			return;
		}
		step = 'review';
	}

	// The review step's Change replaces what was under the keyboard, so focus goes back to the first question.
	async function changeAnswers() {
		step = 'form';
		await tick();
		document.querySelector<HTMLElement>(`#${dateFieldId}`)?.focus();
	}

	async function confirm() {
		forbidden = '';
		await submission.run(
			() =>
				onConfirm({
					// Set: review refuses an empty method before this step.
					method: method!,
					note: note.trim() === '' ? undefined : note.trim(),
					paidOn
				}),
			refuse
		);
	}

	function cancel() {
		onCancel();
	}
</script>

<section aria-label={label} {@attach cancelOnEscape(cancel)} {@attach keepsTyped(() => keeps)}>
	{#if heading}<Heading level={3} text={heading} focusOnAppearing />{/if}
	<!-- Above the step switch: an untargeted refusal leaves the review step
	     up, and this is still where it shows (#1228). -->
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	{#if step === 'form'}
		<!-- typed-work:ignore: kept by the section around it, which holds the check step too. -->
		<StackedForm onSubmit={review}>
			<PaymentMethodFields
				legend="Method"
				{methodName}
				{method}
				onMethodChange={(value) => (method = value)}
				methodError={submission.errorFor(methodFieldId)}
				{noteFieldId}
				{note}
				onNoteInput={(value) => (note = value)}
				noteError={submission.errorFor(noteFieldId)}
			>
				{#snippet lead()}
					<LabeledField id={dateFieldId} label={dateLabel} error={submission.errorFor(dateFieldId)}>
						{#snippet children({ id, describedBy, invalid })}
							<TextInput
								{id}
								{describedBy}
								{invalid}
								type="date"
								value={paidOn}
								onInput={(value) => (paidOn = value)}
								required
							/>
						{/snippet}
					</LabeledField>
				{/snippet}
			</PaymentMethodFields>
			{#if forbidden}
				<Notice variant="error" message={forbidden} isFocusedOnAppear />
			{/if}
			<FormActions>
				<Button label="Continue" type="submit" />
				<Button label="Cancel" variant="secondary" onClick={cancel} />
			</FormActions>
		</StackedForm>
	{:else}
		<Heading level={heading ? 4 : 3} text="Check the payment" focusOnAppearing />
		<SummaryList
			rows={[
				{ label: 'Amount', value: formatAmount(amountCents) },
				{ label: 'Method', value: paymentMethodLabels[method!] },
				{ label: 'Note', value: note.trim() === '' ? '—' : note },
				// A calendar day built from its parts, never parsed as UTC
				// midnight, which a recorder behind UTC would read a day early.
				{ label: dateLabel, value: formatCalendarDay(paidOn) }
			]}
		/>
		<FormActions>
			<Button label="Confirm and record" onClick={confirm} loading={submission.isSubmitting} />
			<Button label="Change" variant="secondary" onClick={changeAnswers} />
			<!-- Nothing is recorded until Confirm; Cancel leaves as the form's does, focus back on the row's opener (3b, T9). -->
			<Button label="Cancel" variant="secondary" onClick={cancel} />
		</FormActions>
	{/if}
</section>
