import { apiErrorMessage } from './apiErrorMessage.js';
import type { Fetcher } from './fetcher.js';
import { formatMoney } from './money.js';
import type { CursorPage } from './paginatedList.svelte.js';
import { isCalendarDay } from './dayRange.js';
import type { SentDays } from './sentPeriod.js';
import { readJson } from './readJson.js';

/**
What a deposit's payment did to its Claim, as the BFF names it.
*/
export type DepositClaimState = 'paid' | 'paid_in_part' | 'reversed';

export interface DepositClaim {
	claimId: string;
	engagementId: string;
	clientName: string;
	serviceOn: string;
	paidCents: number;
	expectedCents: number;
	state: DepositClaimState;
}

/**
One remittance's deposit: what a bank statement shows under one trace number.
*/
export interface Deposit {
	traceNumber: string;
	payerName: string;
	paidOn: string;
	totalCents: number;
	claims: DepositClaim[];
}

export interface PayerTotal {
	payerName: string;
	totalCents: number;
	claimCount: number;
}

export interface ClaimPaymentsPage extends CursorPage<Deposit> {
	totalCents: number;
	depositCount: number;
	payers: PayerTotal[];
}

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

export function claimPaymentsPath(practiceId: string, cursor?: string, days?: SentDays): string {
	const query = new URLSearchParams();
	if (days) {
		query.set('paidFrom', days.from);
		query.set('paidTo', days.to);
	}
	if (cursor) query.set('cursor', cursor);
	const path = `/api/practices/${practiceId}/claim-payments`;
	return query.size > 0 ? `${path}?${query.toString()}` : path;
}

export async function loadClaimPayments(fetcher: Fetcher, practiceId: string, cursor?: string, days?: SentDays): Promise<ClaimPaymentsPage> {
	const response = await fetcher(claimPaymentsPath(practiceId, cursor, days));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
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
