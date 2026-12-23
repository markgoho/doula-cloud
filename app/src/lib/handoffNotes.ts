import type { Fetcher } from './fetcher.js';
import type { HandoffListResponse, HandoffNote } from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type { EngagementReference } from './engagementDetail.js';
import { RefusalError, refusalError } from './formErrors.js';
import { isOffline, isRawBody } from './readWords.js';

export type { HandoffNote } from './bff.generated.js';

export const HANDOFF_NOTE_MAX_CHARS = 2000;

const LIST = 'GET /api/practices/{practiceId}/engagements/{engagementId}/handoff-notes' as const;
const ADD = 'POST /api/practices/{practiceId}/engagements/{engagementId}/handoff-notes' as const;

/**
One page of an Engagement's handoff notes, thirty, newest first.
*/
export async function loadHandoffNotes(
	fetcher: Fetcher,
	reference: EngagementReference,
	cursor = ''
): Promise<HandoffListResponse> {
	const response = await fetcher(routePath(LIST, reference, cursor ? new URLSearchParams({ cursor }) : undefined));
	if (!response.ok) throw await refusalError(response);
	return readRoute(LIST, response);
}

export async function addHandoffNote(
	fetcher: Fetcher,
	reference: EngagementReference,
	body: string
): Promise<HandoffNote> {
	const response = await fetcher(
		...routeRequest(ADD, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ body })
		})
	);
	if (!response.ok) throw await refusalError(response);
	return readRoute(ADD, response);
}

/**
What the BFF would refuse a draft for, or undefined when it would take it.
*/
export function handoffDraftWords(draft: string): string | undefined {
	const chars = [...draft.trim()].length;
	if (chars === 0) return 'Write something in the note before you save it.';
	if (chars <= HANDOFF_NOTE_MAX_CHARS) return undefined;
	return `A handoff note can be up to ${HANDOFF_NOTE_MAX_CHARS} characters. Yours is ${chars - HANDOFF_NOTE_MAX_CHARS} over, so shorten it and save again.`;
}

export function handoffFailureWords(error: unknown): string {
	if (error instanceof RefusalError) {
		return (error.status ?? 500) < 500 && !isRawBody(error.message) ? error.message : 'We could not add the note. Try again.';
	}
	return isOffline(error)
		? 'Adding a note needs a connection. Check your connection, then try again.'
		: 'We could not add the note. Try again.';
}
