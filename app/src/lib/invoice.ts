/**
 * An Invoice billed against an Engagement's Contract, created via Stripe's
 * Invoicing API on behalf of the Practice's connected account (#79/#81).
 * Stripe hosts the payment page and emails the Client -- this module only
 * loads/creates the Invoice record DoulaCloud keeps, decoupled from
 * SvelteKit and the DOM so it can be unit-tested directly -- mirrors
 * contract.ts.
 */

import type { ClaimPaymentsPage } from './claimPayments.js';
import type { Fetcher } from './fetcher.js';
import type { ColumnOrder } from './headingOrder.js';
import type { IconName } from './components/atoms/Icon/manifest.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { formatCalendarDay, formatCalendarDayThisYear } from './dates.js';
import { refusalError } from './formErrors.js';
import { formatMoney } from './money.js';
import { sentPeriodQuery, sentPeriodWords, SENT_PERIOD_RULER, type SentDays, type SentPeriod } from './sentPeriod.js';

export interface Invoice {
	id: string;
	contractId: string;
	status: string;
	amountCents: number;
	currency: string;
	createdAt: string;
	/** The day this Invoice was paid (#1965), `YYYY-MM-DD`, absent while it
	 * is not paid: the day the recorder typed for a by-hand Payment, or the
	 * day a card Payment came in, in the Practice's own timezone. A
	 * calendar day, so it prints through `formatCalendarDay`. */
	paidOn?: string;
	/** A human-readable identifier (#271) -- a by-hand Invoice's own
	 * per-Practice sequence, or Stripe's own `number` -- so a check "for
	 * invoice ___" can be matched against it on paper. */
	reference: string;
	/** Which rail this Invoice was raised on (#271) -- fixed at creation,
	 * independent of the Practice's current billingMode. */
	billingMode: BillingMode;
	/** The day this Invoice falls due (#768, #1965), `YYYY-MM-DD`, in the
	 * Practice's own timezone. Fixed when the Invoice was raised: the day
	 * the person raising it chose, or by default the one the Practice's
	 * payment terms of that moment gave (#2828), so changing the terms or
	 * the Engagement's due date later never moves an Invoice already
	 * billed. */
	dueOn: string;
	/** The day this Invoice was raised (#2146), `YYYY-MM-DD`, in the
	 * Practice's own timezone: the same day a contractor's row carries as
	 * `ContractorInvoice.raisedOn`, so every Staff reader of one Invoice
	 * reads one Sent day. */
	raisedOn: string;
	/** The Payment currently covering this Invoice (#945), if any --
	 * present only while status is 'paid' via a Payment nothing has
	 * reversed. What reversePayment's and refundPayment's own paymentId
	 * argument needs. Since #1009 a card Payment Stripe collected appears
	 * here too, because a Refund can reach one. */
	activePaymentId?: string;
	/** That Payment's kind (#1009), present whenever activePaymentId is:
	 * 'stripe' for a card Payment Stripe collected, 'manual' for one
	 * recorded by hand. A Stripe-backed Invoice can carry either, so the
	 * rail alone cannot say which questions a Refund must ask. */
	activePaymentKind?: ActivePaymentKind;
	/** How a by-hand Payment was made, and what its recorder wrote
	 * (#2241): present only when activePaymentKind is 'manual'. */
	activePaymentMethod?: PaymentMethod;
	activePaymentNote?: string;
	/** How much of this Invoice has been returned to the Client (#1009),
	 * as a positive number -- 0 when nothing has. The status stays 'paid'
	 * after a Refund, exactly as Stripe's own does, so this is the only
	 * field that says money went back. */
	refundedCents: number;
	/** How much may still be returned against activePaymentId, and 0 when
	 * nothing may: the BFF asks the same Invoice transition and Payment act
	 * its refund route asks, so "Refund payment" is offered exactly when the
	 * route would take it, and the form caps the amount here. */
	refundableCents: number;
	/** Whether activePaymentId may be reversed, by the same declarations
	 * its reverse route asks (a by-hand Payment on a by-hand Invoice that
	 * no money has gone back against). */
	reversible: boolean;
	/** How many whole days in the Practice's own timezone this Invoice is
	 * past `dueOn` (#1965, #2122), and 0 when it is not overdue or not
	 * open. The BFF counts it once, by one rule, for every Staff list that
	 * carries an Invoice, so one Invoice reads Overdue on every Staff
	 * screen or on none. */
	daysOverdue: number;
	/** True while a payment on this open Invoice is on its way (#2225) --
	 * a bank payment, for days. The status stays 'open', as Stripe keeps
	 * it. The BFF always sends it; a fixture that leaves it out reads as
	 * nothing on its way. */
	paymentProcessing?: boolean;
}

/** One Invoice as a contractor Doula reads it on her own Engagement
 * (#2094, ADR-0008's amendment of 2026-10-26): its days and its status,
 * and no money at all. A type of its own, not `Invoice` with fields left
 * out, because the BFF sends her a struct with no money field
 * (`payments.ContractorInvoiceView`), and this type must not claim one. */
export interface ContractorInvoice {
	id: string;
	status: string;
	/** The day the Invoice was raised, `YYYY-MM-DD`, in the Practice's own
	 * timezone. */
	raisedOn: string;
	dueOn: string;
	paidOn?: string;
	/** The count `Invoice.daysOverdue` carries, copied by the BFF rather
	 * than counted again. */
	daysOverdue: number;
	/** `Invoice.paymentProcessing`: a status, never an amount, so hers to
	 * read (#2225). */
	paymentProcessing?: boolean;
}

/** The two kinds of Payment that can cover an Invoice -- see
 * Invoice.activePaymentKind. */
export type ActivePaymentKind = 'stripe' | 'manual';

/** A Practice's choice of billing rail (#271): Stripe-hosted Invoicing,
 * or an Invoice the Practice raises and collects by hand. */
export type BillingMode = 'stripe' | 'by_hand';

/** One row of the Practice-wide Invoice list (#265) -- the same Invoice,
 * plus who it is for and the Engagement it is a way in to. It extends
 * `Invoice` rather than replacing it because the wire shape really is a
 * superset here; the BFF keeps its own PracticeInvoiceView a separate
 * struct only because Go has no such extension, and neither list should
 * be able to quietly grow the other's fields. `clientName` is her
 * preferred name, the one every screen uses.
 *
 * Less refundableCents and reversible: that list offers no act on a
 * Payment. Its refundedCents (#2746) is the Engagement's own figure, so
 * the rows that say refunded add up to the book's refundedCents. */
export interface PracticeInvoice extends Omit<Invoice, 'refundableCents' | 'reversible'> {
	engagementId: string;
	clientName: string;
	engagementKind: 'birth' | 'postpartum';
}

/** A page of the Practice-wide Invoice list, with the whole book's
 * totals alongside -- outstanding (billed and not yet collected) and
 * paid. The totals are of every Invoice at the Practice, never of the
 * page, so they do not change as the reader pages. Mirrors the Go BFF's
 * PracticeInvoicesResponse (api/internal/payments/practice_invoices.go). */
export interface PracticeInvoicePage {
	items: PracticeInvoice[];
	nextCursor?: string;
	hasMore: boolean;
	outstandingCents: number;
	outstandingCount: number;
	/**
	 * Every Invoice in the book, whatever its status (#2746).
	 */
	invoiceCount: number;
	/**
	 * What was billed (#2871): the Invoices sent that still stand, open, paid
	 * or written off; never a void one.
	 */
	billedCents: number;
	billedCount: number;
	/** Every 'paid' Invoice's full amount -- settled bills. A refunded
	 * Invoice stays 'paid', so it still counts here in full; what went
	 * back is refundedCents beside it. */
	paidCents: number;
	/**
	Every Refund across the book (#1009), as a positive number.
	*/
	refundedCents: number;
	/** The part of the outstanding book that is past its due date (#768)
	 * -- a narrowing of the two figures above, never a book beside them,
	 * so an overdue Invoice is counted in both. Whole-book, like every
	 * total here. */
	overdueCents: number;
	overdueCount: number;
	/**
	The stored fact the Practice session carries (#2311).
	*/
	clientsCanPay: boolean;
}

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
 * The first page of every group, read together.
 */
export interface PracticeInvoiceGroupsData {
	groups: InvoiceGroupPages;
	/**
	 * What payers paid (#3477), read beside the groups for an Owner or an
	 * Admin; it resolves to nothing when the read fails, so the groups never
	 * wait on it or fail with it.
	 */
	payerPayments?: Promise<ClaimPaymentsPage | undefined>;
}

/**
 * The group an Invoice is drawn in, by the rule the BFF splits the book by.
 */
export function invoiceGroupOf(invoice: Pick<PracticeInvoice, 'status' | 'daysOverdue'>): InvoiceGroup {
	if (invoice.status === 'paid') return 'paid';
	if (invoice.status !== 'open') return 'closed';
	return invoice.daysOverdue > 0 ? 'overdue' : 'owed';
}

/**
 * The short line under a name in the list: how late, when payment is due,
 * or when it was paid. A closed Invoice says its state.
 */
export function invoiceRowLine(invoice: PracticeInvoice, group: InvoiceGroup, timeZone: string): string {
	if (invoice.paymentProcessing) return PAYMENT_ON_ITS_WAY_STATUS;
	if (group === 'overdue') return `${invoice.daysOverdue} ${invoice.daysOverdue === 1 ? 'day' : 'days'}`;
	if (group === 'paid' && invoice.paidOn) return `Paid ${formatCalendarDayThisYear(invoice.paidOn, timeZone)}`;
	if (group === 'owed') return `Due ${formatCalendarDayThisYear(invoice.dueOn, timeZone)}`;
	return invoiceStatusLabel(invoice.status);
}

/**
 * The view an address names: `?show=unpaid` or `?show=overdue`, which is
 * also what the filter bar's radios submit with no script running.
 */
export function invoicesViewOf(search: Pick<URLSearchParams, 'get'>): InvoicesView {
	const shown = search.get('show');
	return shown === 'unpaid' || shown === 'overdue' ? shown : 'all';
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

/**
 * The order the BFF reads a view in when no order is named.
 */
export function invoiceViewOrder(view: InvoicesView): NamedInvoiceOrder {
	return view === 'all' ? 'sent-newest' : 'due-earliest';
}

/**
 * The order an address names for a view: an unknown name, and the name of
 * the view's own order, are the empty order, so a link never carries what
 * the view does anyway.
 */
export function invoiceOrderOf(search: Pick<URLSearchParams, 'get'>, view: InvoicesView): InvoiceOrder {
	const named = search.get('order');
	const order = INVOICE_ORDER_NAMES.find((name) => name === named);
	return order ? orderForView(order, view) : '';
}

/**
 * An order as the view carries it: the view's own order is the empty one.
 */
export function orderForView(order: InvoiceOrder, view: InvoicesView): InvoiceOrder {
	return order === invoiceViewOrder(view) ? '' : order;
}

/**
 * The Order select's options for a view: the empty one says the view's own
 * order in words, and the other five follow; the view's own is not offered
 * twice.
 */
export function invoiceOrderOptions(view: InvoicesView): { value: InvoiceOrder; label: string }[] {
	const own = invoiceViewOrder(view);
	return [
		{ value: '', label: INVOICE_ORDERS[own].label },
		...INVOICE_ORDER_NAMES
			.filter((order) => order !== own)
			.map((order) => ({ value: order, label: INVOICE_ORDERS[order].label }))
	];
}

/**
 * The column an order sorts on, for the table's header.
 */
export function invoiceOrderedBy(order: InvoiceOrder, view: InvoicesView): { column: string; direction: 'ascending' | 'descending' } {
	const { column, direction } = INVOICE_ORDERS[order || invoiceViewOrder(view)];
	return { column, direction };
}

/**
 * The orders each column's heading asks for (#2955); the first for a column is what a press asks for.
 */
export const INVOICE_COLUMN_ORDERS: readonly ColumnOrder[] = INVOICE_ORDER_NAMES.map((order) => ({
	order,
	column: INVOICE_ORDERS[order].column,
	direction: INVOICE_ORDERS[order].direction
}));

/**
 * The query string that names a view and an order, empty for the whole
 * book in its own order.
 */
export function invoicesViewQuery(view: InvoicesView, order: InvoiceOrder = '', period?: SentPeriod): string {
	const query = new URLSearchParams();
	if (view !== 'all') query.set('show', view);
	if (order) query.set('order', order);
	for (const [name, value] of sentPeriodQuery(period)) query.set(name, value);
	const text = query.toString();
	return text ? `?${text}` : '';
}

/** What the Practice-wide Invoice route's `load` hands its page: one page
 * of the book, plus which view it was read under (#768, #2746). The view
 * lives in the URL rather than in the page's memory, and every later page
 * has to ask for the same one. */
export interface PracticeInvoiceListData extends PracticeInvoicePage {
	view: InvoicesView;
	order: InvoiceOrder;
	/**
	 * The period the address named, and the two days it was read as in the
	 * Practice's zone (#2871), which every later page asks for again.
	 */
	period?: SentPeriod;
	days?: SentDays;
	now?: Date;
	/**
	 * What payers paid in the same days (#3477), read beside the list for an
	 * Owner or an Admin; it resolves to nothing when the read fails, so the
	 * Client totals never wait on it or fail with it.
	 */
	payerPayments?: Promise<ClaimPaymentsPage | undefined>;
}

/** The Practice-wide Invoice list's path -- exported so the route's
 * `load` can call `apiFetch` on it directly and handle 401/403 the way
 * SvelteKit needs (see the billing route's `+page.ts` for why a
 * role-gated read loads there rather than in `onMount`). */
export function practiceInvoicesPath(
	practiceId: string,
	cursor?: string,
	view: InvoicesView | InvoiceGroup = 'all',
	order: InvoiceOrder = '',
	days?: SentDays
): string {
	const path = `/api/practices/${practiceId}/invoices`;
	const query = new URLSearchParams();
	if (view !== 'all') {
		query.set(view, 'true');
	}
	if (order) {
		query.set('order', order);
	}
	if (days) {
		query.set('sentFrom', days.from);
		query.set('sentTo', days.to);
	}
	if (cursor) {
		query.set('cursor', cursor);
	}
	const search = query.toString();
	return search ? `${path}?${search}` : path;
}

/** Loads one page of the Practice's Invoices in a view. A search -- a
 * reference, or a Client's name -- makes it a POST with the view and the
 * cursor in the body (#2746): a Client's name is in no URL, so in no log
 * (#1829). Throws with the response body text on a non-2xx response --
 * the route's `load` maps status codes to SvelteKit errors before
 * calling this, so a throw here is only ever an unexpected failure. */
export async function loadPracticeInvoices(
	fetcher: Fetcher,
	practiceId: string,
	cursor?: string,
	view: InvoicesView | InvoiceGroup = 'all',
	search = '',
	order: InvoiceOrder = '',
	days?: SentDays
): Promise<PracticeInvoicePage> {
	const response = search
		? await fetcher(`/api/practices/${practiceId}/invoices/list`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					view,
					search,
					cursor: cursor ?? '',
					...(order && { order }),
					...(days && { sentFrom: days.from, sentTo: days.to })
				})
			})
		: await fetcher(practiceInvoicesPath(practiceId, cursor, view, order, days));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return response.json();
}

/**
 * The first page of every group, under one search, read together. Each
 * group pages on its own afterward, through `loadPracticeInvoices`.
 */
export async function loadInvoiceGroups(fetcher: Fetcher, practiceId: string, search = ''): Promise<InvoiceGroupPages> {
	const pages = await Promise.all(
		INVOICE_GROUPS.map((group) => loadPracticeInvoices(fetcher, practiceId, undefined, group, search))
	);
	return Object.fromEntries(INVOICE_GROUPS.map((group, index) => [group, pages[index]!])) as InvoiceGroupPages;
}

function invoicesPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/contract/invoices`;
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
): Promise<{ invoices: Invoice[]; billing?: ContractBilling; owed?: OwedSummary }> {
	const response = await fetcher(invoicesPath(practiceId, engagementId));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const body: { items: Invoice[]; contractBilling?: ContractBilling; owed?: OwedSummary } = await response.json();
	return { invoices: body.items, billing: body.contractBilling, owed: body.owed };
}

/** What every open Invoice of the Engagement adds up to (#2755), over all of
 * them and not the first page. Absent from a contractor's read. */
export interface OwedSummary {
	owedCents: number;
	overdueCents: number;
	nextDueOn?: string;
	oldestOverdueOn?: string;
}

/** How much of the current Contract's price its Invoices have billed
 * (#2829): every Invoice that is not void counts, a written-off one
 * included, and `unbilledCents` is what an Invoice raised now may bill. */
export interface ContractBilling {
	priceCents: number;
	billedCents: number;
	unbilledCents: number;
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
): Promise<{ invoices: ContractorInvoice[]; hasUnbilled: boolean; open: ContractorOpenSummary }> {
	const response = await fetcher(invoicesPath(practiceId, engagementId));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const body: {
		items: ContractorInvoice[];
		hasUnbilled: boolean;
		openCount: number;
		overdueCount: number;
		nextDueOn?: string;
	} = await response.json();
	return {
		invoices: body.items,
		hasUnbilled: body.hasUnbilled,
		open: { openCount: body.openCount, overdueCount: body.overdueCount, nextDueOn: body.nextDueOn }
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

/**
 * The calendar day `at` falls on in `timeZone`, `YYYY-MM-DD`.
 */
export function calendarDayIn(timeZone: string, at: Date): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone }).format(at);
}

/** The day an Invoice raised at `now` falls due on `netDays` of payment
 * terms: a day is 24 hours counted from the instant it is raised, read as
 * a day in the Practice's zone, as the BFF's `DueAfterTerms` and
 * `practiceDay` read it. */
export function termsDueDay(timeZone: string, now: Date, netDays: number): string {
	return calendarDayIn(timeZone, new Date(now.getTime() + netDays * 24 * 60 * 60 * 1000));
}

/** The day gestational week `week` begins on, from an Engagement's due
 * date: week 40 is the due date itself and week N is 40 - N weeks before
 * it, the rule the BFF's `oncall.WeekStart` counts with. Calendar-day
 * arithmetic, so no zone can move it. */
export function weekOfPregnancyDay(dueDate: string, week: number): string {
	const [year, month, day] = dueDate.split('-').map(Number);
	const start = new Date(Date.UTC(year!, month! - 1, day! - 7 * (FULL_TERM_WEEKS - week)));
	return start.toISOString().slice(0, 10);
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
	notCoveredService?: string
): Promise<Invoice> {
	const response = await fetcher(invoicesPath(practiceId, engagementId), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ billingMode, amountCents, notCoveredService, ...due })
	});
	// refusalError, matching recordPayment below: InvoiceSection reads
	// PostInvoiceHandler's `details.billingMode` (#1775) onto the
	// billing-mode question, and apiErrorMessage would discard it.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return response.json();
}

/**
What a Medicaid Payer does to raising an Invoice here (#3478).
*/
export interface MedicaidBlock {
	blocked: boolean;
	program?: string;
	/** Whether the reader may state that an Invoice is for a service the
	 * program does not cover: an Owner only. */
	canOverride: boolean;
	/**
	The program's list of services it does not cover.
	*/
	notCovered: string[];
}

export const MEDICAID_REFUSAL =
	"Medicaid pays for this Client's care, so no Invoice can be raised for it. Medicaid-covered care costs the Client nothing.";
export const MEDICAID_OWNER_ONLY =
	'Only an Owner can say an Invoice is for a service Medicaid does not cover. Ask an Owner to raise it.';

/**
Reads whether a Medicaid Payer refuses Invoices on the Engagement.
*/
export async function loadMedicaidBlock(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<MedicaidBlock> {
	const response = await fetcher(`${invoicesPath(practiceId, engagementId)}/medicaid-block`);
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return response.json();
}

function billingModePath(practiceId: string): string {
	return `/api/practices/${practiceId}/payments/billing-mode`;
}

/** Loads a Practice's current billing mode, undefined when it has never
 * chosen one (#271). Any Staff member may read this -- #270's own
 * reasoning for the sibling "can this Practice raise an Invoice at all"
 * fact. */
export async function loadBillingMode(fetcher: Fetcher, practiceId: string): Promise<BillingMode | undefined> {
	const response = await fetcher(billingModePath(practiceId));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const body: { billingMode?: BillingMode } = await response.json();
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
	const response = await fetcher(billingModePath(practiceId), {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ billingMode })
	});
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const body: { billingMode: BillingMode } = await response.json();
	return body.billingMode;
}

/** The closed set of ways a manually recorded Payment (#271) arrived.
 * "other" requires a note -- see RecordPaymentInput. */
export type PaymentMethod = 'check' | 'bank_transfer' | 'cash' | 'other';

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
export const paymentMethodOptions = (Object.keys(paymentMethodLabels) as PaymentMethod[]).map((value) => ({
	value,
	label: paymentMethodLabels[value]
}));

/**
One payments row -- a manually recorded Payment (as returned by
recordPayment), its reversal (#945, as returned by reversePayment), or a
Refund of it (#1009, as returned by refundPayment). targetPaymentId is
set on a reversal and on a Refund; reason only on a reversal; method and
note on a manually recorded Payment and on a Refund the Practice sent
back herself.
*/
export interface Payment {
	id: string;
	invoiceId: string;
	/** The row's own kind, so a Refund is never inferred from a negative
	 * amount, which it shares with a reversal. */
	kind: 'manual' | 'reversal' | 'refund';
	amountCents: number;
	method?: PaymentMethod;
	note?: string;
	targetPaymentId?: string;
	reason?: string;
	paidAt: string;
	createdAt: string;
}

/** What recordPayment sends: the method, an optional note (required by
 * the backend when method is "other"), and the date the recorder says
 * the money arrived ("YYYY-MM-DD"). The amount is never supplied -- it
 * is always the Invoice's own full amount (#271). */
export interface RecordPaymentInput {
	method: PaymentMethod;
	note?: string;
	paidOn: string;
}

function invoiceActionPath(practiceId: string, invoiceId: string, action: string): string {
	return `/api/practices/${practiceId}/invoices/${invoiceId}/${action}`;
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
	const response = await fetcher(invoiceActionPath(practiceId, invoiceId, 'payments'), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(input)
	});
	// refusalError, not apiErrorMessage: #1038's field-level wiring in
	// InvoiceSection needs PostManualPaymentHandler's own `details` map
	// (#1037), which apiErrorMessage discards down to a single string.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return response.json();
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
		`${invoiceActionPath(practiceId, invoiceId, 'payments')}/${paymentId}/reverse`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason })
		}
	);
	// refusalError, matching recordPayment above: PostReversePaymentHandler's
	// blank-reason refusal carries a `reason` details entry (#945) that
	// apiErrorMessage would discard.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return response.json();
}

/** What refundPayment sends (#1009). amountCents is supplied, unlike
 * recording a Payment: a partial Refund is the same shape as a full one.
 * method is required when the Payment was recorded by hand and must be
 * absent when it was a card Payment -- Stripe returns that money itself,
 * so there is no way the Practice sent it back to name. */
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
	"Stripe sends this money back to the Client's card. Stripe does not return its processing fee, so this Practice's Stripe account pays it. The Client gets back the full amount above.";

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
	const response = await fetcher(`${invoiceActionPath(practiceId, invoiceId, 'payments')}/${paymentId}/refund`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(input)
	});
	// refusalError, matching recordPayment: the handler's field refusals
	// carry `amountCents`, `method` and `note` details entries.
	if (!response.ok) {
		throw await refusalError(response);
	}
	return response.json();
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
): Promise<{ status: string }> {
	const response = await fetcher(invoiceActionPath(practiceId, invoiceId, action), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: '{}'
	});
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return response.json();
}

export function voidInvoice(fetcher: Fetcher, practiceId: string, invoiceId: string): Promise<{ status: string }> {
	return transitionInvoice(fetcher, practiceId, invoiceId, 'void');
}

export function writeOffInvoice(fetcher: Fetcher, practiceId: string, invoiceId: string): Promise<{ status: string }> {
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

/** Which Badge variant each status wears (#2059), kept beside the labels
 * so a status and its color are decided in one place. Owed (the stored
 * 'open') is money not yet due, which asks nothing of the reader, so it is
 * neutral (#2891); it turns red as Overdue when it is late. Written off (the
 * stored 'uncollectible') is a collection that failed, so it is the error
 * (red means late or failed, and nothing else); Void is settled with no
 * money moving, so it is neutral. An unknown status is neutral
 * too. */
const invoiceStatusVariants: Record<string, 'success' | 'error' | 'neutral'> = {
	open: 'neutral',
	paid: 'success',
	uncollectible: 'error'
};

export function invoiceStatusVariant(status: string): 'accent' | 'warning' | 'success' | 'error' | 'neutral' {
	return invoiceStatusVariants[status] ?? 'neutral';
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

/** What a contractor Doula reads under her Invoice rows (#2094):
 * information, not an error. ADR-0008 (amended 2026-10-26) gives her each
 * Invoice's date and status and never its money, so the line says what
 * she sees, what she does not, and where the money that is hers is. */
export const contractorInvoicesMessage =
	"These are the Client's bills from this Practice. You see when each is due and where it stands, not amounts.";

/** What a Staff member reads after Create Invoice works (#2002, #2106):
 * the press closed the form or the button she pressed, so a status that
 * takes focus says it worked, above the row it added. */
export const invoiceCreatedMessage = 'Invoice created.';

/** What a Staff member reads after Confirm and record works (#2241): the
 * form is gone, so a status that takes focus says what was written. */
export function paymentRecordedMessage(amountCents: number, method: PaymentMethod, paidOn: string): string {
	const how = paymentMethodLabels[method].toLowerCase();
	return `Payment of ${formatAmount(amountCents)} recorded: ${how}, received ${formatCalendarDay(paidOn)}.`;
}

/** What an Invoice row needs to say where it stands: its stored status
 * and the BFF's count of days late. `Invoice`, `ContractorInvoice` and
 * `PracticeInvoice` all carry both. */
export type InvoiceStanding = Pick<Invoice, 'status' | 'daysOverdue' | 'paymentProcessing'>;

/**
What every Staff screen reads while a payment settles (#2225).
*/
export const PAYMENT_ON_ITS_WAY_STATUS = 'Payment on its way';

/**
Where Record payment would be while a payment settles (#2381).
*/
export const paymentOnItsWayLine = 'You can record a payment by hand if this bank payment does not go through.';

/** The status every Staff screen shows for an Invoice (#2094, #2122):
 * Overdue in place of Open once the BFF counts it late, because lateness
 * is the one status the stored value does not say. Every other status
 * reads through invoiceStatusLabel. The Engagement's Invoices section
 * reads it for every role; the Clients and Invoices lists say the same
 * state after an amount through invoiceStateWord (#2746), so one Invoice
 * cannot read late on one Staff screen and Open on the next.
 * Never the Client portal's: ADR-0038 keeps Overdue off it, and she
 * reads "Not yet paid" (clientInvoiceStatusLabel).
 *
 * A payment on its way (#2225) comes first, ahead of Overdue: the Client
 * has paid and the money is clearing, so calling the Invoice late or
 * merely open would say something the model does not hold. */
export function invoiceRowStatusLabel(invoice: InvoiceStanding): string {
	if (invoice.paymentProcessing) return PAYMENT_ON_ITS_WAY_STATUS;
	return invoice.daysOverdue > 0 ? 'Overdue' : invoiceStatusLabel(invoice.status);
}

/** What a paid Invoice's status says after "Paid" once money went back
 * (#3443), "$200.00 refunded": a refund in full reads the same, with the
 * amount, so the Staff table says what the portal's "returned to you" does. */
export function invoiceRefundedLine(invoice: InvoiceStanding & { refundedCents?: number }): string | undefined {
	const refunded = invoice.refundedCents ?? 0;
	if (invoice.status !== 'paid' || invoice.paymentProcessing || refunded <= 0) return undefined;
	return `${formatAmount(refunded)} refunded`;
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

/** Whether a Staff list says an Invoice's state after its amount as a badge,
 * and in which color (DESIGN.md, "Money is said once"): the Engagement's
 * own color, kept only where it asks something of the reader -- red overdue
 * or written off. Every other state, owed not yet due included (#2891), is a
 * plain word, so it has none. The Clients list and the Invoices list both
 * read it (#2746). */
export function invoiceStateBadge(invoice: InvoiceStanding): 'error' | undefined {
	return invoiceRowStatusVariant(invoice) === 'error' ? 'error' : undefined;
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
			message: 'Clients cannot pay you by card yet. To take card payments, connect Stripe.',
			linkLabel: 'Connect Stripe on Getting paid'
		};
	}
	const message = 'Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.';
	return reader.isOwnerOrAdmin ? { message, linkLabel: 'Go to Getting paid' } : { message };
}

/** The error summary's entry when the first Invoice's billing-mode
 * question is answered "By card" while Stripe cannot take a card yet
 * (#2200). The entry links to Getting paid for a reader who can open it,
 * so the words name the place. */
export function cardPaymentsRefusal(reader: CardPaymentsReader): string {
	if (reader.isOwner) return 'Connect Stripe on Getting paid before Clients can pay by card';
	if (reader.isOwnerOrAdmin) {
		return 'A Practice Owner has to connect Stripe on Getting paid before Clients can pay by card';
	}
	return 'A Practice Owner has to connect Stripe before Clients can pay by card';
}

/** The message InvoiceSection shows in place of the Create Invoice form
 * when the Client has no email on file (#270) -- moved ahead of the
 * submit attempt that used to be the only place this was discovered,
 * per #255's own principle: state it as standing information rather than
 * only as feedback after a Send. */
export const clientHasNoEmailMessage = 'This Client has no email address on file. Add one before creating an Invoice.';

/** The state an Invoice's amount is said with, in the words every Staff
 * list puts after it (DESIGN.md, "Money is said once"): "owed", "paid",
 * "void", "written off", and "12 days overdue" once the BFF counts it late
 * (#1965), so the Clients list and the Invoices list say one Invoice's
 * lateness alike. A payment on its way comes first, in the Engagement's
 * Invoices section's words. */
export function invoiceStateWord(
	invoice: Pick<InvoiceStanding, 'status' | 'daysOverdue'> & { paymentProcessing?: boolean }
): string {
	if (invoice.paymentProcessing) return PAYMENT_ON_ITS_WAY_STATUS.toLowerCase();
	const late = invoice.daysOverdue;
	if (late > 0) return `${late} ${late === 1 ? 'day' : 'days'} overdue`;
	return invoiceStatusLabel(invoice.status).toLowerCase();
}

/** What a Staff list's Money cell says after an Invoice's amount, and the
 * badge it takes, if any (`MoneyAmount`): the Clients list and the Invoices
 * list say one Invoice alike. A paid Invoice some of which went back says
 * it was paid and how much went back, "paid, $300.00 refunded", so the rows
 * that say refunded add up to "Of that, refunded"; `refund` is that second
 * fact alone, for a card whose date line already says "Paid". */
export function invoiceMoneyState(
	invoice: InvoiceStanding & { refundedCents?: number }
): { word: string; variant?: 'error'; refund?: string } {
	const refunded = invoice.refundedCents ?? 0;
	if (invoice.status === 'paid' && !invoice.paymentProcessing && refunded > 0) {
		const refund = `${formatAmount(refunded)} refunded`;
		return { word: `paid, ${refund}`, refund };
	}
	return { word: invoiceStateWord(invoice), variant: invoiceStateBadge(invoice) };
}

/** The one day the Invoices list's Date cell says for a row (#768, #2746):
 * the day payment is due while it can still be paid, and the day it was
 * paid once it is. A void or written-off Invoice has neither.
 *
 * "Payment due", never a bare "due": in this domain a due date is the
 * pregnancy's (ADR-0015), and the two must not share a word. */
export function invoiceDateLine(
	invoice: Pick<PracticeInvoice, 'status' | 'dueOn' | 'paidOn'>
): { lead: 'Paid' | 'Payment due'; day: string; on: string } | undefined {
	if (invoice.paidOn) return { lead: 'Paid', day: formatCalendarDay(invoice.paidOn), on: invoice.paidOn };
	if (invoice.status === 'open') {
		return { lead: 'Payment due', day: formatCalendarDay(invoice.dueOn), on: invoice.dueOn };
	}
	return undefined;
}

const VIEW_ORDER: Record<InvoicesView, string> = {
	all: 'newest first',
	unpaid: 'earliest payment due first',
	overdue: 'longest overdue first'
};

/**
 * An order the reader chose, in the words the result line ends on.
 */
export function invoiceOrderPhrase(name: string): string | undefined {
	const named = INVOICE_ORDER_NAMES.find((order) => order === name);
	return named && INVOICE_ORDERS[named].words;
}

// The words the line ends on: the view's own, or the order the reader chose.
function orderWords(view: InvoicesView, order: InvoiceOrder): string {
	return order === '' ? VIEW_ORDER[view] : INVOICE_ORDERS[order].words;
}

/**
 * The Invoices list's result line, the status of its filter bar (#2746):
 * how many rows are on screen, of how many the view holds, which view, and
 * in what order. `shown` grows with each "Load more", so the line says how
 * far through the list the reader is.
 *
 * A search (a reference, or a Client's name) is said in the line, in the
 * words typed. The book's counts are not counts of what matched, so a
 * searched line says no "of how many".
 */
export function invoicesResultSummary(
	view: InvoicesView,
	shown: number,
	hasMore: boolean,
	counts: Pick<PracticeInvoicePage, 'invoiceCount' | 'outstandingCount' | 'overdueCount'>,
	search = '',
	order: InvoiceOrder = '',
	days?: SentDays
): string {
	const words = orderWords(view, order);
	const kind = view === 'all' ? '' : `${view} `;
	const sent = days ? ` sent ${sentPeriodWords(days)}` : '';
	if (search) {
		if (shown === 0) return `No ${kind}Invoice${sent} matches "${search}".`;
		const matching = `matching "${search}"`;
		if (hasMore) return `Showing the first ${shown} ${kind}Invoices${sent} ${matching}, ${words}.`;
		if (shown === 1) return `Showing 1 ${kind}Invoice${sent} ${matching}, ${words}.`;
		return `Showing ${shown} ${kind}Invoices${sent} ${matching}, ${words}.`;
	}
	if (shown === 0) {
		if (days) return `No ${kind}Invoices${sent}.`;
		return view === 'all' ? 'No Invoices yet.' : `No Invoice is ${view}.`;
	}
	const total = { all: counts.invoiceCount, unpaid: counts.outstandingCount, overdue: counts.overdueCount }[view];
	if (hasMore) return `Showing the first ${shown} of ${Math.max(total, shown)} ${kind}Invoices${sent}, ${words}.`;
	if (shown === 1) return `Showing 1 ${kind}Invoice${sent}, ${words}.`;
	return `Showing ${shown} ${kind}Invoices${sent}, ${words}.`;
}

/**
 * The one line over the totals while a period is applied (#2871): whose
 * figures they are, since they count only what was sent in it.
 */
export function invoiceTotalsNote(days: SentDays): string {
	return `Totals for Invoices sent ${sentPeriodWords(days)}.`;
}

/** The longest wording the result line can say, which the filter bar
 * reserves room for so the list does not move when the line changes. */
export const INVOICES_RESULT_RULER = (['all', 'unpaid', 'overdue'] as const)
	.flatMap((view) =>
		(['', ...Object.keys(INVOICE_ORDERS)] as InvoiceOrder[]).map((order) =>
			invoicesResultSummary(view, 999, true, { invoiceCount: 9999, outstandingCount: 9999, overdueCount: 9999 }, '', order, SENT_PERIOD_RULER)
		)
	)
	.toSorted((a, b) => b.length - a.length)[0];

/** A Practice's payment terms (#768): how many days after an Invoice is
 * raised it falls due. `isDefault` is true when the Practice has never
 * set any of its own and is running on DoulaCloud's 30 days. */
export interface PaymentTerms {
	netDays: number;
	isDefault: boolean;
}

function paymentTermsPath(practiceId: string): string {
	return `/api/practices/${practiceId}/payments/payment-terms`;
}

/** Loads a Practice's payment terms. Any Staff member may read them --
 * she meets the due date on every Invoice she looks at. */
export async function loadPaymentTerms(fetcher: Fetcher, practiceId: string): Promise<PaymentTerms> {
	const response = await fetcher(paymentTermsPath(practiceId));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return response.json();
}

/** Sets a Practice's payment terms -- Owner and Admin only. An Invoice
 * already raised keeps the terms it was billed under; this changes only
 * what the next one is due. */
export async function setPaymentTerms(
	fetcher: Fetcher,
	practiceId: string,
	netDays: number
): Promise<PaymentTerms> {
	const response = await fetcher(paymentTermsPath(practiceId), {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ netDays })
	});
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return response.json();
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
