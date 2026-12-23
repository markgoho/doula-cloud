import { describe, expect, it, vi } from 'vitest';
import { RefusalError } from './formErrors.js';
import { addHandoffNote, HANDOFF_NOTE_MAX_CHARS, handoffDraftWords, handoffFailureWords, loadHandoffNotes } from './handoffNotes.js';
import { jsonResponse } from './testResponse.js';

const reference = { practiceId: 'p', engagementId: 'e' };
const path = '/api/practices/p/engagements/e/handoff-notes';
const TRY_AGAIN = 'We could not add the note. Try again.';

describe('loadHandoffNotes', () => {
	it('reads the first page, then the page after a cursor', async () => {
		const fetcher = vi.fn(() => Promise.resolve(jsonResponse({ items: [], hasMore: false })));
		await loadHandoffNotes(fetcher, reference);
		await loadHandoffNotes(fetcher, reference, 'c1');
		expect(fetcher.mock.calls).toEqual([[path], [`${path}?cursor=c1`]]);
	});

	it('throws the refusal', async () => {
		await expect(loadHandoffNotes(() => Promise.resolve(new Response('no', { status: 403 })), reference)).rejects.toBeInstanceOf(RefusalError);
	});
});

describe('addHandoffNote', () => {
	it('sends the words and gives back the note', async () => {
		const note = { id: 'n', body: 'Room 4', authorId: 's', authorName: 'Priya', createdAt: '2027-02-10T08:00:00Z' };
		const fetcher = vi.fn(() => Promise.resolve(jsonResponse(note)));
		await expect(addHandoffNote(fetcher, reference, 'Room 4')).resolves.toEqual(note);
		expect(fetcher).toHaveBeenCalledWith(path, expect.objectContaining({ method: 'POST', body: '{"body":"Room 4"}' }));
	});

	it('throws the refusal', async () => {
		await expect(addHandoffNote(() => Promise.resolve(new Response('no', { status: 403 })), reference, 'x')).rejects.toBeInstanceOf(RefusalError);
	});
});

describe('handoffDraftWords', () => {
	it('refuses an empty note and one too long, counting a character as a reader does', () => {
		expect(handoffDraftWords('  \n')).toBe('Write something in the note before you save it.');
		expect(handoffDraftWords('👶'.repeat(HANDOFF_NOTE_MAX_CHARS))).toBeUndefined();
		expect(handoffDraftWords('a'.repeat(HANDOFF_NOTE_MAX_CHARS + 3))).toContain('Yours is 3 over');
	});
});

describe('handoffFailureWords', () => {
	it('repeats what the BFF refused, but not a server failure or a raw body', () => {
		expect(handoffFailureWords(new RefusalError('Shorten the note.', undefined, 400))).toBe('Shorten the note.');
		expect(handoffFailureWords(new RefusalError('boom', undefined, 500))).toBe(TRY_AGAIN);
		expect(handoffFailureWords(new RefusalError('boom'))).toBe(TRY_AGAIN);
		expect(handoffFailureWords(new RefusalError('{"code":"x"}', undefined, 404))).toBe(TRY_AGAIN);
	});

	it('says a connection is needed when there is none', () => {
		expect(handoffFailureWords(new TypeError('Failed to fetch'))).toBe('Adding a note needs a connection. Check your connection, then try again.');
		expect(handoffFailureWords(new Error('other'))).toBe(TRY_AGAIN);
	});
});
