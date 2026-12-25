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
	 *   Owner has to connect Stripe).
	 *
	 * Every gate renders Notice's info variant (role="status", a polite
	 * live region), never a disabled form: a Staff member who just hit
	 * one of these, or a screen reader user, hears why billing is
	 * unavailable rather than finding the control silently gone.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import {
		billingModeOptions,
		canBillByWeek,
		invoiceAmountError,
		invoiceDueDateError,
		invoiceDueWeekError,
		invoiceWeekHint,
		raiseBlock,
		cardPaymentsRefusal,
		cardPaymentsWait,
		contractorInvoicesMessage,
		formatAmount,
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
		termsDueDay,
		MIN_INVOICE_WEEK,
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
	import { dayIn } from '#lib/zonedTime.js';
	import { tick, untrack } from 'svelte';
	import { formatCalendarDay, formatCalendarDayNear } from '#lib/dates.js';
	import { centsToDollars, dollarsToCents } from '#lib/money.js';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import RefundPaymentForm from '#lib/components/organisms/RefundPaymentForm.svelte';
	import ReversePaymentForm from '#lib/components/organisms/ReversePaymentForm.svelte';
	import { CONNECTION_PROBLEM, RefusalError, type FormError } from '#lib/formErrors.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { wayTo } from '#lib/components/atoms/Notice.types.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import MenuButton from '#lib/components/molecules/MenuButton.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import MedicaidInvoiceBlock from '#lib/components/organisms/MedicaidInvoiceBlock.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { landOnRow } from '#lib/landOnRow.js';
	import Details from '#lib/components/atoms/Details.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import HoursToBill from '#lib/components/molecules/HoursToBill.svelte';
	import InvoiceVisits from '#lib/components/molecules/InvoiceVisits.svelte';
	import { HoursFill } from '#lib/hoursFill.svelte.js';
	import { coveredWords, hasHoursToBill, HOURS_CHANGED, type HoursDays, type InvoiceHours, type InvoiceHoursChoice } from '#lib/invoiceHours.js';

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
		isAskingBillingMode = $bindable(false),
		isChangingDefaults = $bindable(false),
		practiceTimezone,
		paymentTermsDays,
		engagementKind,
		engagementDueDate,
		clientName = '',
		notEmailed,
		paymentsSettingsHref,
		paymentScheduleHref,
		landOnInvoiceId,
		isRaising = false,
		medicaidBlock,
		onCreate,
		onLoadHours,
		onCreateNotCovered,
		onRecordPayment,
		onRemind,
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
		/** Whether the billing-mode question is open (#2106): it is on the
		 * page only once Create Invoice has asked for it. Bindable, as
		 * OfferSection's isFormOpen, so a demo can draw it open. */
		isAskingBillingMode?: boolean;
		/** Whether Change has opened the amount and due questions under the
		 * line that states them (#2832). Bindable, so a demo can draw it open. */
		isChangingDefaults?: boolean;
		paymentsSettingsHref: string;
		/**
		Where several Invoices are set up at once (#3939), an Owner's and an Admin's act.
		*/
		paymentScheduleHref?: string;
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
		onCreate: (billingMode?: BillingMode, due?: InvoiceDueChoice, amountCents?: number, hours?: InvoiceHoursChoice) => Promise<void>;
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
	const invoicesActed = actStatus();
	let isAskCanceled = $state(false);

	function openBillingModeQuestion() {
		invoicesActed.clear();
		isAskCanceled = false;
		isAskingBillingMode = true;
	}

	function closeBillingModeQuestion() {
		isAskCanceled = true;
		isAskingBillingMode = false;
		chosenBillingMode = undefined;
		billingModeError = '';
		createError = undefined;
		resetDefaults();
	}

	let fill = $state.raw<HoursFill>();

	// #2829: how much of the Contract this Invoice bills. What the Contract
	// has not yet billed is in the field until a person types over it, so
	// a press that never reads the question bills what it billed before
	// this question was asked (the whole price, on a first Invoice).
	let typedAmount = $state<string | undefined>();
	let amountError = $state('');
	const amountFieldId = 'invoice-amount';
	const unbilledCents = $derived(billing!.unbilledCents);
	const amountDollars = $derived(typedAmount ?? centsToDollars(fill?.hours?.amountCents ?? unbilledCents));
	const isAskingAmount = $derived(canReadInvoiceMoney && billing !== undefined);

	// #4285: an Invoice filled in from the hours worked. The amount starts at
	// what the hours on screen come to, held to what is left to bill.
	let isHoursCanceled = $state(false);
	let isChoosingDays = $state(false);
	const hoursDaysId = 'invoice-hours';

	function openHours() {
		invoicesActed.clear();
		resetDefaults();
		createError = undefined;
		isHoursCanceled = false;
		isChoosingDays = false;
		fill = new HoursFill(onLoadHours!);
		void fill.read();
	}

	function closeHours() {
		fill = undefined;
		chosenBillingMode = undefined;
		clearCreateErrors();
		resetDefaults();
	}

	function cancelHours() {
		closeHours();
		isHoursCanceled = true;
	}

	function toggleDays(current: HoursFill) {
		isChoosingDays = !isChoosingDays;
		if (!isChoosingDays) current.keepShown();
	}

	async function showHours(current: HoursFill) {
		clearCreateErrors();
		await current.read();
		if (!current.isStale) resetAmountQuestion();
	}

	function clearCreateErrors() {
		createError = undefined;
		billingModeError = '';
		amountError = '';
		dueDateError = '';
		dueWeekError = '';
	}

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
		const refused = invoiceAmountError(amountDollars, unbilledCents);
		if (refused) {
			amountError = refused;
			return { ok: false };
		}
		return { ok: true, cents: dollarsToCents(amountDollars) };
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
	const canOfferWeek = $derived(canBillByWeek(engagementKind, engagementDueDate));
	// Read once when the form is drawn: the terms' day is today's date
	// plus the terms, and a form left open across midnight is refused by
	// the BFF, not silently moved.
	const termsDay = $derived(termsDueDay(practiceTimezone, new Date(), paymentTermsDays));
	const todayDay = $derived(dayIn(new Date(), practiceTimezone));
	const weekHint = $derived(invoiceWeekHint(dueWeek, engagementDueDate!));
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
			const refused = invoiceDueDateError(dueDate, todayDay);
			if (refused) {
				dueDateError = refused;
				return { ok: false };
			}
			return { ok: true, due: { dueOn: dueDate } };
		}
		if (dueWay === 'week') {
			const refused = invoiceDueWeekError(dueWeek, engagementDueDate!, todayDay);
			if (refused) {
				dueWeekError = refused;
				return { ok: false };
			}
			return { ok: true, due: { gestationalWeek: Number(dueWeek) } };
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
			fill?.fromError ? { message: fill.fromError, targetId: `${hoursDaysId}-from` } : undefined,
			fill?.toError ? { message: fill.toError, targetId: `${hoursDaysId}-to` } : undefined,
			fill?.error ? { message: fill.error } : undefined,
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
		createError = { message: refusalWords(error_, "We couldn't create the Invoice. Try again.") };
	}

	// #2200: what an Owner, an Admin and anyone else can do about it.
	const cardPaymentsWaitWords = $derived(cardPaymentsWait({ isOwner, isOwnerOrAdmin }));

	async function createNotCovered(service: string) {
		await onCreateNotCovered!(service);
		invoicesActed.say(raising.done);
	}

	async function handleCreate(event: SubmitEvent) {
		event.preventDefault();
		clearCreateErrors();
		invoicesActed.clear();

		if (fill?.isStale) {
			await showHours(fill);
			if (!fill.isStale) createError = { message: `The dates changed. Check the hours and ${raising.verb.toLowerCase()} the Invoice again.`, targetId: `${hoursDaysId}-from` };
			return;
		}
		if (billingMode === undefined && chosenBillingMode === undefined) {
			billingModeError = 'Select how this Practice bills Clients';
		}
		const amount = isChangingDefaults || fill ? readAmount() : { ok: true as const };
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
			const answers = [billingMode === undefined ? chosenBillingMode : undefined, dueChoice.due, amount.cents] as const;
			await (fill ? onCreate(...answers, fill.choice) : onCreate(...answers));
			fill = undefined;
			isAskingBillingMode = false;
			resetDefaults();
			invoicesActed.say(raising.done);
		} catch (error_) {
			if (fill && error_ instanceof RefusalError && error_.code === HOURS_CHANGED) await showHours(fill);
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

	function invoiceFacts(invoice: Invoice): RecordFact[] {
		const how = paidWith(invoice).toLowerCase();
		return [
			{
				label: 'Sent',
				icon: 'file-text',
				value: invoiceSentWords(invoice, practiceTimezone),
				datetime: invoice.raisedOn
			},
			...(invoice.status === 'open'
				? [
						{
							label: 'Payment due',
							icon: 'calendar-blank' as const,
							value: `Due ${formatCalendarDayNear(invoice.dueOn, practiceTimezone)}`,
							datetime: invoice.dueOn,
							tone: invoice.daysOverdue > 0 ? ('overdue' as const) : undefined
						}
					]
				: []),
			...(invoice.paidOn
				? [
						{
							label: 'Paid',
							icon: 'check-circle' as const,
							value: `Paid ${formatCalendarDayNear(invoice.paidOn, practiceTimezone)}${how ? `, ${how}` : ''}`,
							datetime: invoice.paidOn
						}
					]
				: []),
			...invoiceStampFacts(invoice, practiceTimezone),
			...invoiceReminderFacts(invoice, practiceTimezone, canAct),
			...(invoice.hoursCents !== undefined && invoice.hoursCents !== invoice.amountCents
				? [{ label: 'Hours worked', icon: 'clock' as const, value: `Hours came to ${formatAmount(invoice.hoursCents)}` }]
				: []),
			...invoiceRefundFacts(invoice, practiceTimezone, invoiceRefundedLine(invoice)),
			...(invoice.activePaymentNote ? [{ label: 'Note', icon: 'notebook' as const, value: invoice.activePaymentNote }] : [])
		];
	}

	function paidWith(invoice: Invoice): string {
		if (invoice.activePaymentKind === 'stripe') return 'Card';
		return invoice.activePaymentMethod ? paymentMethodLabels[invoice.activePaymentMethod] : '';
	}

	// The three figures over the table (#3034): what is owed, what the
	// Contract has billed and what it has not. A reader served no Contract
	// money has none, and the screen says her count in their place (ADR-0008).
	const hasFigures = $derived(canReadInvoiceMoney && billing !== undefined && owed !== undefined);
	// What stands in the Left to bill cell's place. A reason Create Invoice
	// cannot be raised is a Notice and takes the pane's width, so it is drawn
	// under the figures and never inside the cell's narrow column.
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
		if (block) return block;
		if (fill) return 'hours';
		if (billingMode === undefined) return isAskingBillingMode ? 'ask' : 'ask-button';
		return 'form';
	});
	// One primary in the pane: Record payment on what is owed, else Create Invoice.
	const createVariant = $derived(owed && owed.owedCents > 0 ? 'secondary' : 'primary');
	const figures = $derived<RecordFact[]>([
		{ label: 'Owed', rich: owedFigure },
		{ label: 'Billed', rich: billedFigure },
		{ label: 'Left to bill', rich: unbilledFigure }
	]);

	const createFormId = 'invoice-create-form';
	const emailLineId = 'invoice-email';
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

	let hasOpenedToRaise = false;
	$effect(() => {
		if (hasOpenedToRaise || !isRaising || (createStanding !== 'form' && createStanding !== 'ask-button')) return;
		hasOpenedToRaise = true;
		untrack(() => {
			if (isSoldByTheHour) openHours();
			else if (createStanding === 'form') isChangingDefaults = true;
			else openBillingModeQuestion();
		});
	});

	function contractorFacts(invoice: ContractorInvoice): RecordFact[] {
		return [
			{ label: 'Payment due', icon: 'calendar-blank', value: `Due ${formatCalendarDayNear(invoice.dueOn, practiceTimezone)}`, datetime: invoice.dueOn },
			...(invoice.paidOn
				? [{ label: 'Paid', icon: 'check-circle' as const, value: `Paid ${formatCalendarDayNear(invoice.paidOn, practiceTimezone)}`, datetime: invoice.paidOn }]
				: [])
		];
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
	const raiseLabel = $derived(`${raising.verb} Invoice`);
	const whoFirst = $derived(who.charAt(0).toUpperCase() + who.slice(1));

	let remindingId = $state('');
	let remindFailure = $state<{ invoiceId: string; message: string } | undefined>();

	async function remind({ id }: Invoice) {
		invoicesActed.clear();
		remindFailure = undefined;
		remindingId = id;
		try {
			await onRemind(id);
			invoicesActed.say(reminderOnItsWayMessage(who));
		} catch (error_) {
			remindFailure = { invoiceId: id, message: refusalWords(error_, "We couldn't send the reminder. Try again.") };
		} finally {
			remindingId = '';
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
					? `${settled.reference} is void. The ${amount} is back in Left to bill.`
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
	{@const isSettling = settling?.invoiceId === invoice.id}
	<article class="invoice" aria-label="Invoice {invoice.reference}, {formatAmount(invoice.amountCents)}" id={invoiceRowId(invoice.id)} tabindex="-1">
		<div class="top">
			<span class="visually-hidden" id={nameId}>Invoice {invoice.reference}, {formatAmount(invoice.amountCents)}</span>
			<div class="id">
				<span class="reference" aria-hidden="true">{invoice.reference}</span>
				{#if !isOvertaken(invoice)}
					<Badge label={invoiceRowStatusLabel(invoice)} variant={invoiceRowStatusVariant(invoice)} icon={invoiceRowStatusIcon(invoice)} />
				{/if}
				<span class="amount" aria-hidden="true">{formatAmount(invoice.amountCents)}</span>
			</div>
			{#if hasMenu}
				<MenuButton label="More acts, {invoice.reference}" {visual} iconOnly align="end" closesOnButtonPress>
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
				</MenuButton>
			{/if}
		</div>
		<!-- What was sent stays true; when it is due, paid or refunded may not. -->
		<RecordFacts facts={isOvertaken(invoice) ? invoiceFacts(invoice).slice(0, 1) : invoiceFacts(invoice)} isPacked />
		{@render covered(invoice.visits)}
		{#if invoice.paymentProcessing && isOpenToSettle}
			<Text text={isOwnerOrAdmin ? `${PAYMENT_ON_ITS_WAY_STATUS}. ${paymentOnItsWayLine}` : `${PAYMENT_ON_ITS_WAY_STATUS}.`} />
		{/if}
		{#if canAct && isSettleOffered}
			<cluster-l space="var(--space-related)">
				<Button label="Record payment" describedBy={nameId} onClick={() => startAct('record', invoice)} />
				{#if invoice.canRemind}
					<Button label="Send a reminder" variant="secondary" describedBy={nameId} loading={remindingId === invoice.id} onClick={() => remind(invoice)} />
				{/if}
			</cluster-l>
			{#if remindFailure?.invoiceId === invoice.id}<Notice variant="error" message={remindFailure.message} />{/if}
		{/if}
		{#if hasMenu}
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
						consequence="{whoFirst} no longer owes this, and you stop asking for it. The {amount} stays billed: use this when you won't collect it."
						confirmLabel="Write off {amount}"
						onConfirm={() => confirmSettling(settling!)}
						onCancel={cancelSettling}
						error={settleError}
					/>
				{/if}
			{/if}
		{/if}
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

{#if !canReadInvoiceMoney}
	{#if contractorInvoices.length === 0}
		<EmptyState message="No Invoices yet." />
	{:else}
		<div class="invoices money">
			{#each contractorInvoices as invoice (invoice.id)}
				{@render contractorCard(invoice)}
			{/each}
		</div>
	{/if}
	<Text text={contractorInvoicesMessage} />
{:else}
	<!--
		The three figures, then each Invoice as a tinted card: its number, its
		status, its amount and the days that matter, and the acts it has now.
		Recording a payment is the one act in view; the rest wait behind one
		menu, and a void or a write-off asks first, under the card.
	-->
	<stack-l class="money" space="var(--space-4)">
		{#if hasFigures}
			<div class="summary">
				<div class="figures"><RecordFacts facts={figures} /></div>
				<div class="make">{@render createAction()}</div>
			</div>
			{@render createNotice()}
			{@render createForm()}
		{/if}
		{#if invoices.length === 0}
			<EmptyState message="No Invoices yet." />
		{:else}
			<div class="invoices">
				{#each invoices as invoice (invoice.id)}
					{@render invoiceCard(invoice)}
				{/each}
			</div>
		{/if}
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
				<MoneyInput
					{id}
					{describedBy}
					{invalid}
					{width}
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

{#snippet billingModeQuestion()}
	<RadioGroup
		legend="How does this Practice bill Clients?"
		hint="You answer this one time. A Practice Owner can change it later in Settings."
		name={billingModeName}
		options={billingModeOptions({ clientsCanPay, isOwner })}
		value={chosenBillingMode}
		onChange={(value) => (chosenBillingMode = value)}
		error={billingModeError || undefined}
	/>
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
		<MedicaidInvoiceBlock block={medicaidBlock!} raiseVerb={raising.verb} emailLine={raising.line} onOverride={createNotCovered} />
	{:else if createStanding === 'cannot-pay'}
		<Notice variant="info" message={cardPaymentsWaitWords.message} link={wayTo(cardPaymentsWaitWords.linkLabel, paymentsSettingsHref)} />
	{/if}
{/snippet}

{#snippet emailLine()}
	<p class="email" id={emailLineId}>{raising.line}</p>
{/snippet}

{#snippet createAction()}
	{#if createStanding === 'ask-button'}
		<!-- #2106: the first raise is where the billing mode is asked (#271), so
		     the question waits for this press rather than standing on the page. -->
		<div><Button label="Create Invoice" variant={createVariant} focusOnAppearing={isAskCanceled} onClick={openBillingModeQuestion} /></div>
	{:else if createStanding === 'form'}
		<cluster-l space="var(--space-related)" align="center">
			<Button label={raiseLabel} type="submit" form={createFormId} describedBy={emailLineId} variant={createVariant} loading={isCreating} />
			<span>due {formatCalendarDayNear(termsDay, practiceTimezone)}</span>
			<Button
				label="Change"
				ariaLabel={changeLabel}
				variant="link"
				expanded={isChangingDefaults}
				focusOnAppearing={isChangeCanceled}
				onClick={toggleChange}
			/>
		</cluster-l>
		{@render emailLine()}
	{/if}
	{#if isSoldByTheHour && (createStanding === 'ask-button' || createStanding === 'form')}
		<div class="hours"><Button label="Bill hours worked" variant="secondary" focusOnAppearing={isHoursCanceled} onClick={openHours} /></div>
	{/if}
	{#if paymentScheduleHref && isOwnerOrAdmin && (createStanding === 'ask-button' || createStanding === 'form')}
		<div class="schedule"><Link href={paymentScheduleHref} label="Set up a payment schedule" /></div>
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
		<StackedForm onSubmit={handleCreate} onCancel={closeBillingModeQuestion} keeps="create-invoice">
			<Heading level={3} text="Create an Invoice" focusOnAppearing />
			{#if createFormErrors.length > 0}
				<ErrorSummary errors={createFormErrors} />
			{/if}
			{@render billingModeQuestion()}
			{@render invoiceDefaults()}
			{@render emailLine()}
			<FormActions>
				<Button label={raiseLabel} type="submit" variant={createVariant} loading={isCreating} />
				<Button label="Cancel" variant="secondary" onClick={closeBillingModeQuestion} />
			</FormActions>
		</StackedForm>
	{:else if createStanding === 'hours' && fill}
		{@const current = fill}
		<StackedForm onSubmit={handleCreate} onCancel={cancelHours} keeps="bill-hours">
			<Heading level={3} text="Bill hours worked" focusOnAppearing />
			{#if createFormErrors.length > 0}
				<ErrorSummary errors={createFormErrors} />
			{/if}
			<!-- #4761: the hours come first, so the days are one line until Change opens them. -->
			<SummaryList rows={[{ label: 'Dates', value: current.shownWords, changes: 'the dates', isDetailShown: isChoosingDays }]}>
				{#snippet action(row, describedBy)}
					<Button label="Change" variant="link" expanded={row.isDetailShown} {describedBy} onClick={() => toggleDays(current)} />
				{/snippet}
				{#snippet detail()}
					<div class="days">
						<DateRangeFields id={hoursDaysId} bind:from={current.from} bind:to={current.to} fromError={current.fromError || undefined} toError={current.toError || undefined} />
						<Button label="Show hours" variant="secondary" loading={current.isLoading} onClick={() => showHours(current)} />
					</div>
				{/snippet}
			</SummaryList>
			{#if current.hours}
				<HoursToBill hours={current.hours} timeZone={practiceTimezone} />
				{#if hasHoursToBill(current.hours)}
					{#if billingMode === undefined}
						{@render billingModeQuestion()}
					{/if}
					{@render amountQuestion()}
					{@render dueQuestion()}
					{@render emailLine()}
				{/if}
			{:else if current.isLoading}
				<Skeleton label="Loading the hours worked" />
			{/if}
			<FormActions>
				{#if current.hours && hasHoursToBill(current.hours)}
					<Button label={raiseLabel} type="submit" variant={createVariant} loading={isCreating} />
				{/if}
				<Button label="Cancel" variant="secondary" onClick={cancelHours} />
			</FormActions>
		</StackedForm>
	{:else if createStanding === 'form'}
		<!-- stacked-form:ignore: Create Invoice sits in the Left to bill cell and sends this form by its id, which StackedForm takes no prop for. -->
		<form
			id={createFormId}
			novalidate
			hidden={!isChangingDefaults && createFormErrors.length === 0}
			onsubmit={handleCreate}
			{@attach isChangingDefaults && cancelOnEscape(cancelChange)}
		 {@attach keepsTyped(() => 'invoice-defaults')}>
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
			{owed!.overdueCents === owed!.owedCents ? 'Overdue' : `${formatAmount(owed!.overdueCents)} overdue`}{owed!.oldestOverdueOn ? ' ' : ''}{#if owed!.oldestOverdueOn}<span class="day">since {formatCalendarDayNear(owed!.oldestOverdueOn, practiceTimezone)}</span>{/if}
		</span>
	{:else if owed!.owedCents > 0 && owed!.nextDueOn}
		<span class="under">Due <span class="day">{formatCalendarDayNear(owed!.nextDueOn, practiceTimezone)}</span></span>
	{/if}
{/snippet}

{#snippet billedFigure()}
	<span class="figure">{formatAmount(billing!.billedCents)}</span>
	<span class="under">of the {formatAmount(billing!.priceCents)} fee</span>
{/snippet}

{#snippet unbilledFigure()}
	<span class="figure">{formatAmount(billing!.unbilledCents)}</span>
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
			display: grid;
			gap: var(--space-3);
			padding: var(--space-4) var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		.summary {
			display: grid;
			justify-items: start;
			gap: var(--space-3);
		}

		.figures {
			inline-size: 100%;
			min-inline-size: 0;
		}

		.top {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
			column-gap: var(--space-1);
		}

		.id {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
			min-inline-size: 0;
		}

		.reference {
			font-weight: var(--font-weight-semibold);
		}

		.amount {
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
			white-space: nowrap;
		}

		.email {
			margin: 0;
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
			overflow-wrap: anywhere;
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
			font-weight: var(--font-weight-normal);
		}

		.schedule,
		.hours {
			margin-block-start: var(--space-3);
		}

		.days {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: var(--space-field) var(--space-related);
		}

		.make :global(button .label) {
			white-space: nowrap;
		}
	}
</style>

