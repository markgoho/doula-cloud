import { describe, expect, it, vi } from 'vitest';
import { ClientReadError } from '#lib/clientDetail.js';
import { NOTE_BODY_MAX_CHARS } from '#lib/clientNotes.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import {
	isNearNoteLimit,
	noteActionName,
	noteDraftWords,
	noteFailureWords,
	noteReadWords,
	NOTE_COUNT_SHOWN_FROM
} from './noteWords.js';

describe('noteFailureWords', () => {
	it('says the act needs a connection when the request never arrived', () => {
		expect(noteFailureWords(new TypeError('Failed to fetch'), 'add')).toBe(
			'Adding a note needs a connection. Check your connection, then try again.'
		);
		expect(noteFailureWords(new TypeError('Failed to fetch'), 'change')).toBe(
			'Changing a note needs a connection. Check your connection, then try again.'
		);
		expect(noteFailureWords(new TypeError('Failed to fetch'), 'remove')).toBe(
			'Removing a note needs a connection. Check your connection, then try again.'
		);
	});

	it('says the BFF sentence for a refusal a person can act on', () => {
		expect(noteFailureWords(new ClientReadError('Only the person who wrote a note can change it.', 403), 'change')).toBe(
			'Only the person who wrote a note can change it.'
		);
	});

	it('says the note is gone for a 404', () => {
		expect(noteFailureWords(new ClientReadError('note not found', 404), 'remove')).toBe('This note is no longer here.');
	});

	it('says what to do for a server failure or a raw body', () => {
		expect(noteFailureWords(new ClientReadError('boom', 500), 'add')).toBe('We could not add the note. Try again.');
		expect(noteFailureWords(new ClientReadError('{"a":1}', 400), 'change')).toBe('We could not save the change. Try again.');
		expect(noteFailureWords(new Error('x'), 'remove')).toBe('We could not remove the note. Try again.');
	});
});

describe('a server failure with a body the BFF never sends', () => {
	it('is not a lost connection, even when the browser says it is offline', () => {
		vi.stubGlobal('navigator', { onLine: false });
		const error = new ClientReadError('{"error":"internal"}', 500);

		expect(noteFailureWords(error, 'add')).toBe('We could not add the note. Try again.');
		expect(noteFailureWords(error, 'change')).toBe('We could not save the change. Try again.');
		expect(noteFailureWords(error, 'remove')).toBe('We could not remove the note. Try again.');
		expect(noteReadWords(error)).toBe('We could not load the notes.');
		vi.unstubAllGlobals();
	});
});

describe('noteReadWords', () => {
	it('says what could not be loaded, keeps the connection words and the BFF sentence', () => {
		expect(noteReadWords(new ClientReadError('boom', 500))).toBe('We could not load the notes.');
		expect(noteReadWords(new TypeError('Failed to fetch'))).toBe(CONNECTION_PROBLEM);
		expect(noteReadWords(new ClientReadError('client not found', 404))).toBe('client not found');
	});
});

describe('noteActionName', () => {
	it('says the verb, whose note and which day', () => {
		expect(noteActionName('Remove', 'Dee Whitlock', 'Aug 13, 2026')).toBe('Remove the note Dee Whitlock wrote on Aug 13, 2026');
	});

	it('says "you" for the reader\'s own note', () => {
		expect(noteActionName('Change', 'You', 'Aug 13, 2026')).toBe('Change the note you wrote on Aug 13, 2026');
	});
});

describe('noteDraftWords', () => {
	it('says nothing for a draft the BFF would take, counting trimmed characters', () => {
		expect(noteDraftWords('Fine.')).toBeUndefined();
		expect(noteDraftWords(` ${'x'.repeat(NOTE_BODY_MAX_CHARS)} `)).toBeUndefined();
		expect(noteDraftWords('😀'.repeat(NOTE_BODY_MAX_CHARS))).toBeUndefined();
	});

	it('asks for words when there are none', () => {
		expect(noteDraftWords('')).toBe('Write something in the note before you save it.');
		expect(noteDraftWords(' \n\t ')).toBe('Write something in the note before you save it.');
	});

	it('says how far over the limit a draft is', () => {
		expect(noteDraftWords('x'.repeat(NOTE_BODY_MAX_CHARS + 1))).toBe(
			'A note can be up to 4000 characters. Yours is 1 over, so shorten it and save again.'
		);
	});
});

describe('isNearNoteLimit', () => {
	it('starts counting at nine tenths of the limit, in characters', () => {
		expect(isNearNoteLimit('x'.repeat(NOTE_COUNT_SHOWN_FROM - 1))).toBe(false);
		expect(isNearNoteLimit('x'.repeat(NOTE_COUNT_SHOWN_FROM))).toBe(true);
		expect(isNearNoteLimit('😀'.repeat(NOTE_COUNT_SHOWN_FROM))).toBe(true);
	});
});
