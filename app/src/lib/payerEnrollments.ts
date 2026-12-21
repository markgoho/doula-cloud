/**
 * A Practice's Payer enrollments (#3469): what Claims reads and the two
 * acts it offers. See api/internal/payerenrollment.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute } from './bffRoute.js';
import type {
	ClearinghouseEnrollmentStatus,
	PayerenrollmentOverview,
	PayerenrollmentPayerView,
	PayerenrollmentRow,
	PayerenrollmentTransactionType
} from './bff.generated.js';

export type EnrollmentStatus = ClearinghouseEnrollmentStatus;

export type TransactionType = PayerenrollmentTransactionType;

export type PayerEnrollmentRow = PayerenrollmentRow;

export type PayerEnrollmentPayer = PayerenrollmentPayerView;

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

const WAITING_LABELS = { you: 'you', clearinghouse: 'the clearinghouse', payer: 'the payer' } as const;

export const transactionLabel = (type: TransactionType): string => TRANSACTION_LABELS[type];

export const statusLabel = (status: EnrollmentStatus): string => STATUS_LABELS[status];

/**
Who the enrollment is waiting on, in words: "Waiting on the payer". Empty when it waits on no one.
*/
export function waitingLabel(row: Pick<PayerEnrollmentRow, 'waitingOn'>): string {
	return row.waitingOn ? `Waiting on ${WAITING_LABELS[row.waitingOn]}` : '';
}

function path(practiceId: string): string {
	return `/api/practices/${practiceId}/billing-setup/payer-enrollments`;
}

type OverviewRoute =
	| 'GET /api/practices/{practiceId}/billing-setup/payer-enrollments'
	| 'POST /api/practices/{practiceId}/billing-setup/payer-enrollments'
	| 'POST /api/practices/{practiceId}/billing-setup/payer-enrollments/{enrollmentId}/send-again';

async function readOverview(route: OverviewRoute, response: Response): Promise<PayerEnrollments> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(route, response);
}

/**
Reads the Practice's Payer enrollments. Owner and Admin only.
*/
export async function loadPayerEnrollments(fetcher: Fetcher, practiceId: string): Promise<PayerEnrollments> {
	return readOverview('GET /api/practices/{practiceId}/billing-setup/payer-enrollments', await fetcher(path(practiceId)));
}

/**
Asks to enroll with a payer, for every transaction type that has no open enrollment.
*/
export async function startPayerEnrollment(fetcher: Fetcher, practiceId: string, payerId: string): Promise<PayerEnrollments> {
	return readOverview(
		'POST /api/practices/{practiceId}/billing-setup/payer-enrollments',
		await fetcher(path(practiceId), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ payerId })
		})
	);
}

/**
Sends a rejected or canceled enrollment again, as a new request.
*/
export async function sendPayerEnrollmentAgain(fetcher: Fetcher, practiceId: string, enrollmentId: string): Promise<PayerEnrollments> {
	return readOverview(
		'POST /api/practices/{practiceId}/billing-setup/payer-enrollments/{enrollmentId}/send-again',
		await fetcher(`${path(practiceId)}/${enrollmentId}/send-again`, { method: 'POST' })
	);
}
