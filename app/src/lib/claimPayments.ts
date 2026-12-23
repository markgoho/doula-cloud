import { apiErrorMessage } from './apiErrorMessage.js';
import type { Fetcher } from './fetcher.js';
import { formatCalendarDay } from './dates.js';
import { formatMoney } from './money.js';
import type {
	ClaimmoneyDeposit,
	ClaimmoneyDepositClaim,
	ClaimmoneyPayerTotal,
	ClaimmoneyResponse,
	ClaimmoneyState
} from './bff.generated.js';
import { rangeErrors, type RangeErrors } from './dayRange.js';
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
The days an address names for the payer payments (#3477), as they were typed:
`?from=2027-03-01&to=2027-03-31`, counted by the day a payer paid.
*/
export function typedPaidDays(search: Pick<URLSearchParams, 'get'>): SentDays {
	return { from: search.get('from') ?? '', to: search.get('to') ?? '' };
}

/**
Why two typed days are not a period, per field, in the words the BFF refuses
them in (#3493). Both blank is no period, which is no error. A day half typed
reads as blank, so the form says when it holds one.
*/
export function paidPeriodErrors({ from, to }: SentDays, isHalfTyped = false): RangeErrors {
	return from === '' && to === '' && !isHalfTyped ? {} : rangeErrors(from, to);
}

export function isRefused(errors: RangeErrors): boolean {
	return Boolean(errors.from ?? errors.to);
}

/**
The period two typed days name: none when both are blank, and none when they are refused.
*/
export function paidPeriodOf(typed: SentDays): SentDays | undefined {
	return typed.from === '' || isRefused(paidPeriodErrors(typed)) ? undefined : typed;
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

export async function loadClaimPayments(fetcher: Fetcher, practiceId: string, cursor?: string, days?: SentDays): Promise<ClaimPaymentsPage> {
	const response = await fetcher(routePath(CLAIM_PAYMENTS, { practiceId }, claimPaymentsSearch(cursor, days)));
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
Where a payment is on record: the trace number on a bank statement, or who entered it from paper.
*/
export function depositSource({ traceNumber, fromPaper }: Deposit): string {
	return fromPaper ? `Entered from paper by ${fromPaper.enteredByName}, ${formatCalendarDay(fromPaper.enteredOn)}` : `Trace number ${traceNumber}`;
}

export const fromPaperWords = (cents: number) => `${formatPayment(cents)} entered from paper`;

/**
The count line under the page title: "3 deposits from 2 payers".
*/
export function depositsSummary(depositCount: number, payerCount: number): string {
	const deposits = depositCount === 1 ? '1 deposit' : `${depositCount} deposits`;
	const payers = payerCount === 1 ? '1 payer' : `${payerCount} payers`;
	return `${deposits} from ${payers}`;
}
