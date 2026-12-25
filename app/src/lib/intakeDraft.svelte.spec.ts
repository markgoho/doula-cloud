import { beforeEach, describe, expect, it } from 'vitest';
import { blankAnswers, IntakeDraft, intakeDraft } from './intakeDraft.svelte.js';
import { forgetTypedForms, keepTyped, typed } from './typedForms.js';

beforeEach(() => {
	forgetTypedForms();
});

describe('IntakeDraft', () => {
	it('starts blank', () => {
		const draft = new IntakeDraft();

		expect(draft.answers).toEqual(blankAnswers());
		expect(draft.hasGivenName).toBe(false);
	});

	// ADR-0017: the search that fronts intake carries whatever was typed
	// into it, so a genuinely new Client costs nothing to search first.
	it('seeds an empty draft from what the search carried', () => {
		const draft = new IntakeDraft();

		draft.start('p1', { givenName: 'Sarah', phone: '555-0100' });

		expect(draft.answers.givenName).toBe('Sarah');
		expect(draft.answers.phone).toBe('555-0100');
		expect(draft.hasGivenName).toBe(true);
	});

	it('never overwrites what has been typed with what was searched', () => {
		const draft = new IntakeDraft();
		draft.start('p1', { givenName: 'Sarah' });
		draft.update({ givenName: 'Sara' });

		draft.start('p1', { givenName: 'Sarah' });

		expect(draft.answers.givenName).toBe('Sara');
	});

	// The layout seeds from the query string on every render, and a reader
	// who clears the given name to retype it flips `hasGivenName` back to
	// false -- so a seed carrying empty strings would wipe the phone,
	// email and date of birth already typed on the pages after it.
	it('never seeds a key the search did not carry', () => {
		const draft = new IntakeDraft();
		draft.start('p1', { givenName: 'Sarah', phone: '555-0100' });
		draft.update({ givenName: '' });

		draft.start('p1', {});

		expect(draft.answers.phone).toBe('555-0100');
	});

	/*
	 * #1829: the search hands what was typed to the intake door in module
	 * memory, not the URL, so a reload of the name question has only the
	 * draft's own mirror to read it back from.
	 */
	it('carries what the search typed into the draft and its mirror, so a reload keeps it', () => {
		const draft = new IntakeDraft();
		draft.start('p1');

		draft.carry({ name: ' Yar ', dateOfBirth: '1990-01-02', email: 'yar@example.com', phone: '' });

		expect(draft.answers).toMatchObject({
			givenName: 'Yar',
			dateOfBirth: '1990-01-02',
			email: 'yar@example.com',
			phone: ''
		});
		const reloaded = new IntakeDraft();
		reloaded.start('p1');
		expect(reloaded.answers).toEqual(draft.answers);
		expect(reloaded.searchedName).toBeUndefined();
	});

	it('keeps a name of two or more words out of every field, and across a reload', () => {
		const draft = new IntakeDraft();
		draft.start('p1');

		draft.carry({ name: 'Yar Pell', dateOfBirth: '', email: '', phone: '555-0100' });

		expect(draft.answers.givenName).toBe('');
		expect(draft.answers.phone).toBe('555-0100');
		expect(draft.searchedName).toBe('Yar Pell');
		const reloaded = new IntakeDraft();
		reloaded.start('p1');
		expect(reloaded.searchedName).toBe('Yar Pell');
		expect(reloaded.answers).not.toHaveProperty('searchedName');
	});

	/*
	 * #1835: the search reads them back when the name question's Back
	 * returns to it, so the four boxes show what was typed there -- the
	 * typed words, not what the name question has made of them since.
	 */
	it('keeps the four values the search typed, as typed, across a reload', () => {
		const search = { name: 'Yar Pell', dateOfBirth: '1990-01-02', email: 'yar@example.com', phone: '' };
		const draft = new IntakeDraft();
		draft.start('p1');
		draft.carry(search);

		draft.update({ givenName: 'Yara', email: 'yara@example.com' });

		expect(draft.searched).toEqual(search);
		const reloaded = new IntakeDraft();
		reloaded.start('p1');
		expect(reloaded.searched).toEqual(search);
	});

	it('carries nothing when the search handed nothing over', () => {
		const draft = new IntakeDraft();
		draft.start('p1');

		draft.carry(undefined);

		expect(draft.answers).toEqual(blankAnswers());
		expect(typed('intake:p1')).toBeUndefined();
	});

	it('drops the draft when the Practice changes', () => {
		const draft = new IntakeDraft();
		draft.start('p1', { givenName: 'Sarah' });
		draft.visit('name');

		draft.start('p2');

		expect(draft.answers).toEqual(blankAnswers());
		expect(draft.visitedSteps).toEqual([]);
	});

	it('records a Practice-defined answer under its field id', () => {
		const draft = new IntakeDraft();
		draft.start('p1');

		draft.setFieldValue('allergies', 'None');
		draft.setFieldValue('consents', ['photos', 'email']);

		expect(draft.answers.fieldValues).toEqual({ allergies: 'None', consents: ['photos', 'email'] });
	});

	it('counts a step once however many times it is walked', () => {
		const draft = new IntakeDraft();

		draft.visit('name');
		draft.visit('name');
		draft.visit('email');

		expect(draft.visitedSteps).toEqual(['name', 'email']);
	});

	it('leaves nothing behind once it is cleared', () => {
		const draft = new IntakeDraft();
		draft.start('p1', { givenName: 'Sarah' });
		draft.visit('name');
		draft.matches = [];
		draft.origin = 'overview';
		draft.carry({ name: 'Sarah Lee', dateOfBirth: '', email: '', phone: '' });

		draft.clear();

		expect(draft.answers).toEqual(blankAnswers());
		expect(draft.visitedSteps).toEqual([]);
		expect(draft.origin).toBeUndefined();
		expect(draft.searchedName).toBeUndefined();
		expect(draft.searched).toBeUndefined();
		expect(typed('intake:p1')).toBeUndefined();
		expect(typed('intake:p1:searched')).toBeUndefined();
	});

	it('exports one draft the whole flow shares', () => {
		expect(intakeDraft).toBeInstanceOf(IntakeDraft);
	});
});

describe('IntakeDraft and the browser it runs in', () => {
	it('reads a draft back after a page load', () => {
		const first = new IntakeDraft();
		first.start('p1');
		first.update({ givenName: 'Sarah', addressLocality: 'Rochester' });

		const second = new IntakeDraft();
		second.start('p1');

		expect(second.answers.givenName).toBe('Sarah');
		expect(second.answers.addressLocality).toBe('Rochester');
	});

	// #1610: a Client's details journey keeps its own copy, so it never
	// reopens a half-typed new Client's answers, nor the reverse.
	it('keeps the stored copy of a second journey apart', () => {
		const intake = new IntakeDraft();
		intake.start('p1');
		intake.update({ givenName: 'Sarah' });

		const details = new IntakeDraft('details');
		details.start('p1');

		expect(details.answers.givenName).toBe('');
	});

	it('fills in anything an older stored draft did not carry', () => {
		keepTyped('intake:p1', { givenName: 'Sarah' });

		const draft = new IntakeDraft();
		draft.start('p1');

		expect(draft.answers).toEqual({ ...blankAnswers(), givenName: 'Sarah' });
	});

	// #3177
	it('keeps the Consultation Request it came from across a reload, and drops it on clear', () => {
		const draft = new IntakeDraft();
		draft.start('p1');
		draft.carryRequest(undefined);
		expect(draft.requestId).toBeUndefined();
		draft.carryRequest('request-1');

		const reloaded = new IntakeDraft();
		reloaded.start('p1');
		expect(reloaded.requestId).toBe('request-1');

		draft.clear();
		expect(draft.requestId).toBeUndefined();
		const again = new IntakeDraft();
		again.start('p1');
		expect(again.requestId).toBeUndefined();
	});
});

describe('a form the service keeps until it is saved (#1715)', () => {
	const kept = {
		id: 'd-1',
		givenName: 'Millie',
		familyName: 'Boyd',
		preferredName: '',
		email: 'millie@example.com',
		phone: '585',
		startedAt: '2026-12-24T15:00:00Z',
		changedAt: '2026-12-24T15:00:00Z'
	};

	it('has a name of its own from the first key, which a reload keeps', () => {
		const draft = new IntakeDraft();
		draft.start('p1');
		draft.markSaved();
		expect(draft.id).toBeUndefined();

		draft.type({ givenName: 'Mil' });
		const { id } = draft;
		draft.type({ givenName: 'Millie' });
		draft.markSaved();

		const reloaded = new IntakeDraft();
		reloaded.start('p1');
		expect(reloaded).toMatchObject({ id, isSaved: true });
		reloaded.clear();
		expect(reloaded.id).toBeUndefined();
	});

	it('goes on from what the service has, in place of another form', () => {
		const draft = new IntakeDraft();
		draft.start('p1');
		draft.type({ givenName: 'Anne', preferredName: 'Annie' });

		draft.resume(kept);

		expect(draft).toMatchObject({ id: 'd-1', isSaved: true, requestId: undefined });
		expect(draft.answers).toMatchObject({ givenName: 'Millie', familyName: 'Boyd', preferredName: '', email: 'millie@example.com', phone: '585' });
	});

	it('keeps what this tab typed of it and has not saved', () => {
		const draft = new IntakeDraft();
		draft.start('p1');
		draft.resume(kept);
		draft.type({ givenName: 'Milly' });

		draft.resume(kept);

		expect(draft.answers.givenName).toBe('Milly');
	});

	it('names its Consultation Request again', () => {
		const draft = new IntakeDraft();
		draft.start('p1');

		draft.resume({ ...kept, consultationRequestId: 'request-1', requestName: 'Millie Boyd' });
		expect(draft).toMatchObject({ requestId: 'request-1', searchedName: 'Millie Boyd' });

		draft.resume({ ...kept, id: 'd-2', consultationRequestId: 'request-1' });
		expect(draft.searchedName).toBeUndefined();
	});
});
