/**
 * A Practice's Payer enrollments (#3469): what Claims reads and the two
 * acts it offers. See api/internal/payerenrollment.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type {
	ClearinghouseEnrollmentStatus,
	PayerenrollmentNeed,
	PayerenrollmentOverview,
	PayerenrollmentPayerView,
	PayerenrollmentRow,
	PayerenrollmentTransactionType,
	PayerratesSupport
} from './bff.generated.js';

export type EnrollmentStatus = ClearinghouseEnrollmentStatus;

export type TransactionType = PayerenrollmentTransactionType;

export type PayerEnrollmentRow = PayerenrollmentRow;

export type PayerEnrollmentPayer = PayerenrollmentPayerView;

export type PayerEnrollmentNeed = PayerenrollmentNeed;

export type PayerEnrollments = PayerenrollmentOverview;

const TRANSACTION_LABELS: Record<TransactionType, string> = {
	eligibility: 'Eligibility checks',
	claim_status: 'Claim status',
	claims: 'Claims',
	remittance: 'Payments (remittance)'
};

const STATUS_LABELS: Record<EnrollmentStatus, string> = {
	draft: 'Started, not sent yet',
	clearinghouse_action_required: 'Sent to the clearinghouse',
	provider_action_required: 'Needs something from you',
	provisioning: 'With the payer',
	live: 'Live',
	rejected: 'Rejected',
	canceled: 'Canceled'
};

const SUPPORT_LABELS: Record<PayerratesSupport, string> = {
	SUPPORTED: 'No enrollment needed',
	ENROLLMENT_REQUIRED: 'Enrollment needed',
	NOT_SUPPORTED: 'Not taken by this payer'
};

const WAITING_LABELS = { you: 'you', clearinghouse: 'the clearinghouse', payer: 'the payer' } as const;

export const transactionLabel = (type: TransactionType): string => TRANSACTION_LABELS[type];

export const needLabel = (need: PayerEnrollmentNeed): string => SUPPORT_LABELS[need.support];

export const statusLabel = (status: EnrollmentStatus): string => STATUS_LABELS[status];

/**
Who the enrollment is waiting on, in words: "Waiting on the payer". Empty when it waits on no one.
*/
export function waitingLabel(row: Pick<PayerEnrollmentRow, 'waitingOn'>): string {
	return row.waitingOn ? `Waiting on ${WAITING_LABELS[row.waitingOn]}` : '';
}

const READ = 'GET /api/practices/{practiceId}/billing-setup/payer-enrollments' as const;
const START = 'POST /api/practices/{practiceId}/billing-setup/payer-enrollments' as const;
const SEND = 'POST /api/practices/{practiceId}/billing-setup/payer-enrollments/send' as const;
const SEND_AGAIN =
	'POST /api/practices/{practiceId}/billing-setup/payer-enrollments/{enrollmentId}/send-again' as const;

async function readOverview(route: typeof READ | typeof START | typeof SEND | typeof SEND_AGAIN, response: Response): Promise<PayerEnrollments> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(route, response);
}

/**
Reads the Practice's Payer enrollments. Owner and Admin only.
*/
export async function loadPayerEnrollments(fetcher: Fetcher, practiceId: string): Promise<PayerEnrollments> {
	return readOverview(READ, await fetcher(...routeRequest(READ, { practiceId })));
}

/**
Drafts an enrollment with a payer for every transaction type the payer needs one for and that has no open one. Nothing goes to the payer until sendPayerEnrollments.
*/
export async function startPayerEnrollment(fetcher: Fetcher, practiceId: string, payerId: string): Promise<PayerEnrollments> {
	const response = await fetcher(
		...routeRequest(START, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ payerId })
		})
	);
	return readOverview(START, response);
}

/**
Sends the drafted enrollments with a payer.
*/
export async function sendPayerEnrollments(fetcher: Fetcher, practiceId: string, payerId: string): Promise<PayerEnrollments> {
	const response = await fetcher(
		...routeRequest(SEND, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ payerId })
		})
	);
	return readOverview(SEND, response);
}

/**
Drafts a rejected or canceled enrollment again, as a new request for sendPayerEnrollments to send.
*/
export async function sendPayerEnrollmentAgain(fetcher: Fetcher, practiceId: string, enrollmentId: string): Promise<PayerEnrollments> {
	return readOverview(
		SEND_AGAIN,
		await fetcher(...routeRequest(SEND_AGAIN, { practiceId, enrollmentId }))
	);
}
