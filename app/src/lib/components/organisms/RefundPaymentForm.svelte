<script lang="ts">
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
	 *   never adjusted to make up for it.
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
	import { CONNECTION_PROBLEM, RefusalError, type FormError } from '#lib/formErrors.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import PaymentMethodFields from '#lib/components/molecules/PaymentMethodFields.svelte';
	import { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';

	let {
		invoice,
		hint,
		onConfirm,
		onCancel
	}: {
		/**
		One line under the heading that says what a refund means here.
		*/
		hint?: string;
		/**
		The paid Invoice whose covering Payment is being returned.
		*/
		invoice: Invoice;
		onConfirm: (input: RefundPaymentInput) => Promise<void>;
		onCancel: () => void;
	} = $props();

	const isCardPayment = $derived(invoice.activePaymentKind === 'stripe');
	/** What is left to refund on the Payment, as the BFF's refund route
	 * bounds it (Invoice.refundableCents). */
	const remainingCents = $derived(invoice.refundableCents);

	let step = $state<'form' | 'review'>('form');
	let amountDollars = $state('');
	/** The amount in cents as it passed review -- what the review step
	 * shows and what confirm sends, so the two can never disagree. */
	let reviewedCents = $state(0);
	// No method is chosen when the form opens (#1913, ADR-0055): how the
	// money went back is a fact the service does not know.
	let method = $state<PaymentMethod | undefined>();
	let note = $state('');
	// The untargeted summary (#1038) for a refusal naming no field here --
	// a Stripe failure, or more than is left once another Refund landed
	// first; the three below carry one that does.
	let error = $state('');
	let amountError = $state('');
	let methodError = $state('');
	let noteError = $state('');
	let isSubmitting = $state(false);

	const amountFieldId = 'refund-payment-amount';
	const methodName = 'refund-payment-method';
	// The first option's id, as InvoiceSection's Method does: a radio
	// group's refusal belongs to the question, so the summary link lands
	// on the first option whichever one is checked.
	const methodFieldId = radioFieldId(methodName, paymentMethodOptions[0]!.value);
	const noteFieldId = 'refund-payment-note';

	// One GOV.UK error summary for the form (#1913), built from the same
	// strings the fields show, in field order, with the untargeted refusal
	// as its one unlinked entry -- the shape InvoiceSection's
	// paymentFormErrors has.
	const formErrors = $derived<FormError[]>(
		[
			amountError ? { message: amountError, targetId: amountFieldId } : undefined,
			methodError ? { message: methodError, targetId: methodFieldId } : undefined,
			noteError ? { message: noteError, targetId: noteFieldId } : undefined,
			error ? { message: error } : undefined
		].filter((entry) => entry !== undefined)
	);

	function resetErrors() {
		error = '';
		amountError = '';
		methodError = '';
		noteError = '';
	}

	/** The typed amount in cents, or undefined when it is not a positive
	 * number. Rounded, never truncated: 19.99 * 100 is 1998.9999... */
	function amountCents(): number | undefined {
		const dollars = Number(amountDollars);
		if (amountDollars.trim() === '' || !Number.isFinite(dollars) || dollars <= 0) {
			return undefined;
		}
		return Math.round(dollars * 100);
	}

	/** The same checks the BFF makes, each on the field it is about, so a
	 * refusal arrives before she confirms rather than after. */
	function review(event: SubmitEvent) {
		event.preventDefault();
		resetErrors();
		const cents = amountCents();
		if (cents === undefined) {
			amountError = 'Enter an amount to refund greater than $0.00';
			return;
		}
		if (cents > remainingCents) {
			amountError = `Amount to refund must be ${formatAmount(remainingCents)} or less`;
			return;
		}
		if (!isCardPayment && method === undefined) {
			methodError = 'Select how the money was refunded';
			return;
		}
		if (!isCardPayment && method === 'other' && note.trim() === '') {
			noteError = 'Enter a note for "Other"';
			return;
		}
		reviewedCents = cents;
		step = 'review';
	}

	/** Reads a refusal onto the field it names (`amountCents`, `method`,
	 * `note` -- PostRefundPaymentHandler's own details keys), or into the
	 * summary when it names none. */
	function applyRefusal(error_: unknown) {
		resetErrors();
		if (error_ instanceof RefusalError && error_.details) {
			amountError = error_.details.amountCents ?? '';
			methodError = error_.details.method ?? '';
			noteError = error_.details.note ?? '';
			if (amountError || methodError || noteError) {
				step = 'form';
				return;
			}
		}
		error = error_ instanceof TypeError ? CONNECTION_PROBLEM : (error_ instanceof Error ? error_.message : 'We could not refund this payment.');
	}

	async function confirm() {
		isSubmitting = true;
		resetErrors();
		try {
			await onConfirm(
				isCardPayment
					? { amountCents: reviewedCents }
					: // Set: review refuses an empty method before this step.
						{ amountCents: reviewedCents, method: method!, note: note.trim() === '' ? undefined : note.trim() }
			);
		} catch (error_) {
			applyRefusal(error_);
		} finally {
			isSubmitting = false;
		}
	}
</script>

<section aria-label="Refund payment">
	<Heading level={3} text="Refund a payment of {formatAmount(invoice.amountCents)}" />
	{#if hint}
		<Text text={hint} tone="variant" />
	{/if}
	<!-- Above the step switch, as on InvoiceSection's payment form: an
	     untargeted refusal leaves the review step on screen, and it has to
	     show there too. One region for the whole form. -->
	{#if formErrors.length > 0}
		<ErrorSummary errors={formErrors} />
	{/if}
	{#if step === 'form'}
		<StackedForm onSubmit={review}>
			{#if isCardPayment}
				{@render amountField()}
			{:else}
				<PaymentMethodFields
					legend="How was the money refunded?"
					methodName={methodName}
					{method}
					onMethodChange={(value) => (method = value)}
					methodError={methodError || undefined}
					{noteFieldId}
					{note}
					onNoteInput={(value) => (note = value)}
					noteError={noteError || undefined}
					lead={amountField}
				/>
			{/if}
			<FormActions>
				<Button label="Continue" type="submit" />
				<Button label="Cancel" variant="secondary" onClick={onCancel} />
			</FormActions>
		</StackedForm>
	{:else}
		<SummaryList
			rows={isCardPayment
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
		{#if isCardPayment}
			<WarningText message={stripeRefundFeeWarning} />
		{/if}
		<FormActions>
			<Button label="Confirm and refund" onClick={confirm} loading={isSubmitting} />
			<Button label="Change" variant="secondary" onClick={() => (step = 'form')} />
		</FormActions>
	{/if}
</section>

{#snippet amountField()}
	<LabeledField
		id={amountFieldId}
		label="Amount to refund (USD)"
		hint="Up to {formatAmount(remainingCents)} is left to refund on this payment."
		error={amountError || undefined}
		width={10}
	>
		<!-- Money to the cent, the same width and "$" as the Practice rates (#1216). -->
		{#snippet children({ id, describedBy, invalid, width })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				{width}
				prefix="$"
				type="number"
				step={0.01}
				inputmode="decimal"
				value={amountDollars}
				onInput={(value) => (amountDollars = value)}
			/>
		{/snippet}
	</LabeledField>
{/snippet}
