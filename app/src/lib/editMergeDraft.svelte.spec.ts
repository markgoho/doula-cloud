import { afterEach, describe, expect, it, vi } from 'vitest';
import { blankClientFields, type CollisionMatch } from './client.js';
import { EditMergeDraft } from './editMergeDraft.svelte.js';

const match = { id: 'client-2', givenName: 'Alma' } as CollisionMatch;
const typed = { ...blankClientFields(), givenName: 'Dana', phone: '585-555-0176' };

afterEach(() => {
	vi.restoreAllMocks();
	sessionStorage.clear();
});

describe('a refused save carried through a reload', () => {
	it('reads the draft back in a fresh module for the same Client only', () => {
		new EditMergeDraft().open('client-1', typed, [match], '/back');

		const other = new EditMergeDraft();
		other.restore('client-9');
		expect(other.matches).toEqual([]);

		const reloaded = new EditMergeDraft();
		reloaded.restore('client-1');
		expect(reloaded).toMatchObject({ clientId: 'client-1', fields: typed, matches: [match], backHref: '/back' });
	});

	it('keeps what the module already holds over what the tab stored', () => {
		new EditMergeDraft().open('client-1', typed, [match]);
		const held = new EditMergeDraft();
		held.open('client-3', blankClientFields(), [{ ...match, id: 'client-4' }]);

		held.restore('client-1');

		expect(held.clientId).toBe('client-3');
	});

	it('forgets the stored draft when it is cleared, and reads none with no matches in it', () => {
		const draft = new EditMergeDraft();
		draft.open('client-1', typed, [match]);
		draft.clear();
		draft.clear();
		expect(sessionStorage.getItem('doula-cloud:edit-merge:client-1')).toBeNull();

		sessionStorage.setItem('doula-cloud:edit-merge:client-1', JSON.stringify({ fields: typed, matches: [] }));
		draft.restore('client-1');
		expect(draft.clientId).toBe('');
	});

	it('drops what a reload left in the tab when the Client is opened again, whatever the module holds', () => {
		new EditMergeDraft().open('client-1', typed, [match]);
		const reloaded = new EditMergeDraft();
		reloaded.open('client-3', blankClientFields(), [match]);

		reloaded.discard('client-1');

		expect(sessionStorage.getItem('doula-cloud:edit-merge:client-1')).toBeNull();
		expect(reloaded.clientId).toBe('client-3');
		reloaded.discard('client-3');
		expect(reloaded.matches).toEqual([]);
	});

	it('drops only the tab\'s copy when the record is opened again', () => {
		const draft = new EditMergeDraft();
		draft.open('client-1', typed, [match]);

		draft.forgetStored('client-1');

		expect(sessionStorage.getItem('doula-cloud:edit-merge:client-1')).toBeNull();
		expect(draft.matches).toEqual([match]);
	});

	it('still holds the draft in memory when the browser refuses storage', () => {
		for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
			vi.spyOn(Storage.prototype, method).mockImplementation(() => {
				throw new Error('refused');
			});
		}
		const draft = new EditMergeDraft();

		draft.restore('client-1');
		draft.open('client-1', typed, [match]);
		expect(draft.matches).toEqual([match]);
		draft.clear();

		expect(draft.matches).toEqual([]);
	});
});
