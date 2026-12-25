<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { tick } from 'svelte';
	/**
	 * Returning money a Client paid (#1009) -- the form an Owner or Admin
	 * fills in, then checks, before a Refund is recorded or issued. Its own
	 * organism rather than a third inline flow in InvoiceSection: the
	 * questions it asks depend on which Payment it returns, which the other
	 * two flows never had to branch on.
	 *
	 * Two Payments, two sets of questions:
	 *
	 * - One recorded by hand ('manual') was returned by hand too, so the
	 *   form asks how -- the same four methods and optional note as
	 *   recording one. That holds on a Stripe-backed Invoice as well: a
	 *   check recorded there with paid_out_of_band never passed through
	 *   Stripe, so Stripe cannot send it back.
	 * - A card Payment Stripe collected ('stripe') is returned by Stripe,
	 *   so there is no method to ask. What she has to be told instead,
	 *   before she confirms, is that Stripe keeps its processing fee and her
	 *   account bears it -- #1009's criterion -- and the amount she typed is
	 *   never adjusted to make up for it. Once the card has refused a Refund
	 *   (#4703), the form asks first where the money goes: to the card again,
	 *   or back some other way, which asks what a Payment by hand asks.
	 *
	 * The amount is hers to type, up to what is left to refund: a Practice
	 * that keeps a canceled Engagement's first two visits returns the rest.
	 * The Invoice stays 'paid' either way, and this form never says
	 * otherwise.
	 *
	 * Same two steps as recording or reversing a Payment (GOV.UK's check
	 * answers, per ADR-0021): fill in, then confirm. onConfirm owns the API
	 * call; this component only reads what was entered and shows whatever
	 * the call throws.
	 */
	import {
		formatAmount,
		paymentMethodLabels,
		paymentMethodOptions,
		stripeRefundFeeWarning,
		type Invoice,
		type PaymentMethod,
		type RefundPaymentInput
	} from '#lib/invoice.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { dollarsToCents } from '#lib/money.js';
	import { refusedBackToForm } from '#lib/refusalView.js';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import PaymentMethodFields from '#lib/components/molecules/PaymentMethodFields.svelte';
	import { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';

	let {
		invoice,
		heading,
		hint,
		onConfirm,
		onCancel
	}: {
		/**
		One line under the heading that says what a refund means here.
		*/
		hint?: string;
		/**
		The form's own heading; left out where a Drawer's heading already names the act.
		*/
		heading?: string;
		/**
		The paid Invoice whose covering Payment is being returned.
		*/
		invoice: Invoice;
		onConfirm: (input: RefundPaymentInput) => Promise<void>;
		onCancel: () => void;
	} = $props();

	// What the card refused, and nobody has returned since.
	const refusedCents = $derived(invoice.refundableByHandCents ?? 0);
	// Nothing is chosen when the form opens, as with the method below.
	let route = $state<'card' | 'by_hand' | undefined>();
	const isToCard = $derived(invoice.activePaymentKind === 'stripe' && route !== 'by_hand');
	// What may be refunded the way chosen, as the BFF's refund route bounds it.
	const remainingCents = $derived(route === 'by_hand' ? refusedCents : invoice.refundableCents);

	let step = $state<'form' | 'review'>('form');
	let amountDollars = $state('');
	/** The amount in cents as it passed review -- what the review step
	 * shows and what confirm sends, so the two can never disagree. */
	let reviewedCents = $state(0);
	// No method is chosen when the form opens (#1913, ADR-0055): how the
	// money went back is a fact the service does not know.
	let method = $state<PaymentMethod | undefined>();
	let note = $state('');
	// One GOV.UK error summary for the form (#1913), read from the same
	// entries the fields show, in field order. A refusal naming no field
	// here -- a Stripe failure, or more than is left once another Refund
	// landed first -- is its one unlinked entry, and a 403 is the error
	// Notice above the Buttons.
	const submission = new FormSubmission();
	let forbidden = $state('');

	const amountFieldId = 'refund-payment-amount';
	const routeName = 'refund-payment-route';
	const routeFieldId = radioFieldId(routeName, 'card');
	const methodName = 'refund-payment-method';
	// The first option's id, as InvoiceSection's Method does: a radio
	// group's refusal belongs to the question, so the summary link lands
	// on the first option whichever one is checked.
	const methodFieldId = radioFieldId(methodName, paymentMethodOptions[0].value);
	const noteFieldId = 'refund-payment-note';
	const fieldIds = { amountCents: amountFieldId, method: methodFieldId, note: noteFieldId };

	function resetErrors() {
		forbidden = '';
		submission.errors = [];
	}

	/** The same checks the BFF makes, each on the field it is about, so a
	 * refusal arrives before she confirms rather than after. */
	function review(event: SubmitEvent) {
		event.preventDefault();
		resetErrors();
		if (route === undefined && refusedCents > 0) {
			submission.errors = [{ message: 'Select where the money goes', targetId: routeFieldId }];
			return;
		}
		const cents = dollarsToCents(amountDollars);
		if (cents === undefined) {
			submission.errors = [{ message: 'Enter an amount to refund greater than $0.00', targetId: amountFieldId }];
			return;
		}
		if (cents > remainingCents) {
			submission.errors = [
				{ message: `Amount to refund must be ${formatAmount(remainingCents)} or less`, targetId: amountFieldId }
			];
			return;
		}
		if (!isToCard && method === undefined) {
			submission.errors = [{ message: 'Select how the money was refunded', targetId: methodFieldId }];
			return;
		}
		if (!isToCard && method === 'other' && note.trim() === '') {
			submission.errors = [{ message: 'Enter a note for "Other"', targetId: noteFieldId }];
			return;
		}
		reviewedCents = cents;
		step = 'review';
	}

	/**
	A refused answer (`amountCents`, `method`, `note` -- PostRefundPaymentHandler's
	own details keys, or a 403) goes back to the questions with what was typed
	still in them; any other refusal stays on the check step, in the summary's
	one unlinked entry.
	*/
	const refuse = refusedBackToForm(
		fieldIds,
		(message) => (forbidden = message),
		() => (step = 'form')
	);

	// The review step's Change replaces what was under the keyboard, so focus goes back to the first question.
	async function changeAnswers() {
		step = 'form';
		await tick();
		document.querySelector<HTMLElement>(`#${refusedCents > 0 ? radioFieldId(routeName, route!) : amountFieldId}`)?.focus();
	}

	async function confirm() {
		forbidden = '';
		await submission.run(
			() =>
				onConfirm(
					isToCard
						? { amountCents: reviewedCents }
						: // Set: review refuses an empty method before this step.
							{ amountCents: reviewedCents, method: method!, note: note.trim() === '' ? undefined : note.trim() }
				),
			refuse
		);
	}

	function cancel() {
		onCancel();
	}
</script>

<section aria-label="Refund payment" {@attach cancelOnEscape(cancel)} {@attach keepsTyped(() => `refund:${invoice.id}`)}>
	{#if heading}<Heading level={3} text={heading} />{/if}
	{#if hint}
		<Text text={hint} tone="variant" />
	{/if}
	<!-- Above the step switch, as on InvoiceSection's payment form: an
	     untargeted refusal leaves the review step on screen, and it has to
	     show there too. One region for the whole form. -->
	{#if submission.errors.length > 0}
		<ErrorSummary errors={submission.errors} />
	{/if}
	{#if step === 'form'}
		<!-- typed-work:ignore: kept by the section around it, which holds the check step too. -->
		<StackedForm onSubmit={review}>
			{#if refusedCents > 0}
				<RadioGroup
					legend="Where does the money go?"
					name={routeName}
					options={[
						{ value: 'card', label: 'To the card that paid' },
						{ value: 'by_hand', label: 'Back another way', description: `Up to ${formatAmount(refusedCents)}, the amount the card refused` }
					]}
					value={route}
					onChange={(value) => (route = value)}
					error={submission.errorFor(routeFieldId)}
				/>
			{/if}
			{#if isToCard}
				{@render amountField()}
			{:else}
				<PaymentMethodFields
					legend="How was the money refunded?"
					{methodName}
					{method}
					onMethodChange={(value) => (method = value)}
					methodError={submission.errorFor(methodFieldId)}
					{noteFieldId}
					{note}
					onNoteInput={(value) => (note = value)}
					noteError={submission.errorFor(noteFieldId)}
					lead={amountField}
				/>
			{/if}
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
			rows={isToCard
				? [
						{ label: 'Amount to refund', value: formatAmount(reviewedCents) },
						{ label: 'Refunded by', value: 'Stripe, to the card that paid' }
					]
				: [
						{ label: 'Amount to refund', value: formatAmount(reviewedCents) },
						{ label: 'Method', value: paymentMethodLabels[method!] },
						{ label: 'Note', value: note.trim() === '' ? '—' : note }
					]}
		/>
		{#if isToCard}
			<WarningText message={stripeRefundFeeWarning} />
		{/if}
		<FormActions>
			<Button label="Confirm and refund" onClick={confirm} loading={submission.isSubmitting} />
			<Button label="Change" variant="secondary" onClick={changeAnswers} />
		</FormActions>
	{/if}
</section>

{#snippet amountField()}
	<LabeledField
		id={amountFieldId}
		label="Amount to refund (USD)"
		hint="Up to {formatAmount(remainingCents)} is left to refund on this payment."
		error={submission.errorFor(amountFieldId)}
		width={10}
	>
		{#snippet children({ id, describedBy, invalid, width })}
			<MoneyInput
				{id}
				{describedBy}
				{invalid}
				{width}
				value={amountDollars}
				onInput={(value) => (amountDollars = value)}
			/>
		{/snippet}
	</LabeledField>
{/snippet}
