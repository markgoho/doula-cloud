import { apiErrorMessage } from './apiErrorMessage.js';
import type { Fetcher } from './fetcher.js';
import { formatMoney } from './money.js';
import type {
	ClaimmoneyDeposit,
	ClaimmoneyDepositClaim,
	ClaimmoneyPayerTotal,
	ClaimmoneyResponse,
	ClaimmoneyState
} from './bff.generated.js';
import { isCalendarDay } from './dayRange.js';
import type { SentDays } from './sentPeriod.js';
import { readRoute, routePath } from './bffRoute.js';

/**
What a deposit's payment did to its Claim, as the BFF names it.
*/
export type DepositClaimState = ClaimmoneyState;

export type DepositClaim = ClaimmoneyDepositClaim;

/**
One remittance's deposit: what a bank statement shows under one trace number.
*/
export type Deposit = ClaimmoneyDeposit;

export type PayerTotal = ClaimmoneyPayerTotal;

export type ClaimPaymentsPage = ClaimmoneyResponse;

/**
The days the payer payments are narrowed to (#3477): `?from=2027-03-01&to=2027-03-31`,
both or neither, counted by the day a payer paid. Two days that are not a range are no period.
*/
export function paidPeriodOf(search: Pick<URLSearchParams, 'get'>): SentDays | undefined {
	const from = search.get('from') ?? '';
	const to = search.get('to') ?? '';
	return isCalendarDay(from) && isCalendarDay(to) && from <= to ? { from, to } : undefined;
}

/**
The address query for a period: empty for none.
*/
export function paidPeriodQuery(days: SentDays | undefined): string {
	return days ? `?${new URLSearchParams({ from: days.from, to: days.to }).toString()}` : '';
}

const CLAIM_PAYMENTS = 'GET /api/practices/{practiceId}/claim-payments' as const;

export function claimPaymentsSearch(cursor?: string, days?: SentDays): URLSearchParams {
	const query = new URLSearchParams();
	if (days) {
		query.set('paidFrom', days.from);
		query.set('paidTo', days.to);
	}
	if (cursor) query.set('cursor', cursor);
	return query;
}

export function claimPaymentsPath(practiceId: string, cursor?: string, days?: SentDays): string {
	return routePath(CLAIM_PAYMENTS, { practiceId }, claimPaymentsSearch(cursor, days));
}

export async function loadClaimPayments(fetcher: Fetcher, practiceId: string, cursor?: string, days?: SentDays): Promise<ClaimPaymentsPage> {
	const response = await fetcher(claimPaymentsPath(practiceId, cursor, days));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(CLAIM_PAYMENTS, response);
}

const STATE_WORDS: Record<DepositClaimState, string> = {
	paid: 'Paid',
	paid_in_part: 'Paid in part',
	reversed: 'Taken back'
};

export function claimStateWords(state: DepositClaimState): string {
	return STATE_WORDS[state];
}

/**
A claim payment's amount: a reversal reads with its minus sign.
*/
export function formatPayment(cents: number): string {
	return cents < 0 ? `−${formatMoney(-cents, 'USD')}` : formatMoney(cents, 'USD');
}

/**
The count line under the page title: "3 deposits from 2 payers".
*/
export function depositsSummary(depositCount: number, payerCount: number): string {
	const deposits = depositCount === 1 ? '1 deposit' : `${depositCount} deposits`;
	const payers = payerCount === 1 ? '1 payer' : `${payerCount} payers`;
	return `${deposits} from ${payers}`;
}
