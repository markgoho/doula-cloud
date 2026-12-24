import type { PaymentsHoursTotal, PaymentsInvoiceHoursResponse, PaymentsInvoiceVisit, PaymentsUnmeasuredVisit } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { EngagementReference } from './engagementDetail.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { lengthWords, type HoursKind } from './hours.js';

export type InvoiceHours = PaymentsInvoiceHoursResponse;
export type HoursTotal = PaymentsHoursTotal;
export type UnmeasuredVisit = PaymentsUnmeasuredVisit;
export type CoveredVisit = Pick<PaymentsInvoiceVisit, 'visitId' | 'kind' | 'minutes'>;

/**
The days an Invoice fills in from, both included; with neither, every hour no Invoice has billed.
*/
export interface HoursDays {
	from?: string;
	to?: string;
}

export type InvoiceHoursChoice = HoursDays & { visits: CoveredVisit[] };

export const HOURS_CHANGED = 'HOURS_CHANGED';

const READ_INVOICE_HOURS = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices/hours' as const;

export async function loadInvoiceHours(fetcher: Fetcher, reference: EngagementReference, days: HoursDays): Promise<InvoiceHours> {
	const response = await fetcher(
		...routeRequest(READ_INVOICE_HOURS, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(days)
		})
	);
	if (!response.ok) throw await refusalError(response);
	return readRoute(READ_INVOICE_HOURS, response);
}

/**
Whether an Invoice can be raised from these hours: a contractor is told no money, so theirs is read from the hours.
*/
export function hasHoursToBill(hours: InvoiceHours): boolean {
	return hours.hoursCents === undefined ? hours.totals.some((total) => total.minutes > 0) : hours.hoursCents > 0;
}

/**
Hours by kind as a person says them: "8 hours, daytime", "10 hours overnight", and for hours a correction took back "2 hours less, daytime".
*/
export function workedWords(minutes: number, kind: HoursKind): string {
	const length = minutes < 0 ? `${lengthWords(-minutes)} less` : lengthWords(minutes);
	if (kind === 'any') return length;
	return kind === 'overnight' ? `${length} overnight` : `${length}, daytime`;
}

/**
What an Invoice covers on one line: "3 Visits, 24 hours".
*/
export function coveredWords(visits: readonly CoveredVisit[]): string {
	const count = new Set(visits.map((visit) => visit.visitId)).size;
	let minutes = 0;
	for (const visit of visits) minutes += visit.minutes;
	return `${count} ${count === 1 ? 'Visit' : 'Visits'}, ${workedWords(minutes, 'any')}`;
}
