/**
"I can't do this one" (#4358): a Doula on the work asks, and an Owner or an Admin answers.
*/
import type { CantdoRequest, CantdoState } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';

export type { CantdoRequest, CantdoState } from './bff.generated.js';

/**
The longest reason the BFF keeps (cantdo.MaxReasonRunes).
*/
export const CANT_DO_REASON_MAX = 500;

export const CANT_DO = "I can't do this one";

export function cantDoReasonError(reason: string): string {
	return [...reason.trim()].length > CANT_DO_REASON_MAX ? `Use ${CANT_DO_REASON_MAX} characters or fewer for the reason` : '';
}

export function cantDoTitle(request: CantdoRequest): string {
	return request.isYours ? "You said you can't do this one" : `${request.name} can't do this one`;
}

interface Reference {
	practiceId: string;
	engagementId: string;
}

const STATE = 'GET /api/practices/{practiceId}/engagements/{engagementId}/cant-do' as const;
const ASK = 'POST /api/practices/{practiceId}/engagements/{engagementId}/cant-do' as const;
const TAKE_BACK = 'DELETE /api/practices/{practiceId}/engagements/{engagementId}/cant-do' as const;
const KEEP_ON = 'POST /api/practices/{practiceId}/engagements/{engagementId}/cant-do/{requestId}/keep-on' as const;
const LIST = 'GET /api/practices/{practiceId}/cant-do-requests' as const;

export async function loadCantDo(fetcher: Fetcher, reference: Reference): Promise<CantdoState> {
	const response = await fetcher(...routeRequest(STATE, reference));
	if (!response.ok) throw await refusalError(response);
	return readRoute(STATE, response);
}

export async function sayCantDo(fetcher: Fetcher, reference: Reference, reason: string): Promise<CantdoState> {
	const body = JSON.stringify({ reason: reason.trim() });
	const response = await fetcher(...routeRequest(ASK, reference, { headers: { 'Content-Type': 'application/json' }, body }));
	if (!response.ok) throw await refusalError(response);
	return readRoute(ASK, response);
}

export async function takeBackCantDo(fetcher: Fetcher, reference: Reference): Promise<CantdoState> {
	const response = await fetcher(...routeRequest(TAKE_BACK, reference));
	if (!response.ok) throw await refusalError(response);
	return readRoute(TAKE_BACK, response);
}

export async function keepOn(fetcher: Fetcher, reference: Reference, requestId: string): Promise<CantdoState> {
	const response = await fetcher(...routeRequest(KEEP_ON, { ...reference, requestId }));
	if (!response.ok) throw await refusalError(response);
	return readRoute(KEEP_ON, response);
}

export async function loadCantDoRequests(fetcher: Fetcher, practiceId: string): Promise<CantdoRequest[]> {
	const response = await fetcher(...routeRequest(LIST, { practiceId }));
	if (!response.ok) throw await refusalError(response);
	const { items } = await readRoute(LIST, response);
	return items;
}
