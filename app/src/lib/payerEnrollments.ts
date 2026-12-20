/**
 * A Practice's Payer enrollments (#3469): what Claims reads and the two
 * acts it offers. See api/internal/payerenrollment.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readJson } from './readJson.js';

export type EnrollmentStatus =
	| 'draft'
	| 'clearinghouse_action_required'
	| 'provider_action_required'
	| 'provisioning'
	| 'live'
	| 'rejected'
	| 'canceled';

export type TransactionType = 'eligibility' | 'claim_status' | 'claims' | 'remittance';

export interface PayerEnrollmentRow {
	id: string;
	transactionType: TransactionType;
	status: EnrollmentStatus;
	/**
	Whom the enrollment waits on while it does: "you", "clearinghouse" or "payer". Empty when it does not wait.
	*/
	waitingOn: '' | 'you' | 'clearinghouse' | 'payer';
	/**
	When the enrollment reached this status (RFC 3339).
	*/
	since: string;
	/**
	The clearinghouse's explanation, which for a rejection is the reason and the fix.
	*/
	note: string;
	canSendAgain: boolean;
}

export interface PayerEnrollmentPayer {
	id: string;
	name: string;
	enrollments: PayerEnrollmentRow[];
}

export interface PayerEnrollments {
	/**
	The billing details a request needs and the Practice has not stated, in plain words.
	*/
	missing: string[];
	payers: PayerEnrollmentPayer[];
}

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

async function readOverview(response: Response): Promise<PayerEnrollments> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/**
Reads the Practice's Payer enrollments. Owner and Admin only.
*/
export async function loadPayerEnrollments(fetcher: Fetcher, practiceId: string): Promise<PayerEnrollments> {
	return readOverview(await fetcher(path(practiceId)));
}

/**
Asks to enroll with a payer, for every transaction type that has no open enrollment.
*/
export async function startPayerEnrollment(fetcher: Fetcher, practiceId: string, payerId: string): Promise<PayerEnrollments> {
	return readOverview(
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
	return readOverview(await fetcher(`${path(practiceId)}/${enrollmentId}/send-again`, { method: 'POST' }));
}
