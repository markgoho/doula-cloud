import { sentJson } from '#testing/sentRequests.js';
import { createRawSnippet } from 'svelte';
import { loadEvent } from '#testing/loadEvent.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { ClientDraft } from '#lib/clientDrafts.js';
import type { ClientSearchFields } from '#lib/client.js';
import { intakeDraft } from '#lib/intakeDraft.svelte.js';
import { handOffRequestToIntake, handOffToIntake, takeIntakeHandoff } from '#lib/intakeHandoff.js';
import { jsonResponse } from '#lib/testResponse.js';
import { captureLanding } from '#lib/testOutcome.js';
import Layout from './+layout.svelte';
import { load as doorLoad } from './+page.js';
import NamePage from './name/+page.svelte';
import { practiceId, seedIntake } from './intakeFixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * The layout every intake question sits in (#1609): it puts the
 * contractor Doula's door in front of intake, and it reads which screen
 * opened intake so the name question's Back can go there. What the
 * questions themselves do is `intake-sequence.svelte.spec.ts`'s.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

interface SetupOptions {
	isContractor?: boolean;
	search?: string;
	draft?: ClientDraft;
}

async function setup({ isContractor = false, search = '', draft }: SetupOptions = {}) {
	Object.assign(pageState, {
		params: { practiceId },
		url: new URL(`https://example.test/practices/${practiceId}/clients/new/name${search}`)
	});
	await render(Layout, {
		// The generated `data` merges the ancestor layout's `session` (#835)
		// with this layout's own gate, the way SvelteKit does at runtime.
		data: {
			isContractor,
			draft,
			session: { practiceId, staffId: 'staff-1', practiceName: 'Test Practice', roles: [], isContractor, timezone: 'America/New_York', onCallChangesAt: '08:00' }
		},
		children: createRawSnippet(() => ({ render: () => '<p>the name question</p>' }))
	});
}

/*
 * The way a reader arrives from a Consultation Request (#1829, #3177), in the order a real
 * pointer gives it: SvelteKit preloads the link as the pointer rests on
 * it, so the door (`+page.ts`) clears the draft and redirects first; the
 * click then hands over what the request holds; and the layout opens the name
 * question, with no Client field in its URL, and takes it.
 */
async function enterFromRequest(fields: Partial<ClientSearchFields>) {
	expect(() =>
		doorLoad(
			loadEvent(doorLoad, {
				params: { practiceId },
				url: new URL(`https://example.test/practices/${practiceId}/clients/new`)
			})
		)
	).toThrow(expect.objectContaining({ status: 307 }));
	handOffToIntake(practiceId, { name: '', dateOfBirth: '', email: '', phone: '', ...fields });
	handOffRequestToIntake(practiceId, 'request-1');
	await setup();
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	goto.mockResolvedValue(undefined);
	seedIntake();
});

describe('intake for a contractor Doula (#1609)', () => {
	it('shows the door that explains, not a question that would end in a 403', async () => {
		await setup({ isContractor: true });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Add a Client' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Set up a Practice' })).toBeVisible();
		await expect.element(testPage.getByText('the name question')).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});

describe('intake for everyone else', () => {
	// #1611: the name question is the same at every Practice, so nothing
	// is read before it is asked.
	it('shows the question without a read of its own', async () => {
		await setup();

		await expect.element(testPage.getByText('the name question')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('goes on with the draft its load read (#1715)', async () => {
		const at = '2026-12-24T15:00:00Z';
		await setup({
			draft: { id: 'd-1', givenName: 'Millie', familyName: 'Boyd', preferredName: '', email: '', phone: '', startedAt: at, changedAt: at }
		});

		await expect.element(testPage.getByText('the name question')).toBeVisible();
		expect(intakeDraft).toMatchObject({ id: 'd-1', answers: { givenName: 'Millie', familyName: 'Boyd' } });
	});

	// #1829: a Consultation Request hands its fields to the door in module memory,
	// and the URL the question opens at carries none of them.
	it('keeps the draft the door seeded from a request', async () => {
		await enterFromRequest({ name: 'Ana', email: 'ana@example.com', dateOfBirth: '1990-01-02' });

		await expect.element(testPage.getByText('the name question')).toBeVisible();
		expect(pageState.url.search).toBe('');
		expect(intakeDraft.answers).toMatchObject({
			givenName: 'Ana',
			email: 'ana@example.com',
			dateOfBirth: '1990-01-02',
			phone: ''
		});
	});

	/*
	 * #1716: a name is never split on a space, since GOV.UK (ADR-0021)
	 * says not to guess a name's structure. One word carries into Given
	 * name; two or more carry into neither field. The name question is
	 * mounted after the layout, so these read the fields she sees.
	 */
	// The draft still holds an earlier request's name: the door clears it,
	// so no old line sits over "Yar".
	it('carries a one-word name into Given name', async () => {
		intakeDraft.searched = { name: 'Yar Pell', dateOfBirth: '', email: '', phone: '' };

		await enterFromRequest({ name: 'Yar' });
		await render(NamePage);

		await expect.element(testPage.getByLabelText('Given name')).toHaveValue('Yar');
		await expect.element(testPage.getByLabelText('Family name (optional)')).toHaveValue('');
		await expect.element(testPage.getByText(/The request is from/u)).not.toBeInTheDocument();
	});

	// #1758: what the request holds and did not carry is shown, so it does
	// not have to be remembered. It fills no field and is not saved, so
	// it sits apart from the list of what is saved with the name.
	it('shows a two-word name the request holds, and fills no field with it', async () => {
		await enterFromRequest({ name: 'Yar Pell', email: 'yar@example.com' });
		await render(NamePage);

		await expect
			.element(testPage.getByText('The request is from "Yar Pell". Type the name into the fields below.'))
			.toBeVisible();
		await expect.element(testPage.getByLabelText('Given name')).toHaveValue('');
		await expect.element(testPage.getByLabelText('Family name (optional)')).toHaveValue('');
		await expect.element(testPage.getByLabelText('Preferred name (optional)')).toHaveValue('');
		// Not in the list of what is saved with the name.
		await expect.element(testPage.getByText('yar@example.com')).toBeVisible();
		await expect.element(testPage.getByLabelText('Email address (optional)')).not.toBeInTheDocument();
		await expect.element(testPage.getByLabelText('Phone number (optional)')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Yar Pell', { exact: true })).not.toBeInTheDocument();
		expect(intakeDraft.answers).not.toHaveProperty('searchedName');
	});

	// The duplicate page's Back opens the name question without passing
	// the door, so the name already read is kept, as the origin is.
	it('keeps the name it already read when the URL carries none', async () => {
		intakeDraft.searched = { name: 'Yar Pell', dateOfBirth: '', email: '', phone: '' };
		intakeDraft.carryRequest('request-1');

		await setup();
		await render(NamePage);

		await expect.element(testPage.getByText(/The request is from "Yar Pell"/u)).toBeVisible();
	});

	it('carries a two-word name into neither name field, and still carries the rest', async () => {
		await enterFromRequest({
			name: 'Yar Pell',
			email: 'yar@example.com',
			phone: '555-0100'
		});
		await render(NamePage);

		await expect.element(testPage.getByLabelText('Given name')).toHaveValue('');
		await expect.element(testPage.getByLabelText('Family name (optional)')).toHaveValue('');
		await expect.element(testPage.getByText('yar@example.com')).toBeVisible();
		await expect.element(testPage.getByText('555-0100')).toBeVisible();
	});

	// #1513: the whole path, from the request to the saved Client. She
	// types the two parts into the fields herself, and the save sends
	// them as she divided them, with nothing from the searched name.
	it('saves a two-word name from a request as the parts typed into the fields', async () => {
		await enterFromRequest({ name: 'Yar Pell', email: 'yar@example.com' });
		await render(NamePage);
		await expect.element(testPage.getByText(/The request is from "Yar Pell"/u)).toBeVisible();
		apiFetchWithSession.mockResolvedValue(jsonResponse({ id: 'client-9' }, 201));

		await testPage.getByLabelText('Given name').fill('Yar');
		await testPage.getByLabelText('Family name (optional)').fill('Pell');
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		await expect
			.poll(() => landing.href)
			.toBe(`/practices/${practiceId}/clients/client-9/engagement-requests/new`);
		const sent = sentJson(apiFetchWithSession.mock.calls[0]?.[1]) as Record<string, unknown>;
		expect(sent).toMatchObject({ givenName: 'Yar', familyName: 'Pell', email: 'yar@example.com' });
		expect(sent).not.toHaveProperty('searchedName');
	});

	// A click on "Add a new Client" whose navigation never arrived leaves
	// a hand-off behind. A later visit from another screen does not take
	// that old request's values into a new Client.
	it('carries nothing into a visit another screen opened', async () => {
		intakeDraft.clear();
		handOffToIntake(practiceId, { name: 'Ana', dateOfBirth: '', email: '', phone: '' });

		await setup({ search: '?from=overview' });

		await expect.element(testPage.getByText('the name question')).toBeVisible();
		expect(intakeDraft.answers.givenName).toBe('');
		expect(takeIntakeHandoff(practiceId)).toBeUndefined();
	});

	it('reads the screen that opened intake directly', async () => {
		await setup({ search: '?from=overview' });

		await expect.element(testPage.getByText('the name question')).toBeVisible();
		expect(intakeDraft.origin).toBe('overview');
	});

	// `from` with a value that names no screen is not read: the origin
	// already read is kept, so Back still goes where it went.
	it('keeps the origin it already read when the URL names none', async () => {
		intakeDraft.origin = 'clients';

		await setup({ search: '?from=check' });

		await expect.element(testPage.getByText('the name question')).toBeVisible();
		expect(intakeDraft.origin).toBe('clients');
	});
});
