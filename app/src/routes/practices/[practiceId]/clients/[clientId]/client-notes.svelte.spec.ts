import { defined } from '#testing/defined.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientNote, ClientNotesPage } from '#lib/clientNotes.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import NotesSection from './NotesSection.svelte';
import { notesPage, otherNote, ownNote } from './clientRecord.fixture.js';
import { fixture } from './page.fixture.js';
import { toPageState } from '../../../../routeFixture.js';
import { apiFetchWithSession, pageState } from '#testing/routePage.js';
import '#lib/styles/app.css';

vi.mock('#lib/api.js', () => import('#testing/routePage.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

const practiceId = defined(fixture.params.practiceId);
const clientId = defined(fixture.params.clientId);
const base = `/api/practices/${practiceId}/clients/${clientId}/notes`;

const added: ClientNote = {
	...ownNote,
	id: 'note-3',
	body: 'Wants the doula to call before the birth.',
	createdAt: '2026-12-10T15:00:00Z',
	changedAt: undefined
};

interface SetupOptions {
	first?: ClientNotesPage;
	readStatus?: number;
	readError?: Error;
	more?: ClientNotesPage;
	moreStatus?: number;
	moreError?: Error;
	canAdd?: boolean;
	staffId?: string;
	width?: number;
	write?: () => Promise<Response>;
	isFormOpen?: boolean;
}

interface Calls {
	method: string;
	path: string;
	body?: string;
}

async function setup({
	first = notesPage,
	readStatus = 200,
	readError,
	more = { items: [], hasMore: false },
	moreStatus = 200,
	moreError,
	canAdd,
	staffId,
	width = 1440,
	write,
	isFormOpen = true
}: SetupOptions = {}) {
	await testPage.viewport(width, 900);
	const calls: Calls[] = [];
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const method = init?.method ?? 'GET';
		calls.push({ method, path, body: init?.body as string | undefined });
		if (method !== 'GET') return write ? write() : Promise.resolve(jsonResponse({}));
		if (moreError && path.includes('?cursor=')) return Promise.reject(moreError);
		if (path.includes('?cursor=')) return Promise.resolve(jsonResponse(more, moreStatus));
		if (readError) return Promise.reject(readError);
		return Promise.resolve(jsonResponse(first, readStatus));
	});
	await render(NotesSection, { practiceId, clientId, zone: 'America/New_York', canAdd, staffId });
	if (canAdd !== false && isFormOpen) await testPage.getByRole('button', { name: 'Add a note' }).click();
	return { calls };
}

const WHO_READS =
	"The Owner, Admins, employees and this Client's contractors read these, not Clients.";
const removeHeading ='Remove the note Anne-Marie Ochieng-Whitfield wrote on Nov 20, 2026?';

const field = (name: string) => testPage.getByRole('textbox', { name });
const hidden = () => document.querySelector('[aria-live="polite"]')!.textContent;
const button = (name: string) =>
	name === 'Change' || name === 'Remove'
		? testPage.getByRole('button', { name: new RegExp(`^${name} the note`) })
		: testPage.getByRole('button', { name, exact: true });

const refusedChange = {
	write: () => Promise.resolve(jsonResponse({ code: 'forbidden', message: 'Only the person who wrote a note can change it.' }, 403))
};

async function addNote(text: string) {
	await field('Add a note').fill(text);
	await button('Add note').click();
}

async function changeNote(text: string) {
	await button('Change').click();
	await field('Change note').fill(text);
	await button('Save').click();
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	pageState.url = new URL(fixture.url);
});

describe('reading the notes', () => {
	it('lists each note with its words, author, day and time, and when it was changed', async () => {
		await setup();

		await expect.element(testPage.getByText('Gave birth at home last time and wants the same.', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Anne-Marie Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByText('Nov 20, 2026, 10:04am')).toBeVisible();
		await expect.element(testPage.getByText('Changed Nov 22, 2026, 10:00am')).toBeVisible();
		await expect.element(testPage.getByText('Prefers calls after nine in the morning.')).toBeVisible();
		await expect.element(testPage.getByText('Bethany Kroll')).toBeVisible();
	});

	it('says the day and clock time a note was changed in the Practice zone, and keeps the instant', async () => {
		const changedAt = '2026-11-23T03:30:00Z';
		await setup({ first: { ...notesPage, items: [{ ...ownNote, changedAt }, otherNote] } });

		const changed = testPage.getByText('Changed Nov 22, 2026, 10:30pm');
		await expect.element(changed).toBeVisible();
		await expect.element(changed).toHaveAttribute('datetime', changedAt);
	});

	it('offers Change and Remove only where the BFF said the reader may', async () => {
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Change' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Remove' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Change' }).elements()).toHaveLength(1);
		expect(testPage.getByRole('button', { name: 'Remove' }).elements()).toHaveLength(1);
	});

	it('says No notes, with Add a note beside the heading that opens the box and its one hint', async () => {
		await setup({ first: { items: [], hasMore: false }, isFormOpen: false });

		await expect.element(testPage.getByText('No notes', { exact: true })).toBeVisible();
		await expect.element(field('Add a note')).not.toBeInTheDocument();
		await testPage.getByRole('button', { name: 'Add a note' }).click();
		await expect.element(field('Add a note')).toHaveFocus();
		await expect.element(testPage.getByText(WHO_READS)).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Add a note' })).toHaveFocus();
	});

	it.each([375, 320])('takes a label and a short hint before the Add box at %ipx', async (width) => {
		await setup({ first: { items: [], hasMore: false }, width });
		await expect.element(field('Add a note')).toBeVisible();

		const label = document.querySelector('label')!;
		const hint = testPage.getByText(WHO_READS).element();
		const box = field('Add a note').element();

		const linesOf = (element: Element) => {
			const range = document.createRange();
			range.selectNodeContents(element);
			return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
		};
		const lines = linesOf(label) + linesOf(hint);

		expect(lines).toBeLessThanOrEqual(width === 320 ? 4 : 3);
		expect(hint.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.getBoundingClientRect().top);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
	});

	it('names whose note and which day on every Change and Remove', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('button', { name: 'Change the note Anne-Marie Ochieng-Whitfield wrote on Nov 20, 2026', exact: true }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Remove the note Anne-Marie Ochieng-Whitfield wrote on Nov 20, 2026', exact: true }))
			.toBeVisible();
	});

	it('says You for the signed-in reader\'s own note, on the line, the buttons and the Remove question (#3270)', async () => {
		await setup({ staffId: ownNote.authorId });

		await expect.element(testPage.getByText('You', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Anne-Marie Ochieng-Whitfield')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Bethany Kroll')).toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Change the note you wrote on Nov 20, 2026', exact: true }))
			.toBeVisible();
		await testPage.getByRole('button', { name: 'Remove the note you wrote on Nov 20, 2026', exact: true }).click();
		await expect.element(testPage.getByText('Remove the note you wrote on Nov 20, 2026?')).toBeVisible();
	});

	it('draws no form, no Change and no empty-line invitation where the record takes no more notes', async () => {
		await setup({ canAdd: false });

		await expect.element(testPage.getByText('Prefers calls after nine in the morning.')).toBeVisible();
		await expect.element(field('Add a note')).not.toBeInTheDocument();
		await expect.element(button('Add note')).not.toBeInTheDocument();
		await expect.element(button('Change')).not.toBeInTheDocument();
		await expect.element(button('Remove')).toBeVisible();
	});

	it('says only that there are no notes where the record takes no more', async () => {
		await setup({ first: { items: [], hasMore: false }, canAdd: false });

		await expect.element(testPage.getByText('No notes.', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText(/Write down/)).not.toBeInTheDocument();
		await expect.element(field('Add a note')).not.toBeInTheDocument();
	});

	it('says showing more needs a connection when that request never arrives', async () => {
		await setup({ moreError: new TypeError('Failed to fetch') });
		await button('Show more notes').click();

		await expect
			.element(testPage.getByText('We could not reach the service. Check your connection and try again.'))
			.toBeVisible();
	});

	it('says the notes could not be read, and reads them again', async () => {
		const { calls } = await setup({ readStatus: 500 });

		await expect.element(testPage.getByText('We could not load the notes.')).toBeVisible();
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse(notesPage)));
		await button('Try again').click();

		await expect.element(testPage.getByText('Prefers calls after nine in the morning.')).toBeVisible();
		expect(calls).toHaveLength(1);
	});

	it('says the service could not be reached when the read never arrives', async () => {
		await setup({ readError: new TypeError('Failed to fetch') });

		await expect
			.element(testPage.getByText('We could not reach the service. Check your connection and try again.'))
			.toBeVisible();
	});

	it('names what is loading while the read is in flight', async () => {
		apiFetchWithSession.mockImplementation(() => new Promise(() => {}));
		await render(NotesSection, { practiceId, clientId, zone: 'America/New_York' });

		await expect.element(testPage.getByRole('status', { name: 'Loading the notes' })).toBeInTheDocument();
		await expect.element(testPage.getByText('Bethany Kroll')).not.toBeInTheDocument();
	});

	it('shows more notes from the cursor and then no button', async () => {
		const older: ClientNote = { ...otherNote, id: 'note-9', body: 'Allergic to latex.' };
		const { calls } = await setup({ more: { items: [older], hasMore: false } });
		await button('Show more notes').click();

		await expect.element(testPage.getByText('Allergic to latex.')).toBeVisible();
		expect(calls.at(-1)?.path).toBe(`${base}?cursor=cursor-n2`);
		await expect.element(button('Show more notes')).not.toBeInTheDocument();
	});

	it('keeps the notes and offers Try again beside a refused Show more notes', async () => {
		await setup({ moreStatus: 500 });
		await button('Show more notes').click();

		await expect.element(testPage.getByText('We could not load more notes.')).toBeVisible();
		await expect.element(testPage.getByText('Prefers calls after nine in the morning.')).toBeVisible();
		await expect.element(button('Try again')).toBeVisible();
	});
});

describe('adding a note', () => {
	it('says only Staff at this Practice see notes, and counts nothing far from the limit', async () => {
		await setup();

		await expect.element(testPage.getByText(WHO_READS)).toBeVisible();
		await field('Add a note').fill('x'.repeat(100));
		await expect.element(testPage.getByText(/characters remaining/)).not.toBeInTheDocument();
	});

	it('counts near the limit, and says how many are too many', async () => {
		await setup();
		await field('Add a note').fill('x'.repeat(3700));

		await expect.element(testPage.getByText('You have 300 characters remaining')).toBeVisible();
		await field('Add a note').fill('x'.repeat(4003));
		await expect.element(testPage.getByText('You have 3 characters too many')).toBeVisible();
	});

	it('keeps the hidden count in step with the visible one over the limit, at it and back under', async () => {
		await setup();

		await field('Add a note').fill('x'.repeat(5000));
		await expect.poll(hidden, { timeout: 3000 }).toBe('You have 1000 characters too many');

		await field('Add a note').fill('x'.repeat(4000));
		await expect.element(testPage.getByText('You have 0 characters remaining').nth(1)).toBeVisible();
		expect(hidden()).toBe('You have 0 characters remaining');

		await field('Add a note').fill('x'.repeat(3990));
		expect(hidden()).toBe('You have 10 characters remaining');
	});

	it('scrolls the confirmation and the new note into view after an add', async () => {
		const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
		await setup({ width: 375, write: () => Promise.resolve(jsonResponse(added, 201)) });
		await addNote('Wants the doula to call before the birth.');

		await expect.element(testPage.getByText('Note added.')).toBeVisible();
		expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' });
		expect(scrolled).not.toHaveBeenCalledWith({ block: 'start' });
		expect(scrolled.mock.contexts.map((element) => (element as HTMLElement).tagName)).toContain('LI');
		scrolled.mockRestore();
	});

	it.each([
		['a short note', 'Wants the doula to call before the birth.'],
		['a note at the limit', 'x'.repeat(4000)]
	])('keeps the confirmation and %s on screen at 375, clear of the top edge', async (_name, body) => {
		await setup({ width: 375, write: () => Promise.resolve(jsonResponse({ ...added, body }, 201)) });
		await expect.element(testPage.getByText(ownNote.body)).toBeVisible();
		await field('Add a note').fill(body);
		field('Add a note').element().scrollIntoView({ block: 'start' });
		await button('Add note').click();

		await expect.element(testPage.getByText('Note added.')).toBeVisible();
		await expect.poll(() => document.querySelector('[data-note="note-3"]')!.getBoundingClientRect().top).toBeGreaterThan(0);
		const confirmation = testPage.getByText('Note added.').element().getBoundingClientRect();
		const note = document.querySelector('[data-note="note-3"]')!.getBoundingClientRect();
		expect(confirmation.top).toBeGreaterThan(0);
		expect(confirmation.bottom).toBeLessThanOrEqual(innerHeight);
		expect(note.top).toBeGreaterThanOrEqual(confirmation.bottom);
		expect(note.top).toBeLessThan(innerHeight);
	});

	it('says a note was added when the notes could not be read', async () => {
		await setup({ readStatus: 500, write: () => Promise.resolve(jsonResponse(added, 201)) });
		await field('Add a note').fill(added.body);
		await button('Add note').click();

		await expect.element(testPage.getByText('Note added.')).toBeVisible();
	});

	it('puts the new note first, clears the field and says so', async () => {
		apiFetchWithSession.mockReset();
		const { calls } = await setup({ write: () => Promise.resolve(jsonResponse(added, 201)) });
		await field('Add a note').fill('Wants the doula to call before the birth.');
		await button('Add note').click();

		await expect.element(testPage.getByText('Note added.')).toBeVisible();
		await expect.element(testPage.getByText('Wants the doula to call before the birth.', { exact: true }).first()).toBeVisible();
		await expect.element(field('Add a note')).not.toBeInTheDocument();
		expect(calls.at(-1)).toEqual({
			method: 'POST',
			path: base,
			body: JSON.stringify({ body: 'Wants the doula to call before the birth.' })
		});
	});

	it('adds one note for a double press', async () => {
		const release = Promise.withResolvers<Response>();
		const { calls } = await setup({ write: () => release.promise });
		await field('Add a note').fill('Once.');
		await button('Add note').click();
		await button('Add note').click({ force: true });
		release.resolve(jsonResponse({ ...added, body: 'Once.' }, 201));

		await expect.element(testPage.getByText('Note added.')).toBeVisible();
		expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
	});

	it('shows the BFF sentence on the field, ties it to the field, and moves focus there', async () => {
		await setup({
			write: () =>
				Promise.resolve(
					jsonResponse({ code: 'invalid_argument', message: 'Write something in the note before you save it.', details: { body: 'Write something in the note before you save it.' } }, 400)
				)
		});
		await field('Add a note').fill('Words the BFF refuses anyway.');
		await button('Add note').click();

		const error = testPage.getByText('Write something in the note before you save it.');
		await expect.element(error).toBeVisible();
		await expect.element(field('Add a note')).toHaveFocus();
		const describedBy = field('Add a note').element().getAttribute('aria-describedby') ?? '';
		expect(describedBy.split(' ')).toContain(error.element().id);
	});

	it.each([
		['nothing', '', 'Write something in the note before you save it.'],
		['only spaces', ' '.repeat(3), 'Write something in the note before you save it.'],
		['more than the limit', 'x'.repeat(4003), 'A note can be up to 4000 characters. Yours is 3 over, so shorten it and save again.']
	])('sends nothing for a note of %s, says so on the field and keeps what was typed', async (_name, typed, sentence) => {
		const { calls } = await setup();
		await field('Add a note').fill(typed);
		await button('Add note').click();

		await expect.element(testPage.getByText(sentence)).toBeVisible();
		await expect.element(field('Add a note')).toHaveFocus();
		await expect.element(field('Add a note')).toHaveValue(typed);
		expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
	});

	it('drops the words about an empty note as soon as something is typed, and the field is no longer invalid', async () => {
		await setup();
		await button('Add note').click();
		await expect.element(field('Add a note')).toHaveAttribute('aria-invalid', 'true');

		await field('Add a note').fill('Now there is something.');

		await expect.element(testPage.getByText('Write something in the note before you save it.')).not.toBeInTheDocument();
		await expect.element(field('Add a note')).not.toHaveAttribute('aria-invalid', 'true');
	});

	it('keeps the over-length words, with the new count, until the note fits', async () => {
		await setup();
		await field('Add a note').fill('x'.repeat(4003));
		await button('Add note').click();
		await expect.element(testPage.getByText(/Yours is 3 over/)).toBeVisible();

		await field('Add a note').fill('x'.repeat(4001));
		await expect.element(testPage.getByText(/Yours is 1 over/)).toBeVisible();

		await field('Add a note').fill('x'.repeat(4000));
		await expect.element(testPage.getByText(/Yours is/)).not.toBeInTheDocument();
		await expect.element(field('Add a note')).not.toHaveAttribute('aria-invalid', 'true');
	});

	it('drops a refusal from the server on the next edit', async () => {
		await setup({ write: () => Promise.resolve(jsonResponse({ code: 'invalid_argument', message: 'Words the server refuses.' }, 400)) });
		await field('Add a note').fill('First try.');
		await button('Add note').click();
		await expect.element(testPage.getByText('Words the server refuses.')).toBeVisible();

		await field('Add a note').fill('Second try.');

		await expect.element(testPage.getByText('Words the server refuses.')).not.toBeInTheDocument();
	});

	it('clears the words about an empty note once a note is added', async () => {
		await setup({ write: () => Promise.resolve(jsonResponse(added, 201)) });
		await button('Add note').click();
		await expect.element(testPage.getByText('Write something in the note before you save it.')).toBeVisible();
		await field('Add a note').fill('Now there is something.');
		await button('Add note').click();

		await expect.element(testPage.getByText('Note added.')).toBeVisible();
		await expect.element(testPage.getByText('Write something in the note before you save it.')).not.toBeInTheDocument();
	});

	it('says adding needs a connection, and keeps what was typed', async () => {
		await setup({ write: () => Promise.reject(new TypeError('Failed to fetch')) });
		await field('Add a note').fill('Typed on a train.');
		await button('Add note').click();

		await expect
			.element(testPage.getByText('Adding a note needs a connection. Check your connection, then try again.'))
			.toBeVisible();
		await expect.element(field('Add a note')).toHaveValue('Typed on a train.');
	});

	it('says a failed save is not a lost connection when the server answers with a body the BFF never sends', async () => {
		await setup({ write: () => Promise.resolve(jsonResponse({ error: 'internal' }, 500)) });
		await addNote('Kept.');

		await expect.element(testPage.getByText('We could not add the note. Try again.')).toBeVisible();
		await expect.element(testPage.getByText(/needs a connection/)).not.toBeInTheDocument();
	});

	it('says a server failure in words and keeps what was typed', async () => {
		await setup({ write: () => Promise.resolve(jsonResponse('boom', 500)) });
		await addNote('Kept.');

		await expect.element(testPage.getByText('We could not add the note. Try again.')).toBeVisible();
		await expect.element(field('Add a note')).toHaveValue('Kept.');
	});
});

describe('changing a note', () => {
	it('opens the words in a field, saves them, says the note changed and returns focus to Change', async () => {
		const changed: ClientNote = { ...ownNote, body: 'Corrected.', changedAt: '2026-12-11T15:00:00Z' };
		const { calls } = await setup({ write: () => Promise.resolve(jsonResponse(changed)) });
		await button('Change').click();

		await expect.element(field('Change note')).toHaveFocus();
		await expect.element(field('Change note')).toHaveValue(ownNote.body);
		await field('Change note').fill('Corrected.');
		await button('Save').click();

		await expect.element(testPage.getByText('Note changed.')).toBeVisible();
		await expect.element(testPage.getByText('Corrected.', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Changed Dec 11, 2026, 10:00am')).toBeVisible();
		await expect.element(button('Change')).toHaveFocus();
		expect(calls.at(-1)).toEqual({ method: 'PATCH', path: `${base}/note-1`, body: JSON.stringify({ body: 'Corrected.' }) });
	});

	it('keeps the words and returns focus to Change on Cancel', async () => {
		const { calls } = await setup({ isFormOpen: false });
		await button('Change').click();
		await field('Change note').fill('Never saved.');
		await button('Cancel').click();

		await expect.element(testPage.getByText('Mother lives upstairs.', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Never saved.')).not.toBeInTheDocument();
		await expect.element(button('Change')).toHaveFocus();
		expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
	});

	it('sends nothing when the words are unchanged', async () => {
		const { calls } = await setup();
		await button('Change').click();
		await button('Save').click();

		await expect.element(button('Change')).toHaveFocus();
		expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
	});

	it.each([
		['cleared', ' '.repeat(2), 'Write something in the note before you save it.'],
		['over the limit', 'y'.repeat(4010), 'A note can be up to 4000 characters. Yours is 10 over, so shorten it and save again.']
	])('sends nothing for a note %s, says so on the field and keeps what was typed', async (_name, typed, sentence) => {
		const { calls } = await setup();
		await button('Change').click();
		await field('Change note').fill(typed);
		await button('Save').click();

		await expect.element(testPage.getByText(sentence)).toBeVisible();
		await expect.element(field('Change note')).toHaveFocus();
		await expect.element(field('Change note')).toHaveValue(typed);
		expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
	});

	it('drops the words about a cleared note as soon as it has words again, and a refusal on the next edit', async () => {
		await setup(refusedChange);
		await changeNote(' ');
		await expect.element(testPage.getByText('Write something in the note before you save it.')).toBeVisible();

		await field('Change note').fill('Edited.');
		await expect.element(testPage.getByText('Write something in the note before you save it.')).not.toBeInTheDocument();

		await button('Save').click();
		await expect.element(testPage.getByText('Only the person who wrote a note can change it.')).toBeVisible();

		await field('Change note').fill('Edited again.');
		await expect.element(testPage.getByText('Only the person who wrote a note can change it.')).not.toBeInTheDocument();
	});

	it('says the BFF sentence for a refused change on the field, and keeps the typing', async () => {
		await setup(refusedChange);
		await changeNote('Edited.');

		await expect.element(testPage.getByText('Only the person who wrote a note can change it.')).toBeVisible();
		await expect.element(field('Change note')).toHaveValue('Edited.');
		await expect.element(field('Change note')).toHaveFocus();
	});

	it('says changing needs a connection', async () => {
		await setup({ write: () => Promise.reject(new TypeError('Failed to fetch')) });
		await button('Change').click();
		await field('Change note').fill('Edited.');
		await button('Save').click();

		await expect
			.element(testPage.getByText('Changing a note needs a connection. Check your connection, then try again.'))
			.toBeVisible();
	});
});

describe('removing a note', () => {
	it('asks once in words, removes, says so and takes focus', async () => {
		const { calls } = await setup();
		await button('Remove').click();

		await expect.element(testPage.getByRole('heading', { name: removeHeading })).toBeVisible();
		await expect.element(testPage.getByText('It cannot be brought back.')).toBeVisible();
		await button('Remove note').click();

		const message = testPage.getByRole('status').filter({ hasText: 'Note removed.' });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
		await expect.element(testPage.getByText('Mother lives upstairs.', { exact: false })).not.toBeInTheDocument();
		expect(calls.at(-1)).toEqual({ method: 'DELETE', path: `${base}/note-1`, body: undefined });
	});

	it('keeps the note when the reader cancels', async () => {
		const { calls } = await setup({ isFormOpen: false });
		await button('Remove').click();
		await button('Cancel').click();

		await expect.element(testPage.getByText('Mother lives upstairs.', { exact: false })).toBeVisible();
		expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
	});

	it('says why a removal failed and leaves the dialog open', async () => {
		await setup({ write: () => Promise.resolve(jsonResponse({ code: 'forbidden', message: 'Only the person who wrote a note, an Owner or an Admin can remove it.' }, 403)) });
		await button('Remove').click();
		await button('Remove note').click();

		await expect
			.element(testPage.getByText('Only the person who wrote a note, an Owner or an Admin can remove it.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: removeHeading })).toBeVisible();
	});

	it('says the note is gone when it was already removed', async () => {
		await setup({ write: () => Promise.resolve(jsonResponse('note not found', 404)) });
		await button('Remove').click();
		await button('Remove note').click();

		await expect.element(testPage.getByText('This note is no longer here.')).toBeVisible();
	});

	it('says removing needs a connection', async () => {
		await setup({ write: () => Promise.reject(new TypeError('Failed to fetch')) });
		await button('Remove').click();
		await button('Remove note').click();

		await expect
			.element(testPage.getByText('Removing a note needs a connection. Check your connection, then try again.'))
			.toBeVisible();
	});
});
