import { afterEach, describe, expect, it } from 'vitest';
import { blankClientFields, type CollisionMatch } from './client.js';
import { EditMergeDraft } from './editMergeDraft.svelte.js';
import { forgetTypedForms, keepTyped, typed } from './typedForms.js';

const match = { id: 'client-2', givenName: 'Alma' } as CollisionMatch;
const fields = { ...blankClientFields(), givenName: 'Dana', phone: '585-555-0176' };

afterEach(() => {
	forgetTypedForms();
});

describe('a refused save carried through a reload', () => {
	it('reads the draft back in a fresh module for the same Client only', () => {
		new EditMergeDraft().open('client-1', fields, [match], '/back');

		const other = new EditMergeDraft();
		other.restore('client-9');
		expect(other.matches).toEqual([]);

		const reloaded = new EditMergeDraft();
		reloaded.restore('client-1');
		expect(reloaded).toMatchObject({ clientId: 'client-1', fields, matches: [match], backHref: '/back' });
	});

	it('keeps what the module already holds over what the tab stored', () => {
		new EditMergeDraft().open('client-1', fields, [match]);
		const held = new EditMergeDraft();
		held.open('client-3', blankClientFields(), [{ ...match, id: 'client-4' }]);

		held.restore('client-1');

		expect(held.clientId).toBe('client-3');
	});

	it('forgets the stored draft when it is cleared, and reads none with no matches in it', () => {
		const draft = new EditMergeDraft();
		draft.open('client-1', fields, [match]);
		draft.clear();
		draft.clear();
		expect(typed('edit-merge:client-1')).toBeUndefined();

		keepTyped('edit-merge:client-1', { fields, matches: [] });
		draft.restore('client-1');
		expect(draft.clientId).toBe('');
	});

	it('drops what a reload left in the tab when the Client is opened again, whatever the module holds', () => {
		new EditMergeDraft().open('client-1', fields, [match]);
		const reloaded = new EditMergeDraft();
		reloaded.open('client-3', blankClientFields(), [match]);

		reloaded.discard('client-1');

		expect(typed('edit-merge:client-1')).toBeUndefined();
		expect(reloaded.clientId).toBe('client-3');
		reloaded.discard('client-3');
		expect(reloaded.matches).toEqual([]);
	});

	it('drops only the tab\'s copy when the record is opened again', () => {
		const draft = new EditMergeDraft();
		draft.open('client-1', fields, [match]);

		draft.forgetStored('client-1');

		expect(typed('edit-merge:client-1')).toBeUndefined();
		expect(draft.matches).toEqual([match]);
	});
});
