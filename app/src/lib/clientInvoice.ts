/**
 * The Client portal's own read of her Invoices (#1011, #1563): the DTO,
 * the loaders, and the pure rules the money screens share.
 *
 * There is deliberately no `contractId`, Stripe id or Payment note here,
 * and no Staff `Invoice` type reused: the server sends a short allowlist
 * (`payments.ClientInvoiceView`) and this module could not render more
 * if it tried.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import {
	clientInvoiceStatusLabel,
	DUE_LABEL,
	clientPaymentMethodLabel,
	paidAndReturnedLabel,
	PAYMENT_ON_ITS_WAY_LABEL,
	TOTAL_TO_PAY_LABEL
} from './clientRegister.js';
import { formatCalendarDay } from './dates.js';
import { formatMoney } from './money.js';
import type { CursorPage } from './paginatedList.svelte.js';

export interface ClientInvoice {
	id: string;
	/**
	Never `draft`.
	*/
	status: string;
	amountCents: number;
	currency: string;
	/**
	Her Invoice number (#981).
	*/
	reference: string;
	billingMode: 'stripe' | 'by_hand';
	createdAt: string;
	/**
	The day it was sent to her, `YYYY-MM-DD`, in the Practice's own timezone:
	the day the Practice's screens print as Raised (#2205).
	*/
	raisedOn: string;
	/**
	The day an unpaid Invoice is due, `YYYY-MM-DD`, in the Practice's own
	timezone (#2836). Absent on an Invoice that is not open, and on one
	raised before a birth outcome was recorded: the server leaves it out,
	so nothing here decides whether to show it.
	*/
	dueOn?: string;
	/**
	The day it was paid, `YYYY-MM-DD`, in the Practice's own timezone (#1965).
	*/
	paidOn?: string;
	/**
	Present only where a manual Payment record exists.
	*/
	paidMethod?: string;
	/**
	Money that went back to her, 0 when none did (#1009).
	*/
	refundedCents: number;
	/** True while her payment on this open Invoice is on its way (#2225):
	 * a bank payment takes days to clear, and the status stays open until
	 * it does. The BFF always sends it; a fixture that leaves it out reads
	 * as nothing on its way. */
	paymentProcessing?: boolean;
	/** The last attempt to pay this open Invoice did not go through (#3446),
	 * such as a bank debit that bounced days later. The BFF always sends it;
	 * a fixture that leaves it out reads as no failed attempt. */
	paymentFailed?: boolean;
}

/** One page of the list, with the whole-Engagement figure the server
 * repeats on every page -- never summed here, because a sum of the loaded
 * pages is page-scoped and would shrink as she paged. */
export interface ClientInvoicesPage extends CursorPage<ClientInvoice> {
	totalToPayCents: number;
	totalToPayCount: number;
}

export async function loadClientInvoicesPage(
	fetcher: Fetcher,
	engagementId: string,
	cursor: string
): Promise<ClientInvoicesPage> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(`/api/portal/engagements/${engagementId}/invoices${query}`);
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return (await response.json()) as ClientInvoicesPage;
}

export async function loadClientInvoice(
	fetcher: Fetcher,
	engagementId: string,
	invoiceId: string
): Promise<ClientInvoice> {
	const response = await fetcher(`/api/portal/engagements/${engagementId}/invoices/${invoiceId}`);
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return (await response.json()) as ClientInvoice;
}

/**
"What you still owe": the `open` Invoices.
*/
export const stillOwed = (items: ClientInvoice[]) => items.filter((each) => each.status === 'open');

/** "What you have paid": the `paid` Invoices -- paid Invoices, not
 * Payment rows, because a Stripe payment carries no method to list. */
export const havePaid = (items: ClientInvoice[]) => items.filter((each) => each.status === 'paid');

/**
`void` and `uncollectible`, which read alike (#981).
*/
export const noLongerOwed = (items: ClientInvoice[]) =>
	items.filter((each) => each.status === 'void' || each.status === 'uncollectible');

/**
How much of this care has gone back to her, across every Invoice.
*/
export const totalReturnedCents = (items: ClientInvoice[]) =>
	items.reduce((sum, each) => sum + each.refundedCents, 0);

/** The row's status wording. A refunded paid Invoice stays `paid` and
 * reads it with the amount that came back (#333's #1009 pointer). An open
 * one with her payment on its way says so (#2225), because "Not yet paid"
 * would ask her to pay what she has already sent. */
export function invoiceStatusText(invoice: ClientInvoice): string {
	if (invoice.status === 'open' && invoice.paymentProcessing) return PAYMENT_ON_ITS_WAY_LABEL;
	return invoice.status === 'paid' && invoice.refundedCents > 0
		? paidAndReturnedLabel(formatMoney(invoice.refundedCents, invoice.currency))
		: clientInvoiceStatusLabel(invoice.status);
}

/**
The whole-Engagement "Total to pay", as the one summary-list row the hub
and the Invoices page both draw (#2038): one treatment, so the figure
reads the same in both places. Always written, $0.00 included (#982).
*/
export function totalToPayFact(totalToPayCents: number, currency: string): { label: string; value: string } {
	return { label: TOTAL_TO_PAY_LABEL, value: formatMoney(totalToPayCents, currency) };
}

/**
The facts of one Invoice, in the order she reads them.
*/
export function invoiceFacts(invoice: ClientInvoice): { label: string; value: string }[] {
	const facts = [
		{ label: 'Amount', value: formatMoney(invoice.amountCents, invoice.currency) },
		{ label: 'Invoice number', value: invoice.reference },
		{ label: 'Status', value: invoiceStatusText(invoice) }
	];
	if (invoice.dueOn) facts.push({ label: DUE_LABEL, value: formatCalendarDay(invoice.dueOn) });
	facts.push({ label: 'Sent', value: formatCalendarDay(invoice.raisedOn) });
	if (invoice.paidOn) {
		facts.push({
			label: 'Paid',
			value: formatCalendarDay(invoice.paidOn)
		});
	}
	if (invoice.paidMethod) {
		facts.push({ label: 'How you paid', value: clientPaymentMethodLabel(invoice.paidMethod) });
	}
	return facts;
}
