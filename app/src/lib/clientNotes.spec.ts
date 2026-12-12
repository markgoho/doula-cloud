import { describe, expect, it, vi } from 'vitest';
import {
	addClientNote,
	changeClientNote,
	isNoteActivityEvent,
	loadClientNotes,
	NOTE_ACTIVITY_EVENTS,
	removeClientNote,
	type ClientNote
} from './clientNotes.js';
import { ClientReadError } from './clientDetail.js';
import { jsonResponse as response } from './testResponse.js';

const note: ClientNote = {
	id: 'note-1',
	body: 'Asked for the water tub next time.',
	authorName: 'Aditi Sundaram',
	authorId: 'staff-1',
	createdAt: '2025-03-01T10:00:00Z',
	canChange: true,
	canRemove: true
};

const base = '/api/practices/practice-1/clients/client-1/notes';

describe('loadClientNotes', () => {
	it('reads the first page', async () => {
		const page = { items: [note], hasMore: false };
		const fetcher = vi.fn().mockResolvedValue(response(page));

		expect(await loadClientNotes(fetcher, 'practice-1', 'client-1')).toEqual(page);
		expect(fetcher).toHaveBeenCalledWith(base);
	});

	it('resumes from a cursor, escaped', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClientNotes(fetcher, 'practice-1', 'client-1', 'a b+c');

		expect(fetcher).toHaveBeenCalledWith(`${base}?cursor=a%20b%2Bc`);
	});

	it('throws the BFF message with the status it answered', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('client not found', 404));

		const failed = loadClientNotes(fetcher, 'practice-1', 'client-1');
		await expect(failed).rejects.toBeInstanceOf(ClientReadError);
		await expect(failed).rejects.toMatchObject({ message: 'client not found', status: 404 });
	});
});

describe('a success the BFF sent with a body that is not JSON', () => {
	it.each([
		['read', (fetcher: () => Promise<Response>) => loadClientNotes(fetcher, 'practice-1', 'client-1')],
		['add', (fetcher: () => Promise<Response>) => addClientNote(fetcher, 'practice-1', 'client-1', 'x')],
		['change', (fetcher: () => Promise<Response>) => changeClientNote(fetcher, 'practice-1', 'client-1', 'note-1', 'x')]
	])('on a %s is a ClientReadError, never a TypeError', async (_act, act) => {
		const fetcher = vi.fn().mockResolvedValue(new Response('<html>', { status: 200 }));

		const failed = act(fetcher);
		await expect(failed).rejects.toBeInstanceOf(ClientReadError);
		await expect(failed).rejects.toMatchObject({ status: 200 });
	});
});

describe('addClientNote', () => {
	it('posts the body as JSON and returns the note', async () => {
		const fetcher = vi.fn().mockResolvedValue(response(note, 201));

		expect(await addClientNote(fetcher, 'practice-1', 'client-1', note.body)).toEqual(note);
		expect(fetcher).toHaveBeenCalledWith(base, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ body: note.body })
		});
	});

	it('throws the sentence the BFF wrote for a refused body', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response({ code: 'invalid_argument', message: 'Write something in the note before you save it.' }, 400));

		await expect(addClientNote(fetcher, 'practice-1', 'client-1', ' ')).rejects.toThrow(
			'Write something in the note before you save it.'
		);
	});
});

describe('changeClientNote', () => {
	it('patches the note and returns it with its changedAt', async () => {
		const changed = { ...note, changedAt: '2025-03-02T10:00:00Z' };
		const fetcher = vi.fn().mockResolvedValue(response(changed));

		expect(await changeClientNote(fetcher, 'practice-1', 'client-1', 'note-1', 'new')).toEqual(changed);
		expect(fetcher).toHaveBeenCalledWith(`${base}/note-1`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ body: 'new' })
		});
	});

	it('throws on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('Only the person who wrote a note can change it.', 403));

		await expect(changeClientNote(fetcher, 'practice-1', 'client-1', 'note-1', 'x')).rejects.toMatchObject({
			status: 403
		});
	});
});

describe('removeClientNote', () => {
	it('deletes the note', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response(undefined, { status: 204 }));

		await removeClientNote(fetcher, 'practice-1', 'client-1', 'note-1');

		expect(fetcher).toHaveBeenCalledWith(`${base}/note-1`, { method: 'DELETE' });
	});

	it('throws on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('note not found', 404));

		await expect(removeClientNote(fetcher, 'practice-1', 'client-1', 'note-1')).rejects.toThrow('note not found');
	});
});

describe('isNoteActivityEvent', () => {
	it('names the three events a note writes and no other', () => {
		expect(NOTE_ACTIVITY_EVENTS).toEqual(['note_added', 'note_changed', 'note_removed']);
		expect(isNoteActivityEvent('note_changed')).toBe(true);
		expect(isNoteActivityEvent('updated')).toBe(false);
	});
});
