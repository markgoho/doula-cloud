<script lang="ts">
	/**
	 * A Client's Invoices (#81, #271, #3034, #3299): the Contract's price as one
	 * bar, each Invoice as a card that opens to its days and the acts it has now,
	 * and the way to send another. Sending one asks its questions in this
	 * section's place (`SendInvoiceForm`). Recording, refunding and reversing a
	 * Payment open in one Drawer. Every on... prop owns its own API call; this
	 * component reports what was entered and shows whatever error the call throws.
	 *
	 * What stops an Invoice being raised (`raiseBlock`) is said in a Notice where
	 * the button would be, never by a disabled one: whoever just met it, a screen
	 * reader user included, hears why.
	 */
	import { actStatus } from '#lib/actStatus.svelte.js';
	import {
		canBillByWeek,
		raiseBlock,
		cardPaymentsWait,
		contractorInvoicesMessage,
		formatAmount,
		shortAmount,
		raiseInvoiceWords,
		type ContractBilling,
		paymentRecordedMessage,
		reminderOnItsWayMessage,
		invoiceRefundedLine,
		invoiceRefundFacts,
		invoiceSentWords,
		invoiceReminderFacts,
		invoiceStampFacts,
		invoiceRowStatusLabel,
		invoiceRowStatusIcon,
		invoiceRowStatusVariant,
		paymentMethodLabels,
		paymentOnItsWayLine,
		PAYMENT_ON_ITS_WAY_STATUS,
		unbillableContractMessage,
		type BillingMode,
		type ContractorInvoice,
		type Invoice,
		type MedicaidBlock,
		type InvoiceStanding,
		type OwedSummary,
		type PaymentMethod,
		type RecordPaymentInput,
		type RefundPaymentInput
	} from '#lib/invoice.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { tick } from 'svelte';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import type { InvoicePlan, ReminderTiming } from '#lib/invoicePlan.svelte.js';
	import { feeParts, invoiceSteps, remindersAfter } from '#lib/invoiceSteps.js';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import RefundPaymentForm from '#lib/components/organisms/RefundPaymentForm.svelte';
	import ReversePaymentForm from '#lib/components/organisms/ReversePaymentForm.svelte';
	import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { wayTo } from '#lib/components/atoms/Notice.types.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import FeeBar from '#lib/components/molecules/FeeBar.svelte';
	import InvoiceTimeline from '#lib/components/molecules/InvoiceTimeline.svelte';
	import SendInvoiceForm from '#lib/components/organisms/SendInvoiceForm.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import MenuButton from '#lib/components/molecules/MenuButton.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import MedicaidInvoiceBlock from '#lib/components/organisms/MedicaidInvoiceBlock.svelte';
	import { landOnRow } from '#lib/landOnRow.js';
	import Details from '#lib/components/atoms/Details.svelte';
	import InvoiceVisits from '#lib/components/molecules/InvoiceVisits.svelte';
	import { coveredWords, type HoursDays, type InvoiceHours } from '#lib/invoiceHours.js';

	let {
		invoices,
		contractStatus,
		billingMode,
		clientsCanPay,
		createRefusal,
		isOwner,
		isOwnerOrAdmin,
		canReadInvoiceMoney = true,
		isOutOfDate = false,
		contractorInvoices = [],
		billing,
		owed,
		hasUnbilled = true,
		isSoldByTheHour = false,
		asking = $bindable(),
		lastReminders = [],
		practiceTimezone,
		paymentTermsDays,
		engagementKind,
		engagementDueDate,
		clientName = '',
		notEmailed,
		paymentsSettingsHref,
		landOnInvoiceId,
		isRaising = false,
		medicaidBlock,
		onCreate,
		onLoadHours,
		onCreateNotCovered,
		onRecordPayment,
		onRemind,
		onDownloadPdf,
		onSetReminders,
		onVoidInvoice,
		onWriteOffInvoice,
		onReversePayment,
		onRefundPayment
	}: {
		invoices: Invoice[];
		contractStatus: string;
		/** Undefined until the Practice has chosen a rail (#271) -- the
		 * component itself asks then, rather than being told what to ask. */
		billingMode: BillingMode | undefined;
		clientsCanPay: boolean;
		/** Why no Invoice can be raised for this Client at all, such as an
		 * erasure (the BFF's `clientstanding` gate). It stands in place of
		 * the create control and of every other reason it would give. */
		createRefusal?: string;
		isOwner: boolean;
		/** The Practice's own IANA zone (`practices.timezone`, ADR-0036) --
		 * what RecordPaymentForm reads "today" in, so the payment-date field's
		 * default and its future-date ceiling agree with
		 * `PostManualPaymentHandler`'s own guard (#1167, #1280) instead of
		 * UTC's calendar day. The caller fetches it the same way the
		 * timezone settings screen does (`loadPracticeTimezone`). */
		practiceTimezone: string;
		/**
		The Practice's payment terms (#768), one of the due days an Invoice is offered.
		*/
		paymentTermsDays: number;
		/** The Engagement's kind and due date, which decide whether a week
		 * of pregnancy can be offered as the Invoice's due day: only a birth
		 * Engagement that has a due date can (#2828). */
		engagementKind: string;
		engagementDueDate?: string;
		/** The Client's name as the list shows it, for what voiding, writing
		 * off, refunding and reversing mean for her. Empty reads "the Client". */
		clientName?: string;
		/**
		Why no email reaches the Client (`whyNotEmailed`); absent where one does (#4758).
		*/
		notEmailed?: string;
		/** Gates Record payment/Void/Write off/Reverse payment/Refund payment -- ADR-0008's
		 * Contract-money write row, Owner and Admin only. Also who is linked
		 * to Getting paid while Stripe cannot take a card (#2200): its
		 * Connect status read is the same Owner-and-Admin pair. */
		isOwnerOrAdmin: boolean;
		/** False for a contractor Doula (#2002, #2094): ADR-0008 gives her
		 * each Invoice's date and status and never its money, so the
		 * money-bearing `invoices` list is replaced by `contractorInvoices`
		 * and one information line. Raising an Invoice stays hers (ADR-0008's
		 * write table), so the Create Invoice branches below are unchanged. */
		canReadInvoiceMoney?: boolean;
		/** The rows are from before a write whose re-read failed: they are
		 * drawn, and nothing on them can be done a second time. */
		isOutOfDate?: boolean;
		/** A contractor's rows (#2094), as the BFF sends her them: days and
		 * status, no money. Read only when canReadInvoiceMoney is false. */
		contractorInvoices?: ContractorInvoice[];
		/** The Contract's price, what its Invoices have billed and what is
		 * left (#2829). Absent for a contractor Doula, who reads no money,
		 * and while it loads; the amount question is asked only with it. */
		billing?: ContractBilling;
		/** What every open Invoice adds up to, the BFF's sum (#2755). With
		 * `billing`, it is the three figures over the table (#3034); a
		 * reader served neither has no figures and the caller says her count. */
		owed?: OwedSummary;
		/** Whether any of the Contract's price is left to bill, as a
		 * contractor Doula is told it (#2829): a fact, never a figure. Read
		 * only when canReadInvoiceMoney is false. */
		hasUnbilled?: boolean;
		/**
		Whether the Contract is sold by the hour, so an Invoice can fill in from the hours worked (#4285).
		*/
		isSoldByTheHour?: boolean;
		/**
		Which Invoice is being asked about, if any: one for what is left to bill, or one filled in from the hours worked. Bindable, so a demo can draw it open.
		*/
		asking?: 'invoice' | 'hours';
		/**
		The reminders this Practice chose the last time it sent an Invoice (#3299).
		*/
		lastReminders?: readonly ReminderTiming[];
		paymentsSettingsHref: string;
		/** The Invoice a link named (#2240): its row takes focus, once,
		 * when it arrives, so the Invoices list lands on it. */
		landOnInvoiceId?: string;
		/**
		The reader came to raise an Invoice (#4728), so its questions open once, as soon as they can be asked.
		*/
		isRaising?: boolean;
		/**
		A Medicaid Payer on the Engagement (#3478): Create Invoice is replaced by the refusal and, for an Owner or an Admin, the statement that lets one through.
		*/
		medicaidBlock?: MedicaidBlock;
		onCreate: (plan: InvoicePlan) => Promise<void>;
		/**
		Reads the hours worked that no Invoice has billed (#4285).
		*/
		onLoadHours?: (days: HoursDays) => Promise<InvoiceHours>;
		/**
		Raises the Invoice under an Owner's or an Admin's statement of the service Medicaid does not cover (#3478).
		*/
		onCreateNotCovered?: (service: string) => Promise<void>;
		onRecordPayment: (
			invoiceId: string,
			input: { method: PaymentMethod; note?: string; paidOn: string }
		) => Promise<void>;
		/**
		Emails the Client that an Invoice is still to pay (#3299), offered where the BFF would send one.
		*/
		onRemind: (invoiceId: string) => Promise<void>;
		/**
		Downloads an Invoice of any status as a PDF (#3299).
		*/
		onDownloadPdf: (invoice: Invoice) => Promise<void>;
		/**
		Turns an open Invoice's own reminders on and off (#3299).
		*/
		onSetReminders: (invoiceId: string, reminders: ReminderTiming[]) => Promise<void>;
		onVoidInvoice: (invoiceId: string) => Promise<void>;
		onWriteOffInvoice: (invoiceId: string) => Promise<void>;
		onReversePayment: (invoiceId: string, paymentId: string, reason: string) => Promise<void>;
		/**
		Returns money against the Invoice's covering Payment (#1009).
		*/
		onRefundPayment: (invoiceId: string, paymentId: string, input: RefundPaymentInput) => Promise<void>;
	} = $props();

	const isNothingLeftToBill = $derived(canReadInvoiceMoney ? billing?.unbilledCents === 0 : !hasUnbilled);

	function invoiceRowId(invoiceId: string): string {
		return `invoice-row-${invoiceId}`;
	}

	// Once only: invoices is read again after every record, void and
	// reverse, and a later read must not pull focus back to the row.
	let hasLanded = false;
	$effect(() => {
		if (hasLanded || !landOnInvoiceId) {
			return;
		}
		const rows: { id: string }[] = canReadInvoiceMoney ? invoices : contractorInvoices;
		const invoice = rows.find((row) => row.id === landOnInvoiceId);
		if (!invoice) {
			return;
		}
		hasLanded = true;
		landOnRow(invoiceRowId(invoice.id));
	});

	const invoicesActed = actStatus();
	let canceled = $state<typeof asking>();

	function startAsking(what: NonNullable<typeof asking>) {
		invoicesActed.clear();
		canceled = undefined;
		asking = what;
	}

	function cancelAsking() {
		canceled = asking;
		asking = undefined;
	}

	// #2200: what an Owner, an Admin and anyone else can do about it.
	const cardPaymentsWaitWords = $derived(cardPaymentsWait({ isOwner, isOwnerOrAdmin }));

	async function createNotCovered(service: string) {
		await onCreateNotCovered!(service);
		invoicesActed.say(raising.done);
	}

	async function send(plan: InvoicePlan) {
		await onCreate(plan);
		asking = undefined;
		await tick();
		invoicesActed.say(raiseInvoiceWords(who, notEmailed, plan.invoices.length > 1 ? `${plan.invoices.length} Invoices` : undefined).done);
	}

	// The three acts with their own fields open in one dialog (#3034, the
	// dialog rule in DESIGN.md): one at a time, each on the Invoice and
	// Payment it is about. The forms are RecordPaymentForm, RefundPaymentForm
	// and ReversePaymentForm; the first two are shared with a Doula's fee.
	type Act = { kind: 'record' | 'refund' | 'reverse'; invoiceId: string; paymentId?: string };
	const actLabels = { record: 'Record payment', refund: 'Refund payment', reverse: 'Reverse this payment' } as const;
	let act = $state<Act | undefined>();
	const actingInvoice = $derived(invoices.find((invoice) => invoice.id === act?.invoiceId));
	$effect(() => {
		if (act && !actingInvoice) act = undefined;
	});

	function startAct(kind: Act['kind'], invoice: Invoice) {
		invoicesActed.clear();
		act = { kind, invoiceId: invoice.id, paymentId: invoice.activePaymentId };
	}

	async function confirmPayment(input: RecordPaymentInput) {
		// Set: the dialog draws the form only for an Invoice in the list.
		const { amountCents, id } = actingInvoice!;
		await onRecordPayment(id, input);
		writtenId = id;
		act = undefined;
		// Once the dialog has closed and handed focus back to its opener, so
		// the status is where focus ends.
		await tick();
		invoicesActed.say(paymentRecordedMessage(amountCents, input.method, input.paidOn));
	}

	// The Invoice a write went through on. Where the list could not be read
	// again, its card still holds the standing that write changed.
	let writtenId = $state('');
	const isOvertaken = (invoice: Invoice) => isOutOfDate && invoice.id === writtenId;

	async function confirmReversal(reason: string) {
		await onReversePayment(act!.invoiceId, act!.paymentId!, reason);
		writtenId = act!.invoiceId;
		act = undefined;
		await tick();
		invoicesActed.say('Payment reversed.');
	}

	async function confirmRefund(input: RefundPaymentInput) {
		await onRefundPayment(act!.invoiceId, act!.paymentId!, input);
		writtenId = act!.invoiceId;
		act = undefined;
		await tick();
		invoicesActed.say('Payment refunded.');
	}

	// What the Invoice's days don't say.
	function invoiceFacts(invoice: Invoice): RecordFact[] {
		return [
			...invoiceStampFacts(invoice, practiceTimezone),
			...invoiceReminderFacts({ ...invoice, reminded: undefined }, practiceTimezone, canAct),
			...(invoice.hoursCents !== undefined && invoice.hoursCents !== invoice.amountCents
				? [{ label: 'Hours worked', icon: 'clock' as const, value: `Hours came to ${formatAmount(invoice.hoursCents)}` }]
				: []),
			...invoiceRefundFacts(invoice, practiceTimezone, invoiceRefundedLine(invoice)),
			...(invoice.activePaymentNote ? [{ label: 'Note', icon: 'notebook' as const, value: invoice.activePaymentNote }] : [])
		];
	}

	// A reader told no Contract money has no bar, and the screen says how many are open in its place (ADR-0008).
	const fee = $derived(canReadInvoiceMoney && billing !== undefined && owed !== undefined ? { priceCents: billing.priceCents, parts: feeParts(invoices, billing) } : undefined);
	// A payment is due before the one after it, so the cards run in the order they are paid.
	const inDueOrder = $derived(invoices.toSorted((one, other) => one.dueOn.localeCompare(other.dueOn)));
	const today = $derived(dayIn(new Date(), practiceTimezone));

	const createStanding = $derived.by(() => {
		if (isOutOfDate) return 'out-of-date';
		const block = raiseBlock({
			isRefused: Boolean(createRefusal),
			contractStatus,
			isMedicaidBlocked: medicaidBlock?.blocked ?? false,
			isNothingLeftToBill,
			billingMode,
			clientsCanPay
		});
		return block ?? 'ready';
	});
	// One primary in the pane: Record payment on what is owed, else Create Invoice.
	const createVariant = $derived(owed && owed.owedCents > 0 ? 'secondary' : 'primary');

	let hasOpenedToRaise = false;
	$effect(() => {
		if (hasOpenedToRaise || !isRaising || createStanding !== 'ready') return;
		hasOpenedToRaise = true;
		asking = isSoldByTheHour ? 'hours' : 'invoice';
	});

	function contractorFacts(invoice: ContractorInvoice): RecordFact[] {
		return [
			{ label: 'Payment due', icon: 'calendar-blank', value: `Due ${formatCalendarDayNear(invoice.dueOn, practiceTimezone)}`, datetime: invoice.dueOn },
			...(invoice.paidOn
				? [{ label: 'Paid', icon: 'check-circle' as const, value: `Paid ${formatCalendarDayNear(invoice.paidOn, practiceTimezone)}`, datetime: invoice.paidOn }]
				: [])
		];
	}

	function standingWords(invoice: Invoice): string {
		const label = invoiceRowStatusLabel(invoice);
		if (invoice.status === 'paid' && invoice.paidOn && !invoice.paymentProcessing) return `${label} ${formatCalendarDayNear(invoice.paidOn, practiceTimezone)}`;
		const isDueLater = invoice.status === 'open' && invoice.daysOverdue <= 0 && !invoice.paymentProcessing;
		return isDueLater ? `Due ${formatCalendarDayNear(invoice.dueOn, practiceTimezone)}` : label;
	}

	const canAct = $derived(isOwnerOrAdmin && !isOutOfDate);

	// Void and write-off (#271) are not undone, so each asks first in place
	// (#2755, InPlaceConfirm); only one is open at a time.
	type Settling = { kind: 'void' | 'writeOff'; invoiceId: string };
	let settling = $state<Settling | undefined>();
	let settleError = $state('');

	// Money needs a connection (ADR-0059): an act the request never reached says so in the connection's words.
	const refusalWords = (error_: unknown, fallback: string) =>
		error_ instanceof TypeError ? CONNECTION_PROBLEM : (error_ instanceof Error ? error_.message : fallback);

	const who = $derived(clientName.trim() === '' ? 'the Client' : clientName.trim());
	const raising = $derived(raiseInvoiceWords(who, notEmailed));
	const sendWords = $derived(`${raising.verb} ${(canReadInvoiceMoney ? invoices : contractorInvoices).length > 0 ? 'another' : 'an'} Invoice`);

	const planFacts = $derived({
		who,
		timeZone: practiceTimezone,
		termsDays: paymentTermsDays,
		birthDue: canBillByWeek(engagementKind, engagementDueDate) ? engagementDueDate : undefined,
		leftCents: canReadInvoiceMoney ? billing?.unbilledCents : undefined,
		billingMode,
		clientsCanPay,
		isOwner,
		isOwnerOrAdmin,
		paymentsSettingsHref,
		lastReminders,
		isEmailed: notEmailed === undefined,
		loadHours: asking === 'hours' ? onLoadHours : undefined
	});
	const whoFirst = $derived(who.charAt(0).toUpperCase() + who.slice(1));

	let busyId = $state('');
	let actFailure = $state<{ invoiceId: string; message: string } | undefined>();

	async function remind({ id }: Invoice) {
		invoicesActed.clear();
		actFailure = undefined;
		busyId = id;
		try {
			await onRemind(id);
			invoicesActed.say(reminderOnItsWayMessage(who));
		} catch (error_) {
			actFailure = { invoiceId: id, message: refusalWords(error_, "We couldn't send the reminder. Try again.") };
		} finally {
			busyId = '';
		}
	}

	async function downloadPdf(invoice: Invoice) {
		invoicesActed.clear();
		actFailure = undefined;
		busyId = invoice.id;
		try {
			await onDownloadPdf(invoice);
		} catch (error_) {
			actFailure = { invoiceId: invoice.id, message: refusalWords(error_, "We couldn't download the PDF. Try again.") };
		} finally {
			busyId = '';
		}
	}

	async function didTurnReminder(invoice: Invoice, timing: ReminderTiming, isOn: boolean): Promise<boolean> {
		invoicesActed.clear();
		actFailure = undefined;
		busyId = invoice.id;
		try {
			await onSetReminders(invoice.id, remindersAfter(invoice, timing, isOn));
			return true;
		} catch (error_) {
			actFailure = { invoiceId: invoice.id, message: refusalWords(error_, "We couldn't change the reminder. Try again.") };
			return false;
		} finally {
			busyId = '';
		}
	}

	function startSettling(kind: Settling['kind'], invoiceId: string) {
		settleError = '';
		invoicesActed.clear();
		settling = { kind, invoiceId };
	}

	async function cancelSettling() {
		const { invoiceId } = settling!;
		settling = undefined;
		settleError = '';
		await tick();
		document.querySelector<HTMLElement>(`#${CSS.escape(invoiceRowId(invoiceId))} [popovertarget]`)?.focus();
	}

	async function confirmSettling(current: Settling) {
		settleError = '';
		// Set: the confirm is drawn only on an Invoice in the list.
		const settled = invoices.find((invoice) => invoice.id === current.invoiceId)!;
		try {
			await (current.kind === 'void' ? onVoidInvoice : onWriteOffInvoice)(current.invoiceId);
			writtenId = current.invoiceId;
			settling = undefined;
			const amount = formatAmount(settled.amountCents);
			// The confirm and both openers are gone, so the status is where focus ends.
			await tick();
			invoicesActed.say(
				current.kind === 'void'
					? `${settled.reference} is void. The ${amount} is back in Not sent.`
					: `${settled.reference} is written off. The ${amount} stays billed.`
			);
		} catch (error_) {
			settleError = refusalWords(error_, current.kind === 'void' ? "We couldn't void this Invoice. Try again." : "We couldn't write off this Invoice. Try again.");
		}
	}
</script>

<!--
	A contractor's Invoice (#2094) is the Owner's card without the money and
	without the acts. The BFF sends no Invoice number, so the day it was sent
	names it.
-->
{#snippet contractorCard(invoice: ContractorInvoice)}
	{@const sent = `Sent ${formatCalendarDayNear(invoice.raisedOn, practiceTimezone)}`}
	<article class="invoice" aria-label="Invoice, {sent}" id={invoiceRowId(invoice.id)} tabindex="-1">
		<div class="id">
			<span class="reference">{sent}</span>
			<Badge label={invoiceRowStatusLabel(invoice)} variant={invoiceRowStatusVariant(invoice)} icon={invoiceRowStatusIcon(invoice)} />
		</div>
		<RecordFacts facts={contractorFacts(invoice)} isPacked />
		{@render covered(invoice.visits)}
	</article>
{/snippet}

<!--
	One Invoice (#3034): everything about it in its card, and every act on it.
	What may still be done with a Payment is the BFF's answer (refundableCents,
	reversible), asked of the same declarations its refund and reverse routes
	ask, so no act is offered that would only earn a refusal. Void and Write off
	have no fields and so no dialog: each asks in place.
-->
{#snippet invoiceCard(invoice: Invoice)}
	{@const nameId = `invoice-record-${invoice.id}`}
	{@const isOpenToSettle = invoice.status === 'open'}
	{@const canRefund = invoice.activePaymentId !== undefined && invoice.refundableCents > 0}
	{@const canReverse = invoice.activePaymentId !== undefined && invoice.reversible}
	{@const isSettleOffered = isOpenToSettle && !invoice.paymentProcessing}
	{@const hasMenu = canAct && (isSettleOffered || canRefund || canReverse)}
	{@const steps = invoiceSteps(invoice, { timeZone: practiceTimezone, canAct })}
	{@const facts = isOvertaken(invoice) ? [] : invoiceFacts(invoice)}
	<article aria-labelledby={nameId} id={invoiceRowId(invoice.id)} tabindex="-1"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<span class="visually-hidden" id={nameId}>Invoice {invoice.reference}, {formatAmount(invoice.amountCents)}</span>
		<details class="invoice" open={isOpenToSettle || invoice.id === landOnInvoiceId}>
			<summary>
				<span class="amount">{shortAmount(invoice.amountCents)}</span>
				{#if !isOvertaken(invoice)}
					<Badge label={standingWords(invoice)} variant={invoiceRowStatusVariant(invoice)} icon={invoiceRowStatusIcon(invoice)} />
				{/if}
				<span class="reference">{invoice.reference}</span>
			</summary>
			<div class="inside">
				<!-- What was sent stays true; when it is due, paid or refunded may not. -->
				<InvoiceTimeline
					label="{invoice.reference}, day by day"
					steps={isOvertaken(invoice) ? steps.slice(0, 1) : steps}
					{today}
					onTurn={(timing, isOn) => didTurnReminder(invoice, timing, isOn)}
					onRemindNow={() => remind(invoice)}
					isBusy={busyId === invoice.id}
				/>
				{#if actFailure?.invoiceId === invoice.id}<Notice variant="error" message={actFailure.message} />{/if}
				{#if facts.length > 0}<RecordFacts {facts} isPacked />{/if}
				{@render covered(invoice.visits)}
				{#if invoice.paymentProcessing && isOpenToSettle}
					<Text text={isOwnerOrAdmin ? `${PAYMENT_ON_ITS_WAY_STATUS}. ${paymentOnItsWayLine}` : `${PAYMENT_ON_ITS_WAY_STATUS}.`} />
				{/if}
				{#if hasMenu}
					<div class="acts">
						{#if isSettleOffered}
							<Button label="Record payment" describedBy={nameId} onClick={() => startAct('record', invoice)} />
						{/if}
						<MenuButton label="More acts, {invoice.reference}" {visual} iconOnly closesOnButtonPress>
							{#if isSettleOffered}
								<Button label="Void" variant="menu" describedBy={nameId} onClick={() => startSettling('void', invoice.id)} />
								<Button label="Write off" variant="menu" describedBy={nameId} onClick={() => startSettling('writeOff', invoice.id)} />
							{/if}
							{#if canRefund}
								<Button label="Refund payment" variant="menu" describedBy={nameId} onClick={() => startAct('refund', invoice)} />
							{/if}
							{#if canReverse}
								<Button label="Reverse payment" variant="menu" describedBy={nameId} onClick={() => startAct('reverse', invoice)} />
							{/if}
							<Button label="Download PDF" variant="menu" describedBy={nameId} onClick={() => downloadPdf(invoice)} />
						</MenuButton>
					</div>
				{:else}
					<div class="acts">
						<Button label="Download PDF" icon="file-text" variant="secondary" size="sm" describedBy={nameId} loading={busyId === invoice.id} onClick={() => downloadPdf(invoice)} />
					</div>
				{/if}
				{#if hasMenu && settling?.invoiceId === invoice.id}
					{@const amount = formatAmount(invoice.amountCents)}
					{#if settling.kind === 'void'}
						<InPlaceConfirm
							heading="Void {invoice.reference}?"
							consequence="{whoFirst} no longer owes this. The {amount} goes back to Not sent, so you can bill it again. Use this for a bill sent by mistake or for the wrong amount."
							confirmLabel="Void this Invoice"
							onConfirm={() => confirmSettling(settling!)}
							onCancel={cancelSettling}
							error={settleError}
						/>
					{:else}
						<InPlaceConfirm
							heading="Write off {invoice.reference}?"
							consequence="{whoFirst} no longer owes this, and you stop asking for it. The {amount} stays billed: use this when you won't collect it."
							confirmLabel="Write off {amount}"
							onConfirm={() => confirmSettling(settling!)}
							onCancel={cancelSettling}
							error={settleError}
						/>
					{/if}
				{/if}
			</div>
		</details>
	</article>
{/snippet}

{#snippet covered(visits: Invoice['visits'])}
	{#if visits && visits.length > 0}
		<Details summary={coveredWords(visits)}>
			<InvoiceVisits {visits} timeZone={practiceTimezone} />
		</Details>
	{/if}
{/snippet}

{#snippet visual()}
	<Icon name="dots-three" size={24} />
{/snippet}

{#if invoicesActed.message}
	<Notice variant="status" message={invoicesActed.message} isFocusedOnAppear />
{/if}

{#if asking && createStanding === 'ready'}
	<SendInvoiceForm facts={planFacts} verb={raising.verb} emailLine={raising.line} onSend={send} onCancel={cancelAsking} />
{:else}
	<!--
		The price as one bar, then each Invoice as a card in the order they are
		due: its amount and where it stands, and inside, its days and the acts it
		has now. Sending another comes last.
	-->
	<stack-l class="money" space="var(--space-4)">
		{#if fee}<FeeBar {...fee} />{/if}
		{#if (canReadInvoiceMoney ? invoices : contractorInvoices).length === 0}
			<EmptyState message="No Invoices yet." />
		{:else}
			<div class="invoices">
				{#if canReadInvoiceMoney}
					{#each inDueOrder as invoice (invoice.id)}{@render invoiceCard(invoice)}{/each}
				{:else}
					{#each contractorInvoices as invoice (invoice.id)}{@render contractorCard(invoice)}{/each}
				{/if}
			</div>
		{/if}
		{#if !canReadInvoiceMoney}<Text text={contractorInvoicesMessage} />{/if}
		{@render createNotice()}
		{#if createStanding === 'ready'}
			<cluster-l space="var(--space-related)">
				<Button
					label={sendWords}
					icon="paper-plane-tilt"
					variant={createVariant}
					focusOnAppearing={canceled === 'invoice'}
					onClick={() => startAsking('invoice')}
				/>
				{#if isSoldByTheHour}
					<Button label="Bill hours worked" variant="secondary" focusOnAppearing={canceled === 'hours'} onClick={() => startAsking('hours')} />
				{/if}
			</cluster-l>
		{/if}
	</stack-l>
{/if}

<Drawer
	bind:open={() => act !== undefined, () => (act = undefined)}
	heading={act ? actLabels[act.kind] : ''}
	description={act && actingInvoice ? `${actingInvoice.reference}, ${formatAmount(actingInvoice.amountCents)}` : undefined}
	initialFocus="first-field"
>
	{#if act && actingInvoice}
		{#key `${act.kind}-${act.invoiceId}`}
			{#if act.kind === 'record'}
				<RecordPaymentForm
					keeps="record-payment:{actingInvoice.id}"
					label="Record payment"
					amountCents={actingInvoice.amountCents}
					dateLabel="Date received"
					dateMissingMessage="Enter the date the payment was received"
					{practiceTimezone}
					onConfirm={confirmPayment}
					onCancel={() => (act = undefined)}
				/>
			{:else if act.kind === 'reverse'}
				<ReversePaymentForm
					keeps="reverse-payment:{actingInvoice.id}"
					label="Reverse this payment"
					amountCents={actingInvoice.amountCents}
					reasonMissingMessage="Enter a reason for reversing this payment"
					hint="Use this when the money never arrived, like a check that bounced. {whoFirst} owes this Invoice again."
					confirmLabel="Confirm and reverse"
					onConfirm={confirmReversal}
					onCancel={() => (act = undefined)}
				/>
			{:else}
				<RefundPaymentForm
					invoice={actingInvoice}
					hint="The money goes back to {who}. The Invoice stays paid."
					onConfirm={confirmRefund}
					onCancel={() => (act = undefined)}
				/>
			{/if}
		{/key}
	{/if}
</Drawer>

<!-- What is said where Send an Invoice would be. -->
{#snippet createNotice()}
	{#if createStanding === 'refusal'}
		<Notice variant="info" message={createRefusal!} />
	{:else if createStanding === 'unbillable'}
		<Notice variant="info" message={unbillableContractMessage(contractStatus)} />
	{:else if createStanding === 'medicaid'}
		<MedicaidInvoiceBlock block={medicaidBlock!} raiseVerb={raising.verb} emailLine={raising.line} onOverride={createNotCovered} />
	{:else if createStanding === 'cannot-pay'}
		<Notice variant="info" message={cardPaymentsWaitWords.message} link={wayTo(cardPaymentsWaitWords.linkLabel, paymentsSettingsHref)} />
	{/if}
{/snippet}

<style>
	@layer components {
		.money {
			inline-size: fit-content;
			min-inline-size: min(100%, var(--measure));
			max-inline-size: 100%;
		}

		.invoices {
			display: grid;
			gap: var(--space-related);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.invoice {
			padding: var(--space-3) var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		article.invoice {
			display: grid;
			gap: var(--space-3);
			padding-block: var(--space-4);
		}

		article {
			border-radius: var(--radius-card);
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		summary {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
			min-block-size: var(--hit-target-min);
			border-radius: var(--radius-chart);
			list-style: none;
			cursor: pointer;
		}

		summary::-webkit-details-marker {
			display: none;
		}

		summary::after {
			content: '';
			inline-size: var(--space-2);
			block-size: var(--space-2);
			margin-inline-start: auto;
			/* Room for the turned square's corner. */
			margin-inline-end: var(--space-1);
			border: solid var(--color-on-surface-muted);
			border-width: 0 var(--border-active) var(--border-active) 0;
			rotate: 45deg;
		}

		details[open] > summary::after {
			rotate: 225deg;
		}

		summary:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.inside {
			display: grid;
			gap: var(--space-4);
			padding-block-start: var(--space-3);
		}

		.acts {
			display: flex;
			align-items: center;
			gap: var(--space-related);
		}

		details:not([open]) > .inside {
			display: none;
		}

		.id {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
			min-inline-size: 0;
		}

		.id .reference {
			font-weight: var(--font-weight-semibold);
		}

		summary .reference {
			color: var(--color-on-surface-variant);
		}

		.amount {
			font-size: var(--text-subheading-size);
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
			white-space: nowrap;
		}
	}
</style>

