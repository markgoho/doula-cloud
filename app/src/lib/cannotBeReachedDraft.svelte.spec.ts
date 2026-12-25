import { afterEach, describe, expect, it } from 'vitest';
import { CannotBeReachedDraft } from './cannotBeReachedDraft.svelte.js';
import { forgetTypedForms, typed } from './typedForms.js';

afterEach(() => {
	forgetTypedForms();
});

describe('the act’s draft', () => {
	it('keeps answers per Practice, mirrors them to the tab and forgets them on clear', () => {
		const draft = new CannotBeReachedDraft();
		draft.start('p1');
		draft.update({ staffId: 's1', reason: 'x' });
		draft.setCover('e1', 's2');

		const reopened = new CannotBeReachedDraft();
		reopened.start('p1');
		expect(reopened.answers).toMatchObject({ staffId: 's1', reason: 'x', cover: { e1: 's2' } });

		reopened.start('p2');
		expect(reopened.answers.staffId).toBe('');

		draft.keepCover(['e9']);
		expect(draft.answers.cover).toEqual({});

		draft.clear();
		expect(typed('cannot-be-reached:p1')).toBeUndefined();
		expect(draft.answers.staffId).toBe('');
	});

	it('does not reopen a Practice it already holds', () => {
		const draft = new CannotBeReachedDraft();
		draft.start('p1');
		draft.update({ reason: 'kept' });

		draft.start('p1');

		expect(draft.answers.reason).toBe('kept');
	});
});
