/**
Staff-only Notes on a Client (#2754): dated entries on the person, each
with who wrote it, never served to the portal. Mirrors client.Note and
client.NotesPage in api/internal/client/notes.go. `canChange` and
`canRemove` are decided by the BFF for the reader, so a screen decides
nothing.
*/
import type { Fetcher } from './fetcher.js';
import { apiErrorMessage } from './apiErrorMessage.js';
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

function notesPath(practiceId: string, clientId: string): string {
	return `/api/practices/${practiceId}/clients/${clientId}/notes`;
}

function jsonBody(body: string): RequestInit {
	return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) };
}

async function refused(response: Response): Promise<ClientReadError> {
	return new ClientReadError(await apiErrorMessage(response), response.status);
}

async function readBody<Body>(response: Response): Promise<Body> {
	try {
		return (await response.json()) as Body;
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
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(`${notesPath(practiceId, clientId)}${query}`);
	if (!response.ok) {
		throw await refused(response);
	}
	return readBody<ClientNotesPage>(response);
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
	const response = await fetcher(notesPath(practiceId, clientId), { method: 'POST', ...jsonBody(body) });
	if (!response.ok) {
		throw await refused(response);
	}
	return readBody<ClientNote>(response);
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
	const response = await fetcher(`${notesPath(practiceId, clientId)}/${noteId}`, {
		method: 'PATCH',
		...jsonBody(body)
	});
	if (!response.ok) {
		throw await refused(response);
	}
	return readBody<ClientNote>(response);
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
	const response = await fetcher(`${notesPath(practiceId, clientId)}/${noteId}`, { method: 'DELETE' });
	if (!response.ok) {
		throw await refused(response);
	}
}
