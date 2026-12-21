/**
 * The Consultation Requests inbox's own orchestration (#3177): the list, one
 * request's page, and the two acts that end a wait. Mirrors
 * api/internal/consultationrequest, and is decoupled from SvelteKit and the
 * DOM like engagementRequest.ts.
 */

import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import type {
	ConsultationrequestDetailResponse,
	ConsultationrequestDismissalReason,
	ConsultationrequestListItem,
	ConsultationrequestListResponse,
	ConsultationrequestState
} from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { BffRoutes } from './bff.generated.js';

/** A waiting request, whole: the Overview deals with it in its panel. A phone
 * or message the person left blank is absent. `repliedAt` and `repliedByName`
 * are set once a Staff member has recorded that someone replied; the request
 * keeps waiting and keeps its deletion day. */
export type ConsultationRequestItem = ConsultationrequestListItem;

export type ConsultationRequestPage = ConsultationrequestListResponse;

export type ConsultationRequestState = ConsultationrequestState;

/** A request in any state. A detail the request no longer holds is absent:
 * an added request keeps the message and no more, and a dismissed or expired
 * one keeps none. */
export type ConsultationRequestDetail = ConsultationrequestDetailResponse;

/**
A waiting request from the list, in the shape its own page reads.
*/
export function waitingDetail(item: ConsultationRequestItem): ConsultationRequestDetail {
	return { ...item, state: 'waiting' };
}

export type DismissalReason = ConsultationrequestDismissalReason;

export const DISMISSAL_REASONS = [
	{ value: 'not_a_real_request', label: 'Not a real request' },
	{ value: 'duplicate', label: 'Already asked, or a duplicate' },
	{ value: 'not_going_ahead', label: 'Not going ahead' },
	{ value: 'could_not_reach', label: 'Could not reach them' },
	{ value: 'asked_to_be_deleted', label: 'Asked to be deleted' }
] as const satisfies readonly { value: DismissalReason; label: string }[];

export function dismissalReasonLabel(reason: DismissalReason): string {
	return DISMISSAL_REASONS.find((entry) => entry.value === reason)!.label;
}

const LIST = 'GET /api/practices/{practiceId}/consultation-requests' as const;
const DETAIL = 'GET /api/practices/{practiceId}/consultation-requests/{requestId}' as const;

/** Loads one page of the requests still waiting, the one deleted soonest
 * first. `isUnrepliedOnly` leaves out the ones a Staff member has recorded a
 * reply to: the Overview reads that, so replied requests cannot fill the
 * page and hide a newer one nobody has answered. Throws with the response
 * body text on a refusal. */
export async function loadConsultationRequests(
	fetcher: Fetcher,
	practiceId: string,
	cursor = '',
	isUnrepliedOnly = false
): Promise<ConsultationRequestPage> {
	const parameters = [
		...(cursor ? [`cursor=${encodeURIComponent(cursor)}`] : []),
		...(isUnrepliedOnly ? ['unreplied=true'] : [])
	];
	const query = parameters.length > 0 ? `?${parameters.join('&')}` : '';
	const [path] = routeRequest(LIST, { practiceId });
	const response = await fetcher(`${path}${query}`);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(LIST, response);
}

export async function loadConsultationRequest(
	fetcher: Fetcher,
	practiceId: string,
	requestId: string
): Promise<ConsultationRequestDetail> {
	const response = await fetcher(...routeRequest(DETAIL, { practiceId, requestId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(DETAIL, response);
}

type ActRoute = Extract<keyof BffRoutes, `POST /api/practices/{practiceId}/consultation-requests/{requestId}/${string}`>;

async function post(fetcher: Fetcher, route: ActRoute, practiceId: string, requestId: string, body: object): Promise<void> {
	const response = await fetcher(
		...routeRequest(route, { practiceId, requestId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
}

/**
Records that someone replied to a waiting request, by the signed-in Staff
member. The request keeps waiting; nothing is deleted or moved.
*/
export function replyToConsultationRequest(fetcher: Fetcher, practiceId: string, requestId: string): Promise<void> {
	return post(fetcher, 'POST /api/practices/{practiceId}/consultation-requests/{requestId}/reply', practiceId, requestId, {});
}

/**
Takes a recorded reply back, whoever recorded it.
*/
export function undoConsultationRequestReply(fetcher: Fetcher, practiceId: string, requestId: string): Promise<void> {
	return post(fetcher, 'POST /api/practices/{practiceId}/consultation-requests/{requestId}/unreply', practiceId, requestId, {});
}

/**
Dismisses a waiting request. Every detail it holds is deleted at once.
*/
export function dismissConsultationRequest(
	fetcher: Fetcher,
	practiceId: string,
	requestId: string,
	reason: DismissalReason
): Promise<void> {
	return post(fetcher, 'POST /api/practices/{practiceId}/consultation-requests/{requestId}/dismiss', practiceId, requestId, { reason });
}

/**
Adds a waiting request to a Client already on file.
*/
export function linkConsultationRequest(
	fetcher: Fetcher,
	practiceId: string,
	requestId: string,
	clientId: string
): Promise<void> {
	return post(fetcher, 'POST /api/practices/{practiceId}/consultation-requests/{requestId}/link', practiceId, requestId, { clientId });
}

/** The count the Practice landing rolls up: the waiting requests, read as one
 * page, so a Practice with more than a page shows the page's size and "or more". */
export async function countWaitingConsultationRequests(
	fetcher: Fetcher,
	practiceId: string
): Promise<{ count: number; hasMore: boolean }> {
	const page = await loadConsultationRequests(fetcher, practiceId);
	return { count: page.items.length, hasMore: page.hasMore };
}
