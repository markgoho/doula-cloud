/**
 * Visit requests as Staff read them (#3687, ADR-0079): the waiting ones, each
 * with its Client and the Doulas on the care. The Client's side, the types and
 * the way a day is said are `visitRequest.ts`.
 *
 * A request is read live and never held (ADR-0078): once someone answers it, a
 * kept copy would bring it back.
 */

import type { Fetcher } from './fetcher.js';
import { refusalError, RefusalError } from './formErrors.js';
import type { VisitRequest } from './visitRequest.js';

export interface RequestDoula {
	staffId: string;
	name: string;
}

export interface StaffVisitRequest extends VisitRequest {
	engagementId: string;
	clientId: string;
	clientName: string;
	doulas: RequestDoula[];
}

export const REQUEST_NOT_WAITING = 'VISIT_REQUEST_NOT_WAITING';
export const ALREADY_ANSWERED = 'Someone already answered that request';

export interface RequestFilter {
	clientId?: string;
	staffId?: string;
}

export function visitRequestsPath(practiceId: string, filter: RequestFilter = {}): string {
	const query = new URLSearchParams();
	if (filter.clientId) query.set('clientId', filter.clientId);
	if (filter.staffId) query.set('staffId', filter.staffId);
	const text = query.toString();
	return `/api/practices/${practiceId}/visit-requests${text ? `?${text}` : ''}`;
}

export async function loadVisitRequests(fetcher: Fetcher, practiceId: string, filter: RequestFilter = {}): Promise<StaffVisitRequest[]> {
	const response = await fetcher(visitRequestsPath(practiceId, filter));
	if (!response.ok) throw await refusalError(response);
	const body = (await response.json()) as { items?: StaffVisitRequest[] };
	return body.items ?? [];
}

/**
Whether a write was refused because someone else answered the request first.
*/
export function isAlreadyAnswered(cause: unknown): boolean {
	return cause instanceof RefusalError && cause.code === REQUEST_NOT_WAITING;
}

/**
The Doulas on a request, as one line of names.
*/
export function doulaNames(request: Pick<StaffVisitRequest, 'doulas'>): string {
	return request.doulas.map((doula) => doula.name).join(', ');
}
