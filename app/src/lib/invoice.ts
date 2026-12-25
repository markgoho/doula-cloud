/**
 * An Invoice billed against an Engagement's Contract, created via Stripe's
 * Invoicing API on behalf of the Practice's connected account (#79/#81).
 * Stripe hosts the payment page and emails the Client -- this module only
 * loads/creates the Invoice record DoulaCloud keeps, decoupled from
 * SvelteKit and the DOM so it can be unit-tested directly -- mirrors
 * contract.ts.
 */

import { dayParts } from './dayParts.js';
import { dayIn } from './zonedTime.js';
import type { ClaimPaymentsPage } from './claimPayments.js';
import type { Fetcher } from './fetcher.js';
import type { IconName } from './components/atoms/Icon/manifest.js';
import type { RecordFact } from './components/molecules/RecordFacts.types.js';

import { formatCalendarDay, formatCalendarDayNear } from './dates.js';
import { reminderDeliveryWords } from './contract.js';
import { refusalError } from './formErrors.js';
import { dollarsToCents } from './money.js';
import { formatMoney } from './money.js';
import type { InvoiceHoursChoice } from './invoiceHours.js';
import { DOULA_PARAMETERS, EVERY_DOULA, narrowedAddress, setDoulaNarrowing, type DoulaNarrowing } from './doulaNarrowing.js';
import type { SentDays } from './sentPeriod.js';
import type { NonEmpty } from './nonEmpty.js';
import { readRoute, readRouteAlso, routePath, routeRequest } from './bffRoute.js';
import type {
	PaymentmethodPaymentMethod,
	BillingmodeBillingMode,
	PaymentsBillingModeView,
	PaymentsListInvoicesResponse,
	PaymentsContractBilling,
	PaymentsContractorInvoiceView,
	PaymentsInvoiceReminding,
	PaymentsInvoiceTransitionView,
	PaymentsInvoiceView,
	PaymentsMedicaidBlock,
	PaymentsOwedSummary,
	PaymentsPracticeInvoiceView,
	PaymentsPracticeInvoicesResponse,
	PaymentsRaisedInvoice,
	PaymentsSavedBillingMode,
	PaymentTermsResponse,
	PaymentView,
	ReminderWithheld
} from './bff.generated.js';

export type Invoice = PaymentsInvoiceView;
export type RaisedInvoice = PaymentsRaisedInvoice;
export type InvoiceReminding = PaymentsInvoiceReminding;
export type InvoiceTransition = PaymentsInvoiceTransitionView;
export type ContractorInvoice = PaymentsContractorInvoiceView;
export type BillingMode = BillingmodeBillingMode;
export type PracticeInvoice = PaymentsPracticeInvoiceView;
export type PracticeInvoicePage = PaymentsPracticeInvoicesResponse;
export type OwedSummary = PaymentsOwedSummary;
export type ContractBilling = PaymentsContractBilling;
export type MedicaidBlock = PaymentsMedicaidBlock;
export type Payment = PaymentView;
export type PaymentTerms = PaymentTermsResponse;
export type PaymentMethod = PaymentmethodPaymentMethod;

/** Which Invoices the Practice-wide list shows (#2746): the whole book,
 * the unpaid ones, or the overdue part of those. One choice, since overdue
 * is a part of unpaid. */
export type InvoicesView = 'all' | 'unpaid' | 'overdue';

/**
 * The groups the Invoices screen draws, in the order it draws them. They
 * split the book with no Invoice in two of them (an open Invoice with a
 * payment on its way is Owed, never Overdue), and each is its own read, so
 * a later page of one never lands inside another.
 */
export const INVOICE_GROUPS = ['overdue', 'owed', 'paid', 'closed'] as const;
export type InvoiceGroup = (typeof INVOICE_GROUPS)[number];

export const invoiceGroupLabels: Readonly<Record<InvoiceGroup, string>> = {
	overdue: 'Overdue',
	owed: 'Owed',
	paid: 'Paid',
	closed: 'Closed'
};

export type InvoiceGroupPages = Record<InvoiceGroup, PracticeInvoicePage>;

/**
 * What the Invoices list is narrowed to beside its search: whose care, and
 * the two days the Invoices were paid between (#2895).
 */
export interface InvoicesNarrowing extends DoulaNarrowing {
	days?: SentDays;
}

/**
 * The parameters that name a narrowing, for a held read's `holdSearch`.
 */
export const INVOICES_PARAMETERS = [...DOULA_PARAMETERS, 'from', 'to'] as const;

/**
 * The list's address under a narrowing, with the Invoice chosen on it. The
 * days are the payer payments screen's own `from` and `to`.
 */
export function invoicesAddress(path: string, { days, ...whose }: InvoicesNarrowing, invoice?: string): string {
	return narrowedAddress(path, whose, { from: days?.from, to: days?.to, invoice });
}

/**
The form that raises an Invoice, open on its Engagement (#4728).
*/
export const newInvoiceHref = (practiceId: string, engagementId: string): string =>
	`/practices/${practiceId}/engagements/${engagementId}${NEW_INVOICE_HASH}`;

export const NEW_INVOICE_HASH = '#invoice-new';

export const isBillable = ({ status, unbilledCents = 0 }: { status: string; unbilledCents?: number }): boolean => status === 'signed' && unbilledCents > 0;

/**
 * The first page of every group, read together.
 */
export interface PracticeInvoiceGroupsData extends InvoicesNarrowing {
	groups: InvoiceGroupPages;
	/**
	 * What payers paid (#3477), read beside the groups for an Owner or an
	 * Admin looking at the whole Practice, whose figures they are; it resolves to nothing when the read fails, so the groups never
	 * wait on it or fail with it.
	 */
	payerPayments?: Promise<ClaimPaymentsPage | undefined>;
}

/**
 * The short line under a name in the list: how late, when payment is due,
 * or when it was paid. A closed Invoice says its state.
 */
export function invoiceRowLine(invoice: PracticeInvoice, group: InvoiceGroup, timeZone: string): string {
	if (invoice.paymentProcessing) return PAYMENT_ON_ITS_WAY_STATUS;
	if (group === 'overdue') return `${invoice.daysOverdue} ${invoice.daysOverdue === 1 ? 'day' : 'days'}`;
	if (group === 'paid' && invoice.paidOn) return `Paid ${formatCalendarDayNear(invoice.paidOn, timeZone)}`;
	if (group === 'owed') return `Due ${formatCalendarDayNear(invoice.dueOn, timeZone)}`;
	return invoiceStatusLabel(invoice.status);
}

/**
 * The orders the Invoices list is read in (#2869). The empty one is the
 * view's own: sent, newest first on the whole book, payment due, earliest
 * first on Unpaid and Overdue.
 */
export type InvoiceOrder =
	| ''
	| 'sent-newest'
	| 'sent-oldest'
	| 'due-earliest'
	| 'due-latest'
	| 'amount-largest'
	| 'amount-smallest';

type NamedInvoiceOrder = Exclude<InvoiceOrder, ''>;

const INVOICE_ORDERS: Record<NamedInvoiceOrder, { label: string; words: string; column: string; direction: 'ascending' | 'descending' }> = {
	'sent-newest': { label: 'Sent, newest first', words: 'newest first', column: 'Sent', direction: 'descending' },
	'sent-oldest': { label: 'Sent, oldest first', words: 'oldest first', column: 'Sent', direction: 'ascending' },
	'due-earliest': { label: 'Payment due, earliest first', words: 'earliest payment due first', column: 'Payment', direction: 'ascending' },
	'due-latest': { label: 'Payment due, latest first', words: 'latest payment due first', column: 'Payment', direction: 'descending' },
	'amount-largest': { label: 'Largest amount first', words: 'largest amount first', column: 'Money', direction: 'descending' },
	'amount-smallest': { label: 'Smallest amount first', words: 'smallest amount first', column: 'Money', direction: 'ascending' }
};

const INVOICE_ORDER_NAMES = Object.keys(INVOICE_ORDERS) as NamedInvoiceOrder[];

/** The Practice-wide Invoice list's path -- exported so the route's
 * `load` can call `apiFetch` on it directly and handle 401/403 the way
 * SvelteKit needs (see the billing route's `+page.ts` for why a
 * role-gated read loads there rather than in `onMount`). */
export function invoicesSearch(
	view: InvoicesView | InvoiceGroup,
	narrowing: InvoicesNarrowing
): URLSearchParams {
	const query = new URLSearchParams();
	if (view !== 'all') {
		query.set(view, 'true');
	}
	setDoulaNarrowing(query, narrowing);
	if (narrowing.days) {
		query.set('paidFrom', narrowing.days.from);
		query.set('paidTo', narrowing.days.to);
	}
	return query;
}

const LIST = 'GET /api/practices/{practiceId}/invoices' as const;
const SEARCH = 'POST /api/practices/{practiceId}/invoices/list' as const;
const CONTRACT_INVOICES = 'GET /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices' as const;
const RAISE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices' as const;
const MEDICAID_BLOCK =
	'GET /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices/medicaid-block' as const;
const READ_BILLING_MODE = 'GET /api/practices/{practiceId}/payments/billing-mode' as const;
const SAVE_BILLING_MODE = 'PUT /api/practices/{practiceId}/payments/billing-mode' as const;
const RECORD_PAYMENT = 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments' as const;
const REVERSE_PAYMENT = 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments/{paymentId}/reverse' as const;
const REFUND_PAYMENT = 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments/{paymentId}/refund' as const;
const VOID = 'POST /api/practices/{practiceId}/invoices/{invoiceId}/void' as const;
const WRITE_OFF = 'POST /api/practices/{practiceId}/invoices/{invoiceId}/write-off' as const;
const REMIND = 'POST /api/practices/{practiceId}/invoices/{invoiceId}/remind' as const;
const READ_TERMS = 'GET /api/practices/{practiceId}/payments/payment-terms' as const;
const SAVE_TERMS = 'PUT /api/practices/{practiceId}/payments/payment-terms' as const;

/** Loads one page of the Practice's Invoices in a view. A search or a
 * cursor makes it a POST with both in the body: the one can be a Client's
 * name and the other can hold a due date, and a URL is logged (#1829, #4122). Throws with the response body text on a non-2xx response --
 * the route's `load` maps status codes to SvelteKit errors before
 * calling this, so a throw here is only ever an unexpected failure. */
export async function loadPracticeInvoices(
	fetcher: Fetcher,
	practiceId: string,
	cursor?: string,
	view: InvoicesView | InvoiceGroup = 'all',
	search = '',
	narrowing: InvoicesNarrowing = EVERY_DOULA
): Promise<PracticeInvoicePage> {
	const isInBody = Boolean(search || cursor);
	const response = isInBody
		? await fetcher(
				...routeRequest(SEARCH, { practiceId }, {
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						view,
						search,
						cursor: cursor ?? '',
						...(narrowing.isMine && { mine: true }),
						...(narrowing.doula && { doula: narrowing.doula }),
						...(narrowing.days && { paidFrom: narrowing.days.from, paidTo: narrowing.days.to })
					})
				})
			)
		: await fetcher(routePath(LIST, { practiceId }, invoicesSearch(view, narrowing)));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(isInBody ? SEARCH : LIST, response);
}

/**
 * The first page of every group, under one search and Doula, read together. Each
 * group pages on its own afterward, through `loadPracticeInvoices`.
 */
export async function loadInvoiceGroups(
	fetcher: Fetcher,
	practiceId: string,
	search = '',
	narrowing: InvoicesNarrowing = EVERY_DOULA
): Promise<InvoiceGroupPages> {
	const pages = await Promise.all(
		INVOICE_GROUPS.map((group) => loadPracticeInvoices(fetcher, practiceId, undefined, group, search, narrowing))
	);
	return Object.fromEntries(INVOICE_GROUPS.map((group, index) => [group, pages[index]])) as InvoiceGroupPages;
}

/** Loads every Invoice billed against engagementId's Contract(s), newest
 * first -- only the first page (GetInvoicesHandler's cursor pagination is
 * for a scale this UI doesn't need to reach yet). Unlike loadContract,
 * GetInvoicesHandler never 404s for "no Contract yet" -- it returns 200
 * with an empty items list for that case (a Contract isn't required to
 * list, only to create), so a 404 here always means a real error
 * (engagement not found) and is thrown like any other non-2xx response,
 * with the response body text.
 *
 * `billing` is the current Contract's price, what its Invoices have billed
 * and what is left (#2829); absent while there is no Contract. */
export async function loadInvoices(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<{ invoices: Invoice[]; billing?: ContractBilling; owed?: OwedSummary; soldByTheHour: boolean }> {
	const response = await fetcher(routePath(CONTRACT_INVOICES, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	const body: PaymentsListInvoicesResponse = await readRoute(CONTRACT_INVOICES, response);
	return { invoices: body.items, billing: body.contractBilling, owed: body.owed, soldByTheHour: body.soldByTheHour };
}

/** `billing` after an Invoice for `amountCents` is raised, so the section
 * reads the new figures before the list is next read. */
export function billingAfterRaising(billing: ContractBilling, amountCents: number): ContractBilling {
	return {
		priceCents: billing.priceCents,
		billedCents: billing.billedCents + amountCents,
		unbilledCents: Math.max(billing.unbilledCents - amountCents, 0)
	};
}

/** Loads the same route as loadInvoices for a contractor Doula (#2094):
 * the BFF answers her with each Invoice's days and status and no money,
 * so the rows are typed as what she is sent. Only the first page, as
 * loadInvoices. `hasUnbilled` is whether any of the Contract's price is
 * left to bill, and never how much: she may raise an Invoice and may not
 * read the price (#2829). */
export async function loadContractorInvoices(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<{ invoices: ContractorInvoice[]; hasUnbilled: boolean; open: ContractorOpenSummary; soldByTheHour: boolean }> {
	const response = await fetcher(routePath(CONTRACT_INVOICES, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	const body = await readRouteAlso(CONTRACT_INVOICES, response);
	return {
		invoices: body.items,
		hasUnbilled: body.hasUnbilled,
		open: { openCount: body.openCount, overdueCount: body.overdueCount, nextDueOn: body.nextDueOn },
		soldByTheHour: body.soldByTheHour
	};
}

/** How many Invoices of the Engagement are open and how many of those are
 * overdue, and the earliest day an open one that is not yet overdue falls due
 * (#2991): the BFF's, over every Invoice and not the rows loaded. Counts and
 * a day, never an amount. */
export interface ContractorOpenSummary {
	openCount: number;
	overdueCount: number;
	nextDueOn?: string;
}

/** The day an Invoice falls due when it is not the one the Practice's
 * payment terms give (#2828): a date, `YYYY-MM-DD`, or a week of
 * pregnancy, which the BFF resolves from the Engagement's due date. */
export type InvoiceDueChoice = { dueOn: string } | { gestationalWeek: number };

/** The weeks of pregnancy an Invoice may fall due at, the bounds the
 * BFF's `minInvoiceWeek` and `maxInvoiceWeek` hold. */
export const MIN_INVOICE_WEEK = 20;
export const MAX_INVOICE_WEEK = 42;

const FULL_TERM_WEEKS = 40;

/** The day an Invoice raised at `now` falls due on `netDays` of payment
 * terms: a day is 24 hours counted from the instant it is raised, read as
 * a day in the Practice's zone, as the BFF's `DueAfterTerms` and
 * `practiceDay` read it. */
export function termsDueDay(timeZone: string, now: Date, netDays: number): string {
	return dayIn(new Date(now.getTime() + netDays * 24 * 60 * 60 * 1000), timeZone);
}

/** The day gestational week `week` begins on, from an Engagement's due
 * date: week 40 is the due date itself and week N is 40 - N weeks before
 * it, the rule the BFF's `oncall.WeekStart` counts with. Calendar-day
 * arithmetic, so no zone can move it. */
export function weekOfPregnancyDay(dueDate: string, week: number): string {
	const [year, month, day] = dayParts(dueDate);
	const start = new Date(Date.UTC(year, month - 1, day - 7 * (FULL_TERM_WEEKS - week)));
	return start.toISOString().slice(0, 10);
}

export function readInvoiceWeek(typed: string): number | undefined {
	const week = Number(typed);
	const isUsable = typed.trim() !== '' && Number.isSafeInteger(week) && week >= MIN_INVOICE_WEEK && week <= MAX_INVOICE_WEEK;
	return isUsable ? week : undefined;
}

export function invoiceWeekHint(typed: string, engagementDueDate: string): string {
	const week = readInvoiceWeek(typed);
	return week === undefined
		? `Week ${FULL_TERM_WEEKS} is the due date, ${formatCalendarDay(engagementDueDate)}.`
		: `Week ${week} is ${formatCalendarDay(weekOfPregnancyDay(engagementDueDate, week))}.`;
}

export function invoiceAmountError(typed: string, leftCents: number): string | undefined {
	const cents = dollarsToCents(typed);
	if (cents === undefined || cents === 0) return 'Enter an amount to bill greater than $0.00';
	return cents > leftCents ? `Amount to bill must be ${formatAmount(leftCents)} or less` : undefined;
}

export function invoiceDueDateError(dueOn: string, today: string): string | undefined {
	if (dueOn.trim() === '') return 'Enter the day this Invoice is due';
	return dueOn < today ? "The due day can't be before today" : undefined;
}

export function invoiceDueWeekError(typed: string, engagementDueDate: string, today: string): string | undefined {
	const week = readInvoiceWeek(typed);
	if (week === undefined) return `Enter a week of pregnancy from ${MIN_INVOICE_WEEK} to ${MAX_INVOICE_WEEK}`;
	return weekOfPregnancyDay(engagementDueDate, week) < today
		? `Week ${week} is before today. Enter a later week or choose a date`
		: undefined;
}

export function canBillByWeek(engagementKind: string, engagementDueDate: string | undefined): engagementDueDate is string {
	return engagementKind === 'birth' && !!engagementDueDate;
}

/** Creates an Invoice against engagementId's current Contract, for
 * `amountCents` of it, or for everything not yet billed when none is
 * given (#2829). The BFF holds the total billed to the Contract's own
 * amount_cents, so no request can make Invoices disagree with the signed
 * Contract (#947). Whether Clients can pay this Practice at all is a
 * standing fact the caller already has (EngagementDetail.clientsCanPay,
 * #270) and checks before ever showing the form that calls this -- so a
 * refusal here (409, e.g. Stripe still not connected) is always thrown
 * like any other non-2xx response, with the response body text, never a
 * routed gate state.
 *
 * billingMode (#271) is read only the first time this Practice ever
 * raises an Invoice -- the backend ignores it once a mode is already
 * set, so callers pass it only from the inline "how does this Practice
 * bill?" ask InvoiceSection shows exactly then.
 *
 * due (#2828) names the day the Invoice falls due when it is not the one
 * the Practice's payment terms give; omitted, the terms decide. */
export async function createInvoice(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	billingMode?: BillingMode,
	due?: InvoiceDueChoice,
	amountCents?: number,
	notCoveredService?: string,
	hours?: InvoiceHoursChoice
): Promise<Invoice | RaisedInvoice> {
	const response = await fetcher(
		...routeRequest(RAISE, { practiceId, engagementId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ billingMode, amountCents, notCoveredService, hours, ...due })
		})
	);
	// refusalError, matching recordPayment below: InvoiceSection reads
	// PostInvoiceHandler's `details.billingMode` (#1775) onto the
	// billing-mode question, and apiErrorMessage would discard it.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(RAISE, response);
}

export const MEDICAID_REFUSAL =
	"Medicaid pays for this Client's care, so no Invoice can be raised for it. Medicaid-covered care costs the Client nothing.";
export const MEDICAID_OVERRIDE_REFUSED =
	"Only an Owner or Admin can say an Invoice is for a service Medicaid doesn't cover. Ask one of them to raise it.";

/**
Reads whether a Medicaid Payer refuses Invoices on the Engagement.
*/
export async function loadMedicaidBlock(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<MedicaidBlock> {
	const response = await fetcher(routePath(MEDICAID_BLOCK, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(MEDICAID_BLOCK, response);
}

/** Loads a Practice's current billing mode, undefined when it has never
 * chosen one (#271). Any Staff member may read this -- #270's own
 * reasoning for the sibling "can this Practice raise an Invoice at all"
 * fact. */
export async function loadBillingMode(fetcher: Fetcher, practiceId: string): Promise<BillingMode | undefined> {
	const response = await fetcher(routePath(READ_BILLING_MODE, { practiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	const body: PaymentsBillingModeView = await readRoute(READ_BILLING_MODE, response);
	return body.billingMode;
}

/** Changes a Practice's already-established billing mode -- Owner-only
 * (#271), unlike the first-ever set, which rides createInvoice's own
 * request. */
export async function setBillingMode(
	fetcher: Fetcher,
	practiceId: string,
	billingMode: BillingMode
): Promise<BillingMode> {
	const response = await fetcher(
		...routeRequest(SAVE_BILLING_MODE, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ billingMode })
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	const body: PaymentsSavedBillingMode = await readRoute(SAVE_BILLING_MODE, response);
	return body.billingMode;
}

/** Each PaymentMethod's label, in the words a Staff member reads -- one
 * table for the two forms that ask for one (recording a Payment, and
 * returning one by hand, #1009), so a fifth method cannot reach one form
 * and not the other. */
export const paymentMethodLabels: Readonly<Record<PaymentMethod, string>> = {
	check: 'Check',
	bank_transfer: 'Bank transfer',
	cash: 'Cash',
	other: 'Other'
};

/** The same four methods as RadioGroup options, in the order both forms
 * list them. */
const paymentMethodOption = (value: PaymentMethod) => ({ value, label: paymentMethodLabels[value] });
const [firstPaymentMethod, ...otherPaymentMethods] = Object.keys(paymentMethodLabels) as NonEmpty<PaymentMethod>;
export const paymentMethodOptions: NonEmpty<{ value: PaymentMethod; label: string }> = [
	paymentMethodOption(firstPaymentMethod),
	...otherPaymentMethods.map((method) => paymentMethodOption(method))
];

/**
/** What recordPayment sends: the method, an optional note (required by
 * the backend when method is "other"), and the date the recorder says
 * the money arrived ("YYYY-MM-DD"). The amount is never supplied -- it
 * is always the Invoice's own full amount (#271). */
export interface RecordPaymentInput {
	method: PaymentMethod;
	note?: string;
	paidOn: string;
}

/** Records a Payment that did not come through Stripe against invoiceId
 * (#271) -- Owner and Admin only; refused (409) unless the Invoice is
 * currently 'open'. It first cancels an unfinished card payment, and is
 * refused (409) while one is on its way; a Stripe-side failure (502)
 * fails the whole record closed and nothing is saved. */
export async function recordPayment(
	fetcher: Fetcher,
	practiceId: string,
	invoiceId: string,
	input: RecordPaymentInput
): Promise<Payment> {
	const response = await fetcher(
		...routeRequest(RECORD_PAYMENT, { practiceId, invoiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		})
	);
	// refusalError, not apiErrorMessage: #1038's field-level wiring in
	// InvoiceSection needs PostManualPaymentHandler's own `details` map
	// (#1037), which apiErrorMessage discards down to a single string.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(RECORD_PAYMENT, response);
}

/**
Emails the Client that an open Invoice is still to pay (#3299), Owner and Admin only, and resolves to what the Invoice now says about reminding. Throws with the refusal on a non-2xx response, such as one the same day.
*/
export async function remindInvoice(fetcher: Fetcher, practiceId: string, invoiceId: string): Promise<InvoiceReminding> {
	const response = await fetcher(...routeRequest(REMIND, { practiceId, invoiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(REMIND, response);
}

/** Reverses a manually recorded Payment (#945): a new, additive
 * payments row that nets paymentId's amount to zero and returns
 * invoiceId to 'open' once nothing covers it any more. Owner and Admin
 * only, matching recordPayment's own gate. Works on an Invoice raised
 * either way and sends nothing to Stripe. Refused (409) against an
 * Invoice that is not currently
 * 'paid', or against a Payment already reversed. reason is always
 * required. */
export async function reversePayment(
	fetcher: Fetcher,
	practiceId: string,
	invoiceId: string,
	paymentId: string,
	reason: string
): Promise<Payment> {
	const response = await fetcher(
		...routeRequest(REVERSE_PAYMENT, { practiceId, invoiceId, paymentId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason })
		})
	);
	// refusalError, matching recordPayment above: PostReversePaymentHandler's
	// blank-reason refusal carries a `reason` details entry (#945) that
	// apiErrorMessage would discard.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(REVERSE_PAYMENT, response);
}

/** What refundPayment sends (#1009). amountCents is supplied, unlike
 * recording a Payment: a partial Refund is the same shape as a full one.
 * method is required when the Payment was recorded by hand. On a card
 * Payment it is absent, and Stripe returns the money to the card, unless
 * the card refused it and the Practice returned it another way (#4703). */
export interface RefundPaymentInput {
	amountCents: number;
	method?: PaymentMethod;
	note?: string;
}

/** What an Owner or Admin reads before she confirms a Refund of a card
 * Payment (#1009): Stripe keeps its processing fee, and her account pays
 * it. Stated as a fact about what is about to happen -- WarningText, not
 * Notice -- and the amount she typed is never adjusted to cover it.
 * DoulaCloud takes no cut of a Client's money (no ApplicationFeeAmount
 * anywhere in the integration), so the fee is Stripe's alone. */
export const stripeRefundFeeWarning =
	"Stripe sends this money back to the Client's card. Stripe doesn't return its processing fee, so this Practice's Stripe account pays it. The Client gets back the full amount above.";

/** Returns money a Client paid (#1009): a new, additive payments row
 * with a negative amount pointing at paymentId. The Invoice stays
 * 'paid' -- the money arrived and the bill was settled; the Refund is a
 * separate fact. Owner and Admin only, matching recordPayment's gate.
 * Against a card Payment this refunds its PaymentIntent at Stripe
 * first, and a Stripe refusal (502) saves nothing. Refused (409) when the
 * Invoice is not 'paid', when paymentId was reversed, or when the amount
 * is more than is left to refund on it. */
export async function refundPayment(
	fetcher: Fetcher,
	practiceId: string,
	invoiceId: string,
	paymentId: string,
	input: RefundPaymentInput
): Promise<Payment> {
	const response = await fetcher(
		...routeRequest(REFUND_PAYMENT, { practiceId, invoiceId, paymentId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		})
	);
	// refusalError, matching recordPayment: the handler's field refusals
	// carry `amountCents`, `method` and `note` details entries.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(REFUND_PAYMENT, response);
}

/** voidInvoice and writeOffInvoice (#271) move an open Invoice
 * off the book without a Payment -- a mistyped amount, or one the
 * Practice has given up on collecting. Both are Owner/Admin only and
 * refused when the Invoice is not 'open' or a payment on it is on its way. */
async function transitionInvoice(
	fetcher: Fetcher,
	practiceId: string,
	invoiceId: string,
	action: 'void' | 'write-off'
): Promise<InvoiceTransition> {
	const route = action === 'void' ? VOID : WRITE_OFF;
	const response = await fetcher(
		...routeRequest(route, { practiceId, invoiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(route, response);
}

export function voidInvoice(fetcher: Fetcher, practiceId: string, invoiceId: string): Promise<InvoiceTransition> {
	return transitionInvoice(fetcher, practiceId, invoiceId, 'void');
}

export function writeOffInvoice(fetcher: Fetcher, practiceId: string, invoiceId: string): Promise<InvoiceTransition> {
	return transitionInvoice(fetcher, practiceId, invoiceId, 'write-off');
}

/** Formats amountCents as a USD currency string (e.g. "$150.00") for
 * display -- the only place cents-to-dollars conversion happens on read;
 * write-side conversion (dollars the Staff typed -> cents the BFF stores)
 * lives in InvoiceSection.svelte, next to the input it converts. Delegates
 * to money.ts's shared formatMoney (#285) rather than its own copy of the
 * same conversion. */
export function formatAmount(amountCents: number): string {
	return formatMoney(amountCents, 'USD');
}

/** The Invoice statuses the BFF stores verbatim, in the words a person
 * reads. Lives here rather than in InvoiceSection.svelte, where it
 * started, now that the Practice-wide list (#265) is a second consumer of
 * the same four words -- one Invoice must not be "Open" on one screen and
 * "Outstanding" on the next. An unknown status falls through to itself
 * rather than to a blank, so a status added later still reads. */
const invoiceStatusLabels: Record<string, string> = {
	open: 'Owed',
	paid: 'Paid',
	uncollectible: 'Written off',
	void: 'Void'
};

export function invoiceStatusLabel(status: string): string {
	return invoiceStatusLabels[status] ?? status;
}

/** The one Contract status an Invoice may be raised against -- mirrors
 * the Go BFF's one declaration of the precondition
 * (contracts.TransitionBill, api/internal/contracts/lifecycle.go, #275).
 * InvoiceSection derives from this rather than restating its own
 * comparison, so the screen and the API can't drift apart on which
 * Contract states are billable. */
export const billableContractStatus = 'signed';

/** The message InvoiceSection shows in place of the Create Invoice form
 * when the Contract's status isn't billableContractStatus -- #275's UI
 * side: the control is not offered, and the screen says why rather than
 * only hiding it. */
export function unbillableContractMessage(status: string): string {
	if (status === 'voided') {
		// The reader is the Staff member who would send it (#2221).
		return 'This Contract is voided. To invoice again, send a new Contract.';
	}
	return 'Invoicing is unavailable until the Client signs this Contract.';
}

export type RaiseBlock = 'refusal' | 'unbillable' | 'medicaid' | 'nothing' | 'cannot-pay';

export interface RaiseFacts {
	isRefused: boolean;
	contractStatus: string;
	isMedicaidBlocked: boolean;
	isNothingLeftToBill: boolean;
	billingMode: BillingMode | undefined;
	clientsCanPay: boolean;
}

export function raiseBlock(facts: RaiseFacts): RaiseBlock | undefined {
	if (facts.isRefused) return 'refusal';
	if (facts.contractStatus !== billableContractStatus) return 'unbillable';
	if (facts.isMedicaidBlocked) return 'medicaid';
	if (facts.isNothingLeftToBill) return 'nothing';
	if (facts.billingMode === 'stripe' && !facts.clientsCanPay) return 'cannot-pay';
	return undefined;
}

/** What a contractor Doula reads under her Invoice rows (#2094):
 * information, not an error. ADR-0008 (amended 2026-10-26) gives her each
 * Invoice's date and status and never its money, so the line says what
 * she sees, what she does not, and where the money that is hers is. */
export const contractorInvoicesMessage =
	"These are the Client's bills from this Practice. You see when each is due and where it stands, not amounts.";

/**
 * How raising an Invoice reads (#4758): it goes to the Client as it is made,
 * by email unless `notEmailed` says why none reaches them. The button's verb,
 * the line beside it, and what a Staff member reads once it is done, in a
 * status that takes focus (#2002, #2106).
 */
export function raiseInvoiceWords(who: string, notEmailed: string | undefined, invoice = 'Invoice'): { verb: 'Send' | 'Create'; line: string; done: string } {
	return notEmailed === undefined
		? { verb: 'Send', line: `Email to ${who} now`, done: `${invoice} sent to ${who} by email.` }
		: { verb: 'Create', line: `No email. ${notEmailed}`, done: `${invoice} created, not emailed. ${notEmailed}.` };
}

/** What a Staff member reads after Confirm and record works (#2241): the
 * form is gone, so a status that takes focus says what was written. */
export function paymentRecordedMessage(amountCents: number, method: PaymentMethod, paidOn: string): string {
	const how = paymentMethodLabels[method].toLowerCase();
	return `Payment of ${formatAmount(amountCents)} recorded: ${how}, received ${formatCalendarDay(paidOn)}.`;
}

/** What an Invoice row needs to say where it stands: its stored status
 * and the BFF's count of days late. `Invoice`, `ContractorInvoice` and
 * `PracticeInvoice` all carry both. */
export type InvoiceStanding = Pick<Invoice, 'status' | 'daysOverdue'> & Partial<Pick<Invoice, 'paymentProcessing'>>;

/**
What every Staff screen reads while a payment settles (#2225).
*/
export const PAYMENT_ON_ITS_WAY_STATUS = 'Payment on its way';

/**
Where Record payment would be while a payment settles (#2381).
*/
export const paymentOnItsWayLine = "You can record a payment by hand if this bank payment doesn't go through.";

/** The status every Staff screen shows for an Invoice (#2094, #2122):
 * the days overdue in place of Open once the BFF counts it late, because lateness
 * is the one status the stored value does not say. Every other status
 * reads through invoiceStatusLabel. The Engagement's Invoices section
 * reads it for every role.
 * Never the Client portal's: ADR-0038 keeps Overdue off it, and she
 * reads "Not yet paid" (clientInvoiceStatusLabel).
 *
 * A payment on its way (#2225) comes first, ahead of Overdue: the Client
 * has paid and the money is clearing, so calling the Invoice late or
 * merely open would say something the model does not hold. */
export function invoiceRowStatusLabel(invoice: InvoiceStanding): string {
	if (invoice.paymentProcessing) return PAYMENT_ON_ITS_WAY_STATUS;
	return invoice.daysOverdue > 0 ? overdueWords(invoice.daysOverdue) : invoiceStatusLabel(invoice.status);
}

/** What a paid Invoice's status says after "Paid" once money went back
 * (#3443), "$200.00 refunded": a refund in full reads the same, with the
 * amount, so the Staff table says what the portal's "returned to you" does. */
export function invoiceRefundedLine(invoice: InvoiceStanding & { refundedCents?: number }): string | undefined {
	const refunded = invoice.refundedCents ?? 0;
	if (invoice.status !== 'paid' || invoice.paymentProcessing || refunded <= 0) return undefined;
	return `${formatAmount(refunded)} refunded`;
}

type Stamp = NonNullable<Invoice['voided']>;

function stampFact(label: string, icon: IconName, { at, by }: Stamp, timeZone: string, said = label): RecordFact {
	const day = formatCalendarDayNear(dayIn(new Date(at), timeZone), timeZone);
	return { label, icon, value: `${said} ${day}${by ? ` by ${by}` : ''}`, datetime: at };
}

/**
The day an Invoice was sent and, where the reader is told, who sent it (#4606).
*/
export function invoiceSentWords({ raisedOn, sent }: Pick<Invoice, 'raisedOn' | 'sent'>, timeZone: string): string {
	return `Sent ${formatCalendarDayNear(raisedOn, timeZone)}${sent?.by ? ` by ${sent.by}` : ''}`;
}

/**
Who put an Invoice in the state it stands in by hand and when (#4462, #4515), as the facts its card and its panel both show.
*/
export function invoiceStampFacts(
	{ voided, writtenOff, paymentRecorded, paymentReversed }: Pick<Invoice, 'voided' | 'writtenOff' | 'paymentRecorded' | 'paymentReversed'>,
	timeZone: string
): RecordFact[] {
	return [
		...(paymentRecorded ? [stampFact('Payment recorded', 'check-circle', paymentRecorded, timeZone)] : []),
		...(paymentReversed ? [stampFact('Payment reversed', 'minus-circle', paymentReversed, timeZone)] : []),
		...(voided ? [stampFact('Voided', 'minus-circle', voided, timeZone)] : []),
		...(writtenOff ? [stampFact('Written off', 'minus-circle', writtenOff, timeZone)] : [])
	];
}

// Why no reminder can go to this Client, whichever Invoice it is about. The rest say when one can, or are said by the last reminder.
const REMINDER_BLOCKS: Partial<Record<ReminderWithheld, string>> = {
	not_invited: 'not invited to the portal',
	invite_lost: 'portal invite not open',
	no_access: 'no portal access',
	merged: 'Client record joined with another'
};

/**
The last reminder about an unpaid Invoice (#3299), and for a reader who may send one, what stands in the way of the next. An Invoice sent today says so already, so it has nothing to add.
*/
export function invoiceReminderFacts({ reminded, canRemindOn, remindWithheld }: InvoiceReminding, timeZone: string, canAct: boolean): RecordFact[] {
	const became = reminded && reminderDeliveryWords(reminded.delivery);
	const last = reminded && stampFact('Reminded', 'paper-plane-tilt', reminded, timeZone);
	const block = remindWithheld && REMINDER_BLOCKS[remindWithheld];
	return [
		...(last ? [{ ...last, value: [last.value, became].filter(Boolean).join(', ') }] : []),
		...(canAct && remindWithheld === 'reminded_today' && canRemindOn
			? [{ label: 'Next reminder', icon: 'calendar-blank' as const, value: `Next reminder from ${formatCalendarDayNear(canRemindOn, timeZone)}`, datetime: canRemindOn }]
			: []),
		...(canAct && block ? [{ label: 'Reminders', icon: 'minus-circle' as const, value: `No reminders: ${block}` }] : [])
	];
}

export const reminderOnItsWayMessage = (who: string): string => `Reminder on its way to ${who}.`;

/**
Each Refund of an Invoice, oldest first: the day, and who made it unless it came from the Practice's Stripe Dashboard. `sum` is what went back in all, where the screen does not say it elsewhere. Last, a Refund that never reached the Client (#1410), until another is made.
*/
export function invoiceRefundFacts({ refunds = [], refundFailed }: Pick<Invoice, 'refunds' | 'refundFailed'>, timeZone: string, sum?: string): RecordFact[] {
	const isOneLine = sum !== undefined && refunds.length === 1;
	return [
		...(sum && !isOneLine ? [{ label: 'Refunded', icon: 'hand-coins' as const, value: sum }] : []),
		...refunds.map((refund) => stampFact('Refunded', 'hand-coins', refund, timeZone, isOneLine ? sum : undefined)),
		...(refundFailed ? [stampFact('Refund failed', 'warning-circle', refundFailed, timeZone)] : [])
	];
}

/** Which Badge variant each status wears (#2059), kept beside the labels
 * so a status and its color are decided in one place. Owed (the stored
 * 'open') is neutral (#2891); Written off (the stored 'uncollectible') and
 * Void are settled, so they are neutral too (#4601), and so is an unknown
 * status. */
const invoiceStatusVariants: Record<string, 'success' | 'neutral'> = {
	open: 'neutral',
	paid: 'success',
	uncollectible: 'neutral'
};

export function invoiceStatusVariant(status: string): 'accent' | 'warning' | 'success' | 'error' | 'neutral' {
	return invoiceStatusVariants[status] ?? 'neutral';
}

/** The Badge variant beside invoiceRowStatusLabel: Overdue is the error,
 * so late money never shares a color with money merely owed. A payment on
 * its way is information, as Open is. */
export function invoiceRowStatusVariant(invoice: InvoiceStanding): 'accent' | 'warning' | 'success' | 'error' | 'neutral' {
	if (invoice.paymentProcessing) return 'accent';
	return invoice.daysOverdue > 0 ? 'error' : invoiceStatusVariant(invoice.status);
}

/** The Badge icon beside invoiceRowStatusLabel where it is not the variant's
 * own: Owed is neutral like Void, so it takes the receipt and the two are told
 * apart by more than the word (#2891). */
export function invoiceRowStatusIcon(invoice: InvoiceStanding): IconName | undefined {
	const isOwed = !invoice.paymentProcessing && invoice.daysOverdue <= 0 && invoice.status === 'open';
	return isOwed ? 'receipt' : undefined;
}

/**
 * Which of three readers meets "Clients cannot pay by card yet".
 */
export interface CardPaymentsReader {
	isOwner: boolean;
	isOwnerOrAdmin: boolean;
}

/** What a Practice that bills by card says while Stripe cannot take a
 * card yet (#270), in place of the Create Invoice form and above the
 * Invoices list, and the link that goes with it (#2200). It turns on the
 * reader, because what she can do about it does. An Owner connects
 * Stripe, so hers asks, in the landing card's words (#1589). An Admin
 * cannot (POST payments/connect is Owner-only) but reads Getting paid,
 * which says where it stands and lets her email the Owners (#917). Anyone
 * else cannot read Getting paid, so is told only who can. The role, not a
 * person, because a Practice may have more than one Owner. "By card",
 * because a Practice that bills by hand is paid without Stripe. */
export function cardPaymentsWait(reader: CardPaymentsReader): { message: string; linkLabel?: string } {
	if (reader.isOwner) {
		return {
			message: "Clients can't pay you by card yet. To take card payments, connect Stripe.",
			linkLabel: 'Connect Stripe in Settings'
		};
	}
	const message = "Clients can't pay this Practice by card yet. A Practice Owner has to connect Stripe.";
	return reader.isOwnerOrAdmin ? { message, linkLabel: 'Go to Settings' } : { message };
}

export function billingModeOptions({ clientsCanPay, isOwner }: { clientsCanPay: boolean; isOwner: boolean }): {
	value: BillingMode;
	label: string;
	description: string;
}[] {
	return [
		{
			value: 'stripe',
			label: 'Card or bank, through Stripe.',
			description: clientsCanPay
				? 'DoulaCloud sends the bill and the Client pays by card or bank account.'
				: `DoulaCloud sends the bill and the Client pays by card or bank account. ${isOwner ? 'Connect Stripe first, in Settings.' : 'A Practice Owner must connect Stripe first.'}`
		},
		{
			value: 'by_hand',
			label: 'By hand.',
			description: 'DoulaCloud sends the bill and this Practice collects the payment itself. You record each payment here.'
		}
	];
}

/** The error summary's entry when the first Invoice's billing-mode
 * question is answered "By card" while Stripe cannot take a card yet
 * (#2200). The entry links to Getting paid for a reader who can open it,
 * so the words name the place. */
export function cardPaymentsRefusal(reader: CardPaymentsReader): string {
	if (reader.isOwner) return 'Connect Stripe in Settings before Clients can pay by card';
	if (reader.isOwnerOrAdmin) {
		return 'A Practice Owner has to connect Stripe in Settings before Clients can pay by card';
	}
	return 'A Practice Owner has to connect Stripe before Clients can pay by card';
}

/**
How late money is, in the words every Staff screen uses: "12 days overdue" (DESIGN.md, "Money is said once").
*/
export function overdueWords(days: number): string {
	return `${days} ${days === 1 ? 'day' : 'days'} overdue`;
}

/**
The late part of what is owed and how late the oldest of it is, "$1,250, 34 days overdue", or undefined where nothing is late. The Clients card and the Client record both say it from here, so money not yet due never reads as late on either (#4600).
*/
export function lateMoneyWords({ overdueCents = 0, oldestOverdueDays = 0 }: { overdueCents?: number; oldestOverdueDays?: number }, format: (cents: number) => string): string | undefined {
	return overdueCents > 0 && oldestOverdueDays > 0 ? `${format(overdueCents)}, ${overdueWords(oldestOverdueDays)}` : undefined;
}

/**
 * An order the reader chose, in the words the result line ends on.
 */
export function invoiceOrderPhrase(name: string): string | undefined {
	const named = INVOICE_ORDER_NAMES.find((order) => order === name);
	return named && INVOICE_ORDERS[named].words;
}

/** Loads a Practice's payment terms. Any Staff member may read them --
 * she meets the due date on every Invoice she looks at. */
export async function loadPaymentTerms(fetcher: Fetcher, practiceId: string): Promise<PaymentTerms> {
	const response = await fetcher(routePath(READ_TERMS, { practiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(READ_TERMS, response);
}

/** Sets a Practice's payment terms -- Owner and Admin only. An Invoice
 * already raised keeps the terms it was billed under; this changes only
 * what the next one is due. */
export async function setPaymentTerms(
	fetcher: Fetcher,
	practiceId: string,
	netDays: number
): Promise<PaymentTerms> {
	const response = await fetcher(
		...routeRequest(SAVE_TERMS, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ netDays })
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SAVE_TERMS, response);
}

/** The narrowest and widest payment terms a Practice may set (#768).
 * These mirror the BFF's own bound (payments.maxPaymentTermsDays) and the
 * CHECK constraint in 00102_invoice_due_at.sql -- three statements of one
 * rule, because SQL, Go and TypeScript cannot share a constant. This is
 * the one the screen spends, so the form and its refusal message can
 * never disagree with each other. */
export const MIN_PAYMENT_TERMS_DAYS = 1;
export const MAX_PAYMENT_TERMS_DAYS = 365;

/** What a person reads when the terms she typed are not a usable number
 * of days. Word-for-word the BFF's own `MsgNetDaysOutOfRange`, so the
 * client-side refusal and the boundary's refusal are the same sentence
 * rather than two that merely mean the same thing. It follows the GOV.UK
 * error-message rules `formErrors.ts` is gated on: it starts with the
 * field's own noun and says what to do. */
export const netDaysOutOfRangeMessage = `Days to pay must be a whole number of days from ${MIN_PAYMENT_TERMS_DAYS} to ${MAX_PAYMENT_TERMS_DAYS}`;
