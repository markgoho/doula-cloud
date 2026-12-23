/**
 * A contractor Doula's accepted fee on one Engagement, and the Fee Payment
 * (GLOSSARY.md, #2271) that records the Practice paid it outside
 * DoulaCloud. A record only: nothing here moves money.
 */

import type { Fetcher } from './fetcher.js';

import { formatCalendarDay } from './dates.js';
import { isRoleRefusal } from './errorPage.js';
import { refusalError } from './formErrors.js';
import { formatAmount, type PaymentMethod, type RecordPaymentInput } from './invoice.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type { FeepaymentDoulaFee, FeepaymentPaid } from './bff.generated.js';

/**
The Fee Payment that stands on a fee: recorded and not reversed.
*/
export type DoulaFeePaid = FeepaymentPaid;

/**
One contractor's accepted fee on the Engagement, open or ended.
*/
export type DoulaFee = FeepaymentDoulaFee;

const LIST = 'GET /api/practices/{practiceId}/engagements/{engagementId}/doula-fees' as const;
const RECORD = 'POST /api/practices/{practiceId}/engagements/{engagementId}/doula-fees/{attachmentId}/payments' as const;
const REVERSE =
	'POST /api/practices/{practiceId}/engagements/{engagementId}/doula-fees/{attachmentId}/payments/{paymentId}/reverse' as const;

/**
The names of the Doulas on the work whom no fee is owed, matched by Staff id.
*/
export function doulasWithoutFee(doulas: { staffId: string; name: string }[], fees: DoulaFee[]): string[] {
	const owed = new Set(fees.map((fee) => fee.staffId));
	return doulas.filter((doula) => !owed.has(doula.staffId)).map((doula) => doula.name);
}


/** Every contractor fee on the Engagement, or undefined for a reader who
 * is not an Owner or Admin: the BFF refuses her (403), and the section is
 * then left out rather than shown broken. Any other failure throws. */
export async function loadDoulaFees(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<DoulaFee[] | undefined> {
	const response = await fetcher(routePath(LIST, { practiceId, engagementId }));
	if (!response.ok) {
		const refusal = await refusalError(response);
		if (isRoleRefusal(refusal)) return undefined;
		throw refusal;
	}
	const body = await readRoute(LIST, response);
	return body.items;
}

/** Records that the Practice paid attachmentId's whole fee. Throws a
 * RefusalError whose `details` the form reads onto its fields. */
export async function recordDoulaFeePaid(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	attachmentId: string,
	input: RecordPaymentInput
): Promise<void> {
	const response = await fetcher(
		...routeRequest(RECORD, { practiceId, engagementId, attachmentId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
}

/**
Undoes a mistaken Fee Payment with an additive reversal (#945's shape).
*/
export async function removeDoulaFeePaid(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	attachmentId: string,
	paymentId: string,
	reason: string
): Promise<void> {
	const response = await fetcher(
		...routeRequest(REVERSE, { practiceId, engagementId, attachmentId, paymentId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason })
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
}

/**
Each method as the end of a sentence a person would say.
*/
const paidHow: Readonly<Record<PaymentMethod, string>> = {
	check: 'by check',
	bank_transfer: 'by bank transfer',
	cash: 'in cash',
	other: 'another way'
};

/** "$450.00 on Mar 3, 2027, by bank transfer", under a Paid label: read by the
 * Owner on the Engagement and by the Doula on Your offers. */
export function feePaidLine(paid: { amountCents: number; method: PaymentMethod; paidOn: string }): string {
	return `${formatAmount(paid.amountCents)} on ${formatCalendarDay(paid.paidOn)}, ${paidHow[paid.method]}`;
}
