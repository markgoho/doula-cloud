import { READER_AS_ACTOR } from '#lib/actorWords.js';
import { ClientReadError } from '#lib/clientDetail.js';
import { NOTE_BODY_MAX_CHARS } from '#lib/clientNotes.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { isOffline, isRawBody, PAGE_UNREAD_WORDS, pageReadWords } from '#lib/readWords.js';

export type NoteAct = 'add' | 'change' | 'remove';

export const NOTE_COUNT_SHOWN_FROM = Math.floor(NOTE_BODY_MAX_CHARS * 0.9);

const OFFLINE: Record<NoteAct, string> = {
	add: 'Adding a note needs a connection. Check your connection, then try again.',
	change: 'Changing a note needs a connection. Check your connection, then try again.',
	remove: 'Removing a note needs a connection. Check your connection, then try again.'
};

const FAILED: Record<NoteAct, string> = {
	add: 'We could not add the note. Try again.',
	change: 'We could not save the change. Try again.',
	remove: 'We could not remove the note. Try again.'
};

export const NOTE_GONE = 'This note is no longer here.';

export const NOTES_UNREAD = 'We could not load the notes.';
export const NOTES_EMPTY_CLOSED = 'No notes.';

/**
What a failed read of the notes says: what could not be loaded, unless the person is offline or the BFF wrote a sentence for the refusal.
*/
export function noteReadWords(error: unknown): string {
	if (isOffline(error)) return CONNECTION_PROBLEM;
	const words = pageReadWords(error);
	return words === PAGE_UNREAD_WORDS ? NOTES_UNREAD : words;
}

/**
The name a Change or Remove button carries: the visible word, then whose note and which day. The reader's own note says "you", the word the page shows.
*/
export function noteActionName(verb: 'Change' | 'Remove', authorName: string, day: string): string {
	return `${verb} ${noteWrittenBy(authorName, day)}`;
}

/**
The note a Remove question names: "the note you wrote on Nov 29, 2026" for the reader's own, the author's name for anyone else's.
*/
export function noteWrittenBy(authorWords: string, day: string): string {
	return `the note ${authorWords === READER_AS_ACTOR ? authorWords.toLowerCase() : authorWords} wrote on ${day}`;
}

/**
What a refused or failed note act says: the sentence the BFF wrote for a refusal a person can act on, otherwise what to do.
*/
export function noteFailureWords(error: unknown, act: NoteAct): string {
	if (isOffline(error)) return OFFLINE[act];
	if (error instanceof ClientReadError) {
		if (error.status === 404) return NOTE_GONE;
		if (error.status < 500 && !isRawBody(error.message)) return error.message;
	}
	return FAILED[act];
}

const NOTE_NEEDS_WORDS = 'Write something in the note before you save it.';

/**
What the BFF would refuse a draft for, said before the request: no words, or more than the limit. Undefined when it would take it.
*/
export function noteDraftWords(draft: string): string | undefined {
	const chars = [...draft.trim()].length;
	if (chars === 0) return NOTE_NEEDS_WORDS;
	if (chars > NOTE_BODY_MAX_CHARS) {
		return `A note can be up to ${NOTE_BODY_MAX_CHARS} characters. Yours is ${chars - NOTE_BODY_MAX_CHARS} over, so shorten it and save again.`;
	}
	return undefined;
}

export function isNearNoteLimit(draft: string): boolean {
	return [...draft].length >= NOTE_COUNT_SHOWN_FROM;
}
