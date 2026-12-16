<script lang="ts">
	/**
	 * The Engagement view's Invoices section (#81, extended by #271): the
	 * list of Invoices billed against the Contract so far, the form that
	 * raises a new one, and -- once one is open -- the two ways an Owner
	 * or Admin settle it without Stripe: recording a Payment that arrived
	 * by check, bank transfer, or cash, or voiding/writing off a by-hand
	 * Invoice that will never be paid. Each of onCreate/onRecordPayment/
	 * onVoidInvoice/onWriteOffInvoice owns its own API call; this
	 * component only reports what was entered and displays whatever error
	 * the call throws.
	 *
	 * An Invoice bills part or all of the Contract (#2829): the form asks the
	 * amount, with what the Contract has not yet billed already in it, and
	 * once every dollar is billed the third figure reads $0.00 and offers no
	 * Create Invoice.
	 *
	 * A reader of Contract money sees three figures first, Owed, Billed and
	 * Left to bill, with Create Invoice in the third, then the table; each
	 * row opens on a press or its caret, an overdue one arrives open, and
	 * Record, Refund and Reverse payment open in one Drawer (#3034).
	 *
	 * Three preconditions gate the Create Invoice form (#270, following
	 * #255's own three-separate-fields rule), each with its own fixer:
	 *
	 * - contractStatus isn't billableContractStatus (#275) -- Staff
	 *   issues a new Contract, or the Client signs the one that exists.
	 *   Applies whichever rail the Practice bills on.
	 * - billingMode is undefined -- #271's "ask once, inline": the very first
	 *   Invoice raise asks which rail this Practice bills on, before either
	 *   check below applies. Since #2106 the question is asked only when the
	 *   first raise is: the section shows its facts and one Create Invoice
	 *   that opens the question, never the question unasked (the record-page
	 *   pattern, govuk-alignment.md, "Sections of a record page").
	 * - On the Stripe rail only, once chosen: !clientsCanPay (a Practice
	 *   Owner has to connect Stripe) or !hasClientEmail (Staff adds an
	 *   email to the Client's record) -- #430's amendment: a by-hand
	 *   Invoice mails nothing, so neither ever blocks that rail.
	 *
	 * Every gate renders Notice's info variant (role="status", a polite
	 * live region), never a disabled form: a Staff member who just hit
	 * one of these, or a screen reader user, hears why billing is
	 * unavailable rather than finding the control silently gone.
	 */
	import {
		billableContractStatus,
		clientHasNoEmailMessage,
		cardPaymentsRefusal,
		cardPaymentsWait,
		contractorInvoicesMessage,
		formatAmount,
		invoiceCreatedMessage,
		type ContractBilling,
		paymentRecordedMessage,
		invoiceRefundedLine,
		invoiceRowStatusLabel,
		invoiceRowStatusIcon,
		invoiceRowStatusVariant,
		calendarDayIn,
		termsDueDay,
		weekOfPregnancyDay,
		MIN_INVOICE_WEEK,
		MAX_INVOICE_WEEK,
		type InvoiceDueChoice,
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
	import { tick } from 'svelte';
	import { formatCalendarDay, formatCalendarDayThisYear } from '#lib/dates.js';
	import { centsToDollars, dollarsToCents } from '#lib/rates.js';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import RefundPaymentForm from '#lib/components/organisms/RefundPaymentForm.svelte';
	import ReversePaymentForm from '#lib/components/organisms/ReversePaymentForm.svelte';
	import { CONNECTION_PROBLEM, RefusalError, type FormError } from '#lib/formErrors.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import MedicaidInvoiceBlock from '#lib/components/organisms/MedicaidInvoiceBlock.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import DataTable, { type DataTableView } from '#lib/components/organisms/DataTable.svelte';
	import { landOnRow } from '#lib/landOnRow.js';

	let {
		invoices,
		contractStatus,
		billingMode,
		clientsCanPay,
		hasClientEmail,
		createRefusal,
		isOwner,
		isOwnerOrAdmin,
		canReadInvoiceMoney = true,
		contractorInvoices = [],
		billing,
		owed,
		hasUnbilled = true,
		isAskingBillingMode = $bindable(false),
		isChangingDefaults = $bindable(false),
		practiceTimezone,
		paymentTermsDays,
		engagementKind,
		engagementDueDate,
		clientName = '',
		paymentsSettingsHref,
		landOnInvoiceId,
		medicaidBlock,
		onCreate,
		onCreateNotCovered,
		onRecordPayment,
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
		hasClientEmail: boolean;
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
		/** The Practice's payment terms (#768): the day Create Invoice's
		 * due question already has chosen (#2828). */
		paymentTermsDays: number;
		/** The Engagement's kind and due date, which decide whether a week
		 * of pregnancy can be offered as the Invoice's due day: only a birth
		 * Engagement that has a due date can (#2828). */
		engagementKind: string;
		engagementDueDate?: string;
		/** The Client's name as the list shows it, for what voiding, writing
		 * off, refunding and reversing mean for her. Empty reads "the Client". */
		clientName?: string;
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
		/** Whether the billing-mode question is open (#2106): it is on the
		 * page only once Create Invoice has asked for it. Bindable, as
		 * OfferSection's isFormOpen, so a demo can draw it open. */
		isAskingBillingMode?: boolean;
		/** Whether Change has opened the amount and due questions under the
		 * line that states them (#2832). Bindable, so a demo can draw it open. */
		isChangingDefaults?: boolean;
		paymentsSettingsHref: string;
		/** The Invoice a link named (#2240): its row takes focus, once,
		 * when it arrives, so the Invoices list lands on it. */
		landOnInvoiceId?: string;
		/**
		A Medicaid Payer on the Engagement (#3478): Create Invoice is replaced by the refusal and, for an Owner, the statement that lets one through.
		*/
		medicaidBlock?: MedicaidBlock;
		onCreate: (billingMode?: BillingMode, due?: InvoiceDueChoice, amountCents?: number) => Promise<void>;
		/**
		Raises the Invoice under an Owner's statement of the service Medicaid does not cover (#3478).
		*/
		onCreateNotCovered?: (service: string) => Promise<void>;
		onRecordPayment: (
			invoiceId: string,
			input: { method: PaymentMethod; note?: string; paidOn: string }
		) => Promise<void>;
		onVoidInvoice: (invoiceId: string) => Promise<void>;
		onWriteOffInvoice: (invoiceId: string) => Promise<void>;
		onReversePayment: (invoiceId: string, paymentId: string, reason: string) => Promise<void>;
		/**
		Returns money against the Invoice's covering Payment (#1009).
		*/
		onRefundPayment: (invoiceId: string, paymentId: string, input: RefundPaymentInput) => Promise<void>;
	} = $props();

	const isBillable = $derived(contractStatus === billableContractStatus);
	const isNothingLeftToBill = $derived(canReadInvoiceMoney ? billing?.unbilledCents === 0 : !hasUnbilled);

	function invoiceRowId(invoice: { id: string }, view: DataTableView): string {
		return `invoice-row-${view}-${invoice.id}`;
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
		const views: DataTableView[] = ['table', 'record'];
		landOnRow(views.map((view) => invoiceRowId(invoice, view)));
	});

	// No option is selected when the question opens (#1590): a default
	// carries authority, and a Staff member who presses the button without
	// reading would otherwise set the Practice's billing mode unchosen.
	let chosenBillingMode = $state<BillingMode | undefined>();
	// billingModeError is the billing-mode question's own error, from the
	// empty-submit check or a BFF refusal naming `billingMode` (#1775).
	// createError is the untargeted summary fallback: a refusal that names
	// no field on screen, such as Stripe not connected. It is a whole
	// FormError so that the one this form composes itself can carry the
	// link to its fix (#2200).
	let billingModeError = $state('');
	let isCreating = $state(false);
	let createError = $state<FormError | undefined>();
	// Set once a create works (#2002); cleared when the next one starts.
	let hasCreated = $state(false);
	// What the last Confirm and record wrote (#2241); cleared when another
	// act on the section starts, so one status line stands at a time.
	let paymentRecorded = $state('');
	function openBillingModeQuestion() {
		hasCreated = false;
		paymentRecorded = '';
		isAskingBillingMode = true;
	}

	function closeBillingModeQuestion() {
		isAskingBillingMode = false;
		chosenBillingMode = undefined;
		billingModeError = '';
		createError = undefined;
		resetDefaults();
	}

	// #2829: how much of the Contract this Invoice bills. What the Contract
	// has not yet billed is in the field until a person types over it, so
	// a press that never reads the question bills what it billed before
	// this question was asked (the whole price, on a first Invoice).
	let typedAmount = $state<string | undefined>();
	let amountError = $state('');
	const amountFieldId = 'invoice-amount';
	const unbilledCents = $derived(billing!.unbilledCents);
	const amountDollars = $derived(typedAmount ?? centsToDollars(unbilledCents));
	const isAskingAmount = $derived(canReadInvoiceMoney && billing !== undefined);

	function resetAmountQuestion() {
		typedAmount = undefined;
		amountError = '';
	}

	function resetDefaults() {
		isChangingDefaults = false;
		resetAmountQuestion();
		resetDueQuestion();
	}

	function toggleDefaults() {
		if (isChangingDefaults) {
			resetDefaults();
		} else {
			isChangingDefaults = true;
		}
	}

	/** The cents the form's amount names, or `undefined` for a contractor,
	 * who is not asked and bills what is left. Sets the field's refusal and
	 * returns `false` when the answer cannot be used. */
	function readAmount(): { ok: true; cents?: number } | { ok: false } {
		if (!isAskingAmount) {
			return { ok: true };
		}
		const cents = dollarsToCents(amountDollars);
		if (cents === undefined) {
			amountError = 'Enter an amount to bill greater than $0.00';
			return { ok: false };
		}
		if (cents > unbilledCents) {
			amountError = `Amount to bill must be ${formatAmount(unbilledCents)} or less`;
			return { ok: false };
		}
		return { ok: true, cents };
	}

	// #2828: when the Invoice is due. The Practice's payment terms are
	// chosen when the form opens, a recorded departure from "nothing
	// pre-filled" (ADR-0038's 2026-11-10 amendment, govuk-alignment.md): it
	// is the answer every Invoice has had, so a press that never reads the
	// question raises exactly what it raised before.
	type DueWay = 'terms' | 'date' | 'week';
	let dueWay = $state<DueWay>('terms');
	let dueDate = $state('');
	let dueWeek = $state('');
	let dueDateError = $state('');
	let dueWeekError = $state('');

	function resetDueQuestion() {
		dueWay = 'terms';
		dueDate = '';
		dueWeek = '';
		dueDateError = '';
		dueWeekError = '';
	}

	const dueWayName = 'invoice-due-way';
	const dueDateFieldId = 'invoice-due-date';
	const dueWeekFieldId = 'invoice-due-week';
	const canOfferWeek = $derived(engagementKind === 'birth' && !!engagementDueDate);
	// Read once when the form is drawn: the terms' day is today's date
	// plus the terms, and a form left open across midnight is refused by
	// the BFF, not silently moved.
	const termsDay = $derived(termsDueDay(practiceTimezone, new Date(), paymentTermsDays));
	const todayDay = $derived(calendarDayIn(practiceTimezone, new Date()));
	const chosenWeek = $derived.by(() => {
		const week = Number(dueWeek);
		const isUsable = dueWeek.trim() !== '' && Number.isSafeInteger(week) && week >= MIN_INVOICE_WEEK && week <= MAX_INVOICE_WEEK;
		return isUsable ? week : undefined;
	});
	const weekDay = $derived(
		chosenWeek !== undefined && !!engagementDueDate
			? weekOfPregnancyDay(engagementDueDate, chosenWeek)
			: undefined
	);
	const weekHint = $derived.by(() => {
		if (weekDay !== undefined) {
			return `Week ${chosenWeek} is ${formatCalendarDay(weekDay)}.`;
		}
		return `Week 40 is the due date, ${formatCalendarDay(engagementDueDate!)}.`;
	});
	const defaultsRows = $derived([
		{
			label: isAskingAmount ? 'Amount and due day' : 'Due day',
			value: isAskingAmount
				? `${formatAmount(unbilledCents)}, due ${formatCalendarDay(termsDay)}`
				: `Due ${formatCalendarDay(termsDay)}`,
			changes: isAskingAmount ? 'the amount and the due day' : 'the due day',
			isDetailShown: isChangingDefaults
		}
	]);
	const dueOptions = $derived([
		{
			value: 'terms' as const,
			label: "After this Practice's payment terms.",
			description: `${paymentTermsDays} ${paymentTermsDays === 1 ? 'day' : 'days'} from today: ${formatCalendarDay(termsDay)}.`
		},
		{ value: 'date' as const, label: 'On a date.', conditional: dueDateField },
		...(canOfferWeek
			? [{ value: 'week' as const, label: 'At a week of pregnancy.', conditional: dueWeekField }]
			: [])
	]);

	/** The due day the form's answer names, for onCreate; `undefined` for
	 * the terms, which the BFF counts itself. Sets the field's refusal and
	 * returns `false` when the answer cannot be used. */
	function readDueChoice(): { ok: true; due?: InvoiceDueChoice } | { ok: false } {
		if (dueWay === 'date') {
			if (dueDate.trim() === '') {
				dueDateError = 'Enter the day this Invoice is due';
				return { ok: false };
			}
			if (dueDate < todayDay) {
				dueDateError = 'The due day cannot be before today';
				return { ok: false };
			}
			return { ok: true, due: { dueOn: dueDate } };
		}
		if (dueWay === 'week') {
			if (chosenWeek === undefined || weekDay === undefined) {
				dueWeekError = `Enter a week of pregnancy from ${MIN_INVOICE_WEEK} to ${MAX_INVOICE_WEEK}`;
				return { ok: false };
			}
			if (weekDay < todayDay) {
				dueWeekError = `Week ${chosenWeek} is before today. Enter a later week or choose a date`;
				return { ok: false };
			}
			return { ok: true, due: { gestationalWeek: chosenWeek } };
		}
		return { ok: true };
	}

	const billingModeName = 'invoice-billing-mode';
	// The first option's id, as the payment form's Method does: the summary
	// link lands on the first option, whichever one is checked.
	const billingModeFieldId = radioFieldId(billingModeName, 'stripe');
	// One list for both Create Invoice forms (#1775), the same shape as
	// RecordPaymentForm's own list, so a refusal is one ErrorSummary and never
	// a second, bare alert line beside it.
	const createFormErrors = $derived<FormError[]>(
		[
			billingModeError ? { message: billingModeError, targetId: billingModeFieldId } : undefined,
			amountError ? { message: amountError, targetId: amountFieldId } : undefined,
			dueDateError ? { message: dueDateError, targetId: dueDateFieldId } : undefined,
			dueWeekError ? { message: dueWeekError, targetId: dueWeekFieldId } : undefined,
			createError
		].filter((entry) => entry !== undefined)
	);

	/** Reads a caught Create Invoice refusal into the form's error state,
	 * as applyPaymentRefusal does below. A `details.billingMode` is read
	 * onto the question only while the question is on screen (a
	 * field-level error is only wired into a field that is there); any
	 * other refusal is the untargeted summary entry. */
	function applyCreateRefusal(error_: unknown) {
		if (billingMode === undefined && error_ instanceof RefusalError && error_.details?.billingMode) {
			billingModeError = error_.details.billingMode;
			return;
		}
		if (error_ instanceof RefusalError && error_.details?.amountCents) {
			isChangingDefaults = true;
			amountError = error_.details.amountCents;
			return;
		}
		if (error_ instanceof RefusalError && (error_.details?.dueOn || error_.details?.gestationalWeek)) {
			const refused = error_.details.dueOn ?? error_.details.gestationalWeek!;
			isChangingDefaults = true;
			if (dueWay === 'week') {
				dueWeekError = refused;
			} else {
				dueDateError = refused;
			}
			return;
		}
		createError = { message: refusalWords(error_, 'We could not create the Invoice.') };
	}

	// #2200: what an Owner, an Admin and anyone else can do about it.
	const cardPaymentsWaitWords = $derived(cardPaymentsWait({ isOwner, isOwnerOrAdmin }));

	const billingModeOptions = $derived([
		{
			value: 'stripe' as const,
			label: 'Card or bank, through Stripe.',
			description: clientsCanPay
				? 'DoulaCloud sends the bill and the Client pays by card or bank account.'
				: `DoulaCloud sends the bill and the Client pays by card or bank account. ${isOwner ? 'Connect Stripe first, on Getting paid.' : 'A Practice Owner must connect Stripe first.'}`
		},
		{
			value: 'by_hand' as const,
			label: 'By hand.',
			description: 'This Practice sends the bill and collects the payment itself. You record each payment here.'
		}
	]);

	async function handleCreate(event: SubmitEvent) {
		event.preventDefault();
		createError = undefined;
		billingModeError = '';
		amountError = '';
		dueDateError = '';
		dueWeekError = '';
		hasCreated = false;
		paymentRecorded = '';

		if (billingMode === undefined && chosenBillingMode === undefined) {
			billingModeError = 'Select how this Practice bills Clients';
		}
		const amount = isChangingDefaults ? readAmount() : { ok: true as const };
		const dueChoice = readDueChoice();
		if (billingModeError || !amount.ok || !dueChoice.ok) {
			return;
		}

		// #2200: the BFF refuses a card Invoice until Stripe can take one,
		// and this form already knows that from the standing fact, so it
		// says so itself, links to the fix where the reader can open it,
		// and sends nothing.
		if (billingMode === undefined && chosenBillingMode === 'stripe' && !clientsCanPay) {
			createError = {
				message: cardPaymentsRefusal({ isOwner, isOwnerOrAdmin }),
				...(isOwnerOrAdmin && { href: paymentsSettingsHref })
			};
			return;
		}

		isCreating = true;
		try {
			await onCreate(billingMode === undefined ? chosenBillingMode : undefined, dueChoice.due, amount.cents);
			isAskingBillingMode = false;
			resetDefaults();
			hasCreated = true;
		} catch (error_) {
			applyCreateRefusal(error_);
		} finally {
			isCreating = false;
		}
	}

	// The three acts with their own fields open in one dialog (#3034, the
	// dialog rule in DESIGN.md): one at a time, each on the Invoice and
	// Payment it is about. The forms are RecordPaymentForm, RefundPaymentForm
	// and ReversePaymentForm; the first two are shared with a Doula's fee.
	type Act = { kind: 'record' | 'refund' | 'reverse'; invoiceId: string; paymentId?: string };
	const actLabels = { record: 'Record a payment', refund: 'Refund payment', reverse: 'Reverse this payment' } as const;
	let act = $state<Act | undefined>();
	const actingInvoice = $derived(invoices.find((invoice) => invoice.id === act?.invoiceId));

	function startAct(kind: Act['kind'], invoice: Invoice) {
		paymentRecorded = '';
		act = { kind, invoiceId: invoice.id, paymentId: invoice.activePaymentId };
	}

	async function confirmPayment(input: RecordPaymentInput) {
		// Set: the dialog draws the form only for an Invoice in the list.
		const { amountCents, id } = actingInvoice!;
		await onRecordPayment(id, input);
		act = undefined;
		hasCreated = false;
		// Once the dialog has closed and handed focus back to its opener, so
		// the status is where focus ends.
		await tick();
		paymentRecorded = paymentRecordedMessage(amountCents, input.method, input.paidOn);
	}

	async function confirmReversal(reason: string) {
		await onReversePayment(act!.invoiceId, act!.paymentId!, reason);
		act = undefined;
	}

	async function confirmRefund(input: RefundPaymentInput) {
		await onRefundPayment(act!.invoiceId, act!.paymentId!, input);
		act = undefined;
	}

	// A row opens on a press of the row or of its caret (#3034), and an
	// overdue Invoice arrives open: the act it most needs is the first thing
	// under it. What a person closed stays closed; the arrival is only a
	// default, drawn as an opened row is, with nothing said about it.
	let openedIds = $state<string[]>([]);
	let closedIds = $state<string[]>([]);

	function isRowOpen(invoice: Invoice): boolean {
		if (openedIds.includes(invoice.id)) return true;
		return invoice.status === 'open' && invoice.daysOverdue > 0 && !closedIds.includes(invoice.id);
	}

	function toggleRow(invoice: Invoice) {
		if (isRowOpen(invoice)) {
			openedIds = openedIds.filter((id) => id !== invoice.id);
			closedIds = [...closedIds, invoice.id];
		} else {
			closedIds = closedIds.filter((id) => id !== invoice.id);
			openedIds = [...openedIds, invoice.id];
		}
	}

	function paidWith(invoice: Invoice): string {
		if (invoice.activePaymentKind === 'stripe') return 'Card';
		return invoice.activePaymentMethod ? paymentMethodLabels[invoice.activePaymentMethod] : '';
	}

	/*
	 * The Invoices as a table (#2059, #2146, #3034): the Invoice's own number
	 * first, since it titles each Invoice's card at a narrow width and is what
	 * a check "for invoice ___" is matched against, then when it falls due,
	 * the amount, the status as a Badge alone, the day it was paid and how.
	 * Nothing else is a column: when it was sent and the recorder's note are in
	 * the opened row, so a cell never wraps. A Paid Invoice stays Paid after a
	 * Refund, as Stripe's own does (#1009), and its status says how much went
	 * back (#3443). A blank cell is left out of a card.
	 */
	const invoiceColumns = $derived([
		{ label: 'Invoice', accessor: (invoice: Invoice) => invoice.reference },
		{
			label: 'Due',
			accessor: (invoice: Invoice) => formatCalendarDayThisYear(invoice.dueOn, practiceTimezone),
			recordLabel: 'Due'
		},
		{ label: 'Amount', accessor: (invoice: Invoice) => formatAmount(invoice.amountCents), numeric: true },
		{
			label: 'Status',
			accessor: (invoice: Invoice) => [invoiceRowStatusLabel(invoice), invoiceRefundedLine(invoice)].filter(Boolean).join(', '),
			content: invoiceStatus,
			besideTitle: true
		},
		{
			label: 'Paid',
			accessor: (invoice: Invoice) => (invoice.paidOn ? formatCalendarDayThisYear(invoice.paidOn, practiceTimezone) : ''),
			recordLabel: 'Paid'
		},
		{ label: 'Method', accessor: (invoice: Invoice) => paidWith(invoice) }
	]);

	function detailRows(invoice: Invoice) {
		return [
			{ label: 'Sent', value: formatCalendarDayThisYear(invoice.raisedOn, practiceTimezone) },
			...(invoice.refundedCents > 0 ? [{ label: 'Refunded', value: formatAmount(invoice.refundedCents) }] : []),
			...(invoice.activePaymentNote ? [{ label: 'Note', value: invoice.activePaymentNote }] : [])
		];
	}

	// The three figures over the table (#3034): what is owed, what the
	// Contract has billed and what it has not. A reader served no Contract
	// money has none, and the screen says her count in their place (ADR-0008).
	const hasFigures = $derived(canReadInvoiceMoney && billing !== undefined && owed !== undefined);
	// What stands in the Left to bill cell's place. A reason Create Invoice
	// cannot be raised is a Notice and takes the pane's width, so it is drawn
	// under the figures and never inside the cell's narrow column.
	const createStanding = $derived.by(() => {
		if (createRefusal) return 'refusal';
		if (!isBillable) return 'unbillable';
		if (medicaidBlock?.blocked) return 'medicaid';
		if (isNothingLeftToBill) return 'nothing';
		if (billingMode === undefined) return isAskingBillingMode ? 'ask' : 'ask-button';
		if (billingMode === 'stripe' && !clientsCanPay) return 'cannot-pay';
		if (billingMode === 'stripe' && !hasClientEmail) return 'no-email';
		return 'form';
	});
	// One primary in the pane: Record payment on what is owed, else Create Invoice.
	const createVariant = $derived(owed && owed.owedCents > 0 ? 'secondary' : 'primary');
	const figures = $derived<RecordFact[]>([
		{ label: 'Owed', rich: owedFigure },
		{ label: 'Billed', rich: billedFigure },
		{ label: 'Left to bill', rich: unbilledFigure, isGrowing: true }
	]);

	const createFormId = 'invoice-create-form';
	const changeLabel = $derived(isAskingAmount ? 'Change when this Invoice is due and how much it bills' : 'Change when this Invoice is due');
	let isChangeCanceled = $state(false);

	function cancelChange() {
		resetDefaults();
		isChangeCanceled = true;
	}

	function toggleChange() {
		isChangeCanceled = false;
		toggleDefaults();
	}

	function handleChangeKeydown(event: KeyboardEvent) {
		if (!isChangingDefaults || event.key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		cancelChange();
	}

	/*
	 * A contractor's Invoices (#2094): the day each was raised first, since
	 * it titles each card at a narrow width and is what she checks before
	 * she raises another, then where it stands, when it is due and when it
	 * was paid. No column holds money, because her rows hold none.
	 */
	const contractorInvoiceColumns = $derived([
		{
			label: 'Sent',
			accessor: (invoice: ContractorInvoice) => formatCalendarDayThisYear(invoice.raisedOn, practiceTimezone),
			content: contractorSent
		},
		{
			label: 'Due',
			accessor: (invoice: ContractorInvoice) => formatCalendarDayThisYear(invoice.dueOn, practiceTimezone),
			recordLabel: 'Due'
		},
		{
			label: 'Status',
			accessor: (invoice: ContractorInvoice) => invoiceRowStatusLabel(invoice),
			content: invoiceStatus,
			besideTitle: true
		},
		{
			label: 'Paid',
			accessor: (invoice: ContractorInvoice) =>
				invoice.paidOn ? formatCalendarDayThisYear(invoice.paidOn, practiceTimezone) : '',
			recordLabel: 'Paid'
		}
	]);

	// Void and write-off (#271) are not undone, so each asks first in place
	// (#2755, InPlaceConfirm); only one is open at a time.
	type Settling = { kind: 'void' | 'writeOff'; invoiceId: string };
	let settling = $state<Settling | undefined>();
	// What was just canceled, so its opener takes focus back when it reappears.
	let canceledSettling = $state<Settling | undefined>();
	let settleError = $state('');

	// Money needs a connection (ADR-0059): an act the request never reached says so in the connection's words.
	const refusalWords = (error_: unknown, fallback: string) =>
		error_ instanceof TypeError ? CONNECTION_PROBLEM : (error_ instanceof Error ? error_.message : fallback);

	const who = $derived(clientName.trim() === '' ? 'the Client' : clientName.trim());
	const whoFirst = $derived(who.charAt(0).toUpperCase() + who.slice(1));

	function startSettling(kind: Settling['kind'], invoiceId: string) {
		canceledSettling = undefined;
		settleError = '';
		paymentRecorded = '';
		settling = { kind, invoiceId };
	}

	function cancelSettling() {
		canceledSettling = settling;
		settling = undefined;
		settleError = '';
	}

	async function confirmSettling(current: Settling) {
		settleError = '';
		// Set: the confirm is drawn only on an Invoice in the list.
		const settled = invoices.find((invoice) => invoice.id === current.invoiceId)!;
		try {
			await (current.kind === 'void' ? onVoidInvoice : onWriteOffInvoice)(current.invoiceId);
			settling = undefined;
			hasCreated = false;
			const amount = formatAmount(settled.amountCents);
			// The confirm and both openers are gone, so the status is where focus ends.
			await tick();
			paymentRecorded =
				current.kind === 'void'
					? `${settled.reference} is void. The ${amount} is back in Left to bill.`
					: `${settled.reference} is written off. The ${amount} stays billed.`;
		} catch (error_) {
			settleError = refusalWords(error_, current.kind === 'void' ? 'We could not void this Invoice.' : 'We could not write off this Invoice.');
		}
	}

	const isCanceled = (kind: Settling['kind'], invoice: Invoice) =>
		canceledSettling?.kind === kind && canceledSettling.invoiceId === invoice.id;
</script>

<!--
	One Badge for both row shapes (#2122): an Owner's, an Admin's or an
	employee Doula's Invoice and a contractor's read the same status,
	Overdue included, from the BFF's one count.
-->
{#snippet invoiceStatus(invoice: InvoiceStanding & { refundedCents?: number })}
	{@const refunded = invoiceRefundedLine(invoice)}
	{#if refunded}
		<stack-l space="var(--space-1)">
			<Badge label={invoiceRowStatusLabel(invoice)} variant={invoiceRowStatusVariant(invoice)} icon={invoiceRowStatusIcon(invoice)} />
			<span class="under">{refunded}</span>
		</stack-l>
	{:else}
		<Badge label={invoiceRowStatusLabel(invoice)} variant={invoiceRowStatusVariant(invoice)} icon={invoiceRowStatusIcon(invoice)} />
	{/if}
{/snippet}

<!--
	A contractor's row has no Invoice number to title it (the BFF sends her
	none), so the day it was sent does, and says so on a card.
-->
{#snippet contractorSent(invoice: ContractorInvoice, view: DataTableView)}
	{view === 'record' ? 'Sent ' : ''}{formatCalendarDayThisYear(invoice.raisedOn, practiceTimezone)}
{/snippet}

<!--
	The row's one control (#3034): a caret that says whether its row is open.
	DataTable draws this into both of its trees, so the name span's id
	carries the view (#666). It reads the same word on every row, so it is
	described by the Invoice it opens.
-->
{#snippet invoiceToggle(invoice: Invoice, view: DataTableView)}
	{@const nameId = `invoice-${view}-${invoice.id}`}
	<span class="visually-hidden" id={nameId}>Invoice {invoice.reference}, {formatAmount(invoice.amountCents)}</span>
	<Button
		label="Details"
		icon={isRowOpen(invoice) ? 'caret-up' : 'caret-down'}
		iconOnly
		variant="bare"
		size="lg"
		describedBy={nameId}
		expanded={isRowOpen(invoice)}
		onClick={() => toggleRow(invoice)}
	/>
{/snippet}

<!--
	What an opened row holds (#3034): what the table left out, then every act
	on the Invoice. What may still be done with a Payment is the BFF's answer
	(refundableCents, reversible), asked of the same declarations its refund
	and reverse routes ask, so no button is offered that would only earn a
	refusal. Void and Write off have no fields and so no dialog.
-->
{#snippet invoiceDetail(invoice: Invoice, view: DataTableView)}
	{@const nameId = `invoice-${view}-${invoice.id}`}
	{@const isOpenToSettle = invoice.status === 'open'}
	{@const canRefund = invoice.activePaymentId !== undefined && invoice.refundableCents > 0}
	{@const canReverse = invoice.activePaymentId !== undefined && invoice.reversible}
	{@const hasActs = isOwnerOrAdmin && (isOpenToSettle || canRefund || canReverse)}
	{@const isSettleOffered = isOpenToSettle && !invoice.paymentProcessing}
	{@const isSettling = settling?.invoiceId === invoice.id}
	<stack-l space="var(--space-related)">
		<SummaryList rows={detailRows(invoice)} />
		{#if invoice.paymentProcessing && isOpenToSettle}
			<Text text={isOwnerOrAdmin ? `${PAYMENT_ON_ITS_WAY_STATUS}. ${paymentOnItsWayLine}` : `${PAYMENT_ON_ITS_WAY_STATUS}.`} />
		{/if}
		{#if hasActs}
			{#if canRefund && canReverse}
				<Text
					text="Refund if you are giving the money back. Reverse if it never arrived, like a check that bounced."
					tone="variant"
				/>
			{/if}
			<cluster-l space="var(--space-related)">
				{#if isOpenToSettle && !invoice.paymentProcessing}
					<Button label="Record payment" describedBy={nameId} onClick={() => startAct('record', invoice)} />
				{/if}
				{#if isSettleOffered && !isSettling}
					<Button
						label="Void"
						variant="secondary"
						describedBy={nameId}
						focusOnAppearing={isCanceled('void', invoice)}
						onClick={() => startSettling('void', invoice.id)}
					/>
					<Button
						label="Write off"
						variant="secondary"
						describedBy={nameId}
						focusOnAppearing={isCanceled('writeOff', invoice)}
						onClick={() => startSettling('writeOff', invoice.id)}
					/>
				{/if}
				{#if canRefund}
					<Button label="Refund payment" variant="secondary" describedBy={nameId} onClick={() => startAct('refund', invoice)} />
				{/if}
				{#if canReverse}
					<Button label="Reverse payment" variant="secondary" describedBy={nameId} onClick={() => startAct('reverse', invoice)} />
				{/if}
			</cluster-l>
			{#if isSettleOffered && !isSettling}
				<Text text="Void: it was a mistake. {who} owes nothing on it, and the amount goes back to Left to bill." tone="variant" />
				<Text text="Write off: you will not collect it. {who} owes nothing on it, and it stays billed." tone="variant" />
			{/if}
			{#if settling && isSettling}
				{@const amount = formatAmount(invoice.amountCents)}
				{#if settling.kind === 'void'}
					<InPlaceConfirm
						heading="Void {invoice.reference}?"
						consequence="{whoFirst} no longer owes this. The {amount} goes back to Left to bill, so you can bill it again. Use this for a bill sent by mistake or for the wrong amount."
						confirmLabel="Void this Invoice"
						onConfirm={() => confirmSettling(settling!)}
						onCancel={cancelSettling}
						error={settleError}
					/>
				{:else}
					<InPlaceConfirm
						heading="Write off {invoice.reference}?"
						consequence="{whoFirst} no longer owes this, and you stop asking for it. The {amount} stays billed: use this when you will not collect it."
						confirmLabel="Write off {amount}"
						onConfirm={() => confirmSettling(settling!)}
						onCancel={cancelSettling}
						error={settleError}
					/>
				{/if}
			{/if}
		{/if}
	</stack-l>
{/snippet}

{#if hasCreated}
	<Notice variant="status" message={invoiceCreatedMessage} isFocusedOnAppear />
{/if}

{#if paymentRecorded}
	<Notice variant="status" message={paymentRecorded} isFocusedOnAppear />
{/if}

{#if !canReadInvoiceMoney}
	<!--
		#2094: her rows, dates and status only, so she can see what has
		already been billed before she raises another. No row actions: every
		act on an Invoice is an Owner's or an Admin's.
	-->
	<DataTable
		columns={contractorInvoiceColumns}
		columnWidths="one-line"
		recordLayout="compact"
		rows={contractorInvoices}
		rowId={invoiceRowId}
		emptyMessage="No Invoices yet."
	/>
	<Text text={contractorInvoicesMessage} />
{:else}
	<!--
		#3034: the three figures, then one row per Invoice, its status a Badge
		and the row's caret its one control. A press on the row, or on the
		caret, opens it on a tinted ground with everything else about the
		Invoice and every act on it. At a narrow width DataTable draws each
		Invoice as a card with the caret at its foot.
	-->
	<stack-l class="money" space="var(--space-4)">
		{#if hasFigures}
			<RecordFacts facts={figures} />
			{@render createNotice()}
			{@render createForm()}
		{/if}
		<DataTable
			columns={invoiceColumns}
			columnWidths="one-line"
			recordLayout="compact"
			isFilling
			rows={invoices}
			rowId={invoiceRowId}
			rowActions={{ label: 'Details', content: invoiceToggle, isAtEnd: true }}
			rowDetail={{ isOpen: isRowOpen, content: invoiceDetail, onToggle: toggleRow, isTinted: true }}
			emptyMessage="No Invoices yet."
		/>
	</stack-l>
{/if}

{#if !hasFigures}
	{@render createNotice()}
	{@render createAction()}
	{@render createForm()}
{/if}

<Drawer
	bind:open={() => act !== undefined, () => (act = undefined)}
	heading={act ? actLabels[act.kind] : ''}
	initialFocus="first-field"
>
	{#if act && actingInvoice}
		{#key `${act.kind}-${act.invoiceId}`}
			{#if act.kind === 'record'}
				<RecordPaymentForm
					label="Record a payment"
					heading="Record a payment of {formatAmount(actingInvoice.amountCents)}"
					amountCents={actingInvoice.amountCents}
					dateLabel="Date received"
					dateMissingMessage="Enter the date the payment was received"
					{practiceTimezone}
					onConfirm={confirmPayment}
					onCancel={() => (act = undefined)}
				/>
			{:else if act.kind === 'reverse'}
				<ReversePaymentForm
					label="Reverse this payment"
					heading="Reverse a payment of {formatAmount(actingInvoice.amountCents)}"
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

{#snippet dueDateField()}
	<LabeledField id={dueDateFieldId} label="Due on" error={dueDateError || undefined}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="date" value={dueDate} onInput={(value) => (dueDate = value)} required />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet dueWeekField()}
	<LabeledField
		id={dueWeekFieldId}
		label="Week of pregnancy"
		hint={weekHint}
		error={dueWeekError || undefined}
		width={2}
	>
		{#snippet children({ id, describedBy, invalid, width })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				{width}
				type="number"
				min={MIN_INVOICE_WEEK}
				value={dueWeek}
				onInput={(value) => (dueWeek = value)}
				required
			/>
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet amountQuestion()}
	{#if isAskingAmount}
		<LabeledField
			id={amountFieldId}
			label="Amount to bill (USD)"
			hint="Up to {formatAmount(unbilledCents)} is left to bill on this Contract."
			error={amountError || undefined}
			width={10}
		>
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
					onInput={(value) => (typedAmount = value)}
				/>
			{/snippet}
		</LabeledField>
	{/if}
{/snippet}

{#snippet invoiceDefaults()}
	<SummaryList rows={defaultsRows}>
		{#snippet action(row, describedBy)}
			<Button label="Change" variant="link" expanded={row.isDetailShown} {describedBy} onClick={toggleDefaults} />
		{/snippet}
		{#snippet detail()}
			{@render amountQuestion()}
			{@render dueQuestion()}
		{/snippet}
	</SummaryList>
{/snippet}

{#snippet dueQuestion()}
	<RadioGroup
		legend="When is this Invoice due?"
		name={dueWayName}
		options={dueOptions}
		value={dueWay}
		onChange={(value) => (dueWay = value)}
	/>
{/snippet}

<!--
	Create Invoice and everything that stands in its place (#3034): the
	Left to bill cell holds it when the figures are drawn, and it follows
	the table for a reader served no Contract money.
-->
{#snippet createNotice()}
	{#if createStanding === 'refusal'}
		<Notice variant="info" message={createRefusal!} />
	{:else if createStanding === 'unbillable'}
		<Notice variant="info" message={unbillableContractMessage(contractStatus)} />
	{:else if createStanding === 'medicaid'}
		<MedicaidInvoiceBlock block={medicaidBlock!} onOverride={onCreateNotCovered!} />
	{:else if createStanding === 'cannot-pay'}
		<Notice variant="info" message={cardPaymentsWaitWords.message} />
		{#if cardPaymentsWaitWords.linkLabel}
			<Link href={paymentsSettingsHref} label={cardPaymentsWaitWords.linkLabel} />
		{/if}
	{:else if createStanding === 'no-email'}
		<Notice variant="info" message={clientHasNoEmailMessage} />
	{/if}
{/snippet}

{#snippet createAction()}
	{#if createStanding === 'ask-button'}
		<!-- #2106: the first raise is where the billing mode is asked (#271), so
		     the question waits for this press rather than standing on the page. -->
		<div><Button label="Create Invoice" variant={createVariant} onClick={openBillingModeQuestion} /></div>
	{:else if createStanding === 'form'}
		<cluster-l space="var(--space-related)" align="center">
			<Button label="Create Invoice" type="submit" form={createFormId} variant={createVariant} loading={isCreating} />
			<span>due {formatCalendarDayThisYear(termsDay, practiceTimezone)}</span>
			<Button
				label="Change"
				ariaLabel={changeLabel}
				variant="link"
				expanded={isChangingDefaults}
				focusOnAppearing={isChangeCanceled}
				onClick={toggleChange}
			/>
		</cluster-l>
	{/if}
{/snippet}

<!--
	What opens under Create Invoice (#3034): the billing question the first
	time, and the amount and due questions after Change, at the pane's own
	measure and never inside the Left to bill cell. The form is always
	drawn while Create Invoice is, so the cell's button can send it.
-->
{#snippet createForm()}
	{#if createStanding === 'ask'}
		<StackedForm onSubmit={handleCreate}>
			<Heading level={3} text="Create an Invoice" focusOnAppearing />
			{#if createFormErrors.length > 0}
				<ErrorSummary errors={createFormErrors} />
			{/if}
			<RadioGroup
				legend="How does this Practice bill Clients?"
				hint="You answer this one time. A Practice Owner can change it later in Settings."
				name={billingModeName}
				options={billingModeOptions}
				value={chosenBillingMode}
				onChange={(value) => (chosenBillingMode = value)}
				error={billingModeError || undefined}
			/>
			{@render invoiceDefaults()}
			<FormActions>
				<Button label="Create Invoice" type="submit" variant={createVariant} loading={isCreating} />
				<Button label="Cancel" variant="secondary" onClick={closeBillingModeQuestion} />
			</FormActions>
		</StackedForm>
	{:else if createStanding === 'form'}
		<!-- stacked-form:ignore: Create Invoice sits in the Left to bill cell and sends this form by its id, which StackedForm takes no prop for; Escape is a shortcut for Cancel, the keyboard-reachable control. -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form
			id={createFormId}
			novalidate
			hidden={!isChangingDefaults && createFormErrors.length === 0}
			onsubmit={handleCreate}
			onkeydown={handleChangeKeydown}
		>
			<stack-l space="var(--space-field)">
				{#if createFormErrors.length > 0}
					<ErrorSummary errors={createFormErrors} />
				{/if}
				{#if isChangingDefaults}
					<Heading level={3} text={isAskingAmount ? 'Change the amount and the due day' : 'Change the due day'} focusOnAppearing />
					{@render amountQuestion()}
					{@render dueQuestion()}
					<FormActions>
						<Button label="Cancel" variant="secondary" onClick={cancelChange} />
					</FormActions>
				{/if}
			</stack-l>
		</form>
	{/if}
{/snippet}

{#snippet owedFigure()}
	<span class="figure">{formatAmount(owed!.owedCents)}</span>
	{#if owed!.overdueCents > 0}
		<span class="under overdue">
			<Icon name="warning-circle" size={16} />
			{formatAmount(owed!.overdueCents)} overdue{owed!.oldestOverdueOn ? ' ' : ''}{#if owed!.oldestOverdueOn}<span class="day">since {formatCalendarDayThisYear(owed!.oldestOverdueOn, practiceTimezone)}</span>{/if}
		</span>
	{:else if owed!.owedCents > 0 && owed!.nextDueOn}
		<span class="under">Due <span class="day">{formatCalendarDayThisYear(owed!.nextDueOn, practiceTimezone)}</span></span>
	{/if}
{/snippet}

{#snippet billedFigure()}
	<span class="figure">{formatAmount(billing!.billedCents)}</span>
	<span class="under">of the {formatAmount(billing!.priceCents)} fee</span>
{/snippet}

{#snippet unbilledFigure()}
	<span class="figure">{formatAmount(billing!.unbilledCents)}</span>
	<span class="under">of the {formatAmount(billing!.priceCents)} fee</span>
	<div class="make">{@render createAction()}</div>
{/snippet}

<style>
	@layer components {
		.money {
			inline-size: fit-content;
			min-inline-size: min(100%, var(--measure));
			max-inline-size: 100%;
		}

		.figure {
			display: block;
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-subheading-leading);
		}

		.under {
			display: block;
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-normal);
		}

		.day {
			white-space: nowrap;
		}

		.under.overdue {
			color: var(--color-error);
		}

		.make {
			display: block;
			margin-block-start: var(--space-2);
			font-weight: var(--font-weight-normal);
		}

		.make :global(button .label) {
			white-space: nowrap;
		}
	}
</style>

