import { forgetTypedForms } from '#lib/typedForms.js';
import { isRedirect } from '@sveltejs/kit';
import { loadEvent } from '#testing/loadEvent.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { blankAnswers, intakeDraft } from '#lib/intakeDraft.svelte.js';
import { handOffToIntake, takeIntakeHandoff } from '#lib/intakeHandoff.js';
import { load } from './+page.js';
import { practiceId } from './intakeFixture.js';

/**
Runs the door, and returns where it sent the reader.
*/
async function enter(search = ''): Promise<string> {
	const url = new URL(`https://example.test/practices/${practiceId}/clients/new${search}`);
	try {
		await load(loadEvent(load, { params: { practiceId }, url }));
	} catch (error) {
		if (isRedirect(error)) return error.location;
		throw error;
	}
	throw new Error('the intake door did not redirect');
}

beforeEach(() => {
	intakeDraft.clear();
	forgetTypedForms();
});

describe('the intake door, clients/new/+page.ts', () => {
	/*
	 * #1829: the search's fields reach intake in module memory, so the
	 * URL the door sends the reader to carries none of them. The door
	 * leaves the hand-off for the layout to take: SvelteKit runs this
	 * load to preload a link, before the click that hands anything over.
	 */
	it('puts no Client field in the URL, and leaves the hand-off for the layout', async () => {
		const fields = { name: 'Ana', dateOfBirth: '1990-01-02', email: 'ana@example.com', phone: '555-0100' };
		handOffToIntake(practiceId, fields);

		expect(await enter()).toBe(`/practices/${practiceId}/clients/new/name`);
		expect(intakeDraft.answers).toEqual(blankAnswers());
		expect(takeIntakeHandoff(practiceId)).toEqual(fields);
	});

	// The second Client of the day is not the first one again.
	it('opens a blank draft when nothing was handed over', async () => {
		intakeDraft.scope = practiceId;
		intakeDraft.update({ givenName: 'Sarah' });

		await enter();

		expect(intakeDraft.answers).toEqual(blankAnswers());
	});

	// `from` names a screen, not a Client, so it still rides the URL.
	it('keeps the screen that opened intake in the URL', async () => {
		expect(await enter('?from=overview')).toBe(`/practices/${practiceId}/clients/new/name?from=overview`);
	});
});
