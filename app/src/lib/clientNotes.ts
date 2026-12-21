/**
Staff-only Notes on a Client (#2754): dated entries on the person, each
with who wrote it, never served to the portal. Mirrors client.Note and
client.NotesPage in api/internal/client/notes.go. `canChange` and
`canRemove` are decided by the BFF for the reader, so a screen decides
nothing.
*/
import type { Fetcher } from './fetcher.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import type { BffRoutes } from './bff.generated.js';
import { readRoute, routePath, routeRequest, type JsonRoute } from './bffRoute.js';
import { ClientReadError } from './clientDetail.js';

/**
The longest a note's body may be, in characters, after trimming.
*/
export const NOTE_BODY_MAX_CHARS = 4000;

/** The Activity events a note writes. Their entries say who and when and
 * never the note's words; the words they read as belong to the screen. */
export const NOTE_ACTIVITY_EVENTS = ['note_added', 'note_changed', 'note_removed'] as const;

export type NoteActivityEvent = (typeof NOTE_ACTIVITY_EVENTS)[number];

export function isNoteActivityEvent(event: string): event is NoteActivityEvent {
	return (NOTE_ACTIVITY_EVENTS as readonly string[]).includes(event);
}

export interface ClientNote {
	id: string;
	body: string;
	authorName: string;
	authorId: string;
	createdAt: string;
	/**
	Present once the author has corrected the note.
	*/
	changedAt?: string;
	canChange: boolean;
	canRemove: boolean;
}

export interface ClientNotesPage {
	items: ClientNote[];
	nextCursor?: string;
	hasMore: boolean;
}

const LIST = 'GET /api/practices/{practiceId}/clients/{clientId}/notes' as const;
const ADD = 'POST /api/practices/{practiceId}/clients/{clientId}/notes' as const;
const CHANGE = 'PATCH /api/practices/{practiceId}/clients/{clientId}/notes/{noteId}' as const;
const REMOVE = 'DELETE /api/practices/{practiceId}/clients/{clientId}/notes/{noteId}' as const;

function jsonBody(body: string): RequestInit {
	return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) };
}

async function refused(response: Response): Promise<ClientReadError> {
	return new ClientReadError(await apiErrorMessage(response), response.status);
}

async function readBody<R extends JsonRoute>(route: R, response: Response): Promise<BffRoutes[R]> {
	try {
		return await readRoute(route, response);
	} catch {
		throw new ClientReadError('', response.status);
	}
}

/**
One page of a Client's notes, thirty, newest first.
*/
export async function loadClientNotes(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	cursor = ''
): Promise<ClientNotesPage> {
	const response = await fetcher(
		routePath(LIST, { practiceId, clientId }, cursor ? new URLSearchParams({ cursor }) : undefined)
	);
	if (!response.ok) {
		throw await refused(response);
	}
	return readBody(LIST, response);
}

/**
Adds a note, and returns it as the next read would.
*/
export async function addClientNote(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	body: string
): Promise<ClientNote> {
	const response = await fetcher(...routeRequest(ADD, { practiceId, clientId }, jsonBody(body)));
	if (!response.ok) {
		throw await refused(response);
	}
	return readBody(ADD, response);
}

/**
Corrects a note. Only its author may; the note then carries `changedAt`.
*/
export async function changeClientNote(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	noteId: string,
	body: string
): Promise<ClientNote> {
	const response = await fetcher(...routeRequest(CHANGE, { practiceId, clientId, noteId }, jsonBody(body)));
	if (!response.ok) {
		throw await refused(response);
	}
	return readBody(CHANGE, response);
}

/**
Removes a note. Its author, an Owner or an Admin may.
*/
export async function removeClientNote(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	noteId: string
): Promise<void> {
	const response = await fetcher(...routeRequest(REMOVE, { practiceId, clientId, noteId }));
	if (!response.ok) {
		throw await refused(response);
	}
}
