import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Component } from 'svelte';
import { EMAIL_REFUSAL, PHONE_REFUSAL } from '#lib/contactDetails.js';
import { jsonResponse } from '#lib/testResponse.js';
import { intakeDraft, type IntakeAnswers } from '#lib/intakeDraft.svelte.js';
import { clientSavedMessage, detailsSavedMessage, type ClientNames, type IntakeOrigin } from '#lib/intakeJourney.js';
import { captureLanding } from '#lib/testOutcome.js';
import { toPageState, type RouteFixture } from '../../../../routeFixture.js';
import { seedIntake } from './intakeFixture.js';
import NamePage from './name/+page.svelte';
import DuplicatePage from './duplicate/+page.svelte';
import { fixture as nameFixture } from './name/page.fixture.js';
import { fixture as duplicateFixture } from './duplicate/page.fixture.js';
import { defined } from '#testing/defined.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetch, apiFetchWithSession } from '#testing/apiMock.js';

/*
 * Intake's own behavior (#466, #1611) -- the save from the name question
 * and the duplicate branch. The 320px conformance of its two pages is
 * `route-continuum.svelte.spec.ts`'s, through the same fixtures; this
 * spec is only about what the pages DO.
 */
// jscpd:ignore-start -- a spec shape that repeats across specs; this change only awaits its render
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const practiceId = 'practice-1';
// jscpd:ignore-end
const base = `/practices/${practiceId}/clients/new`;
const startWorkHref = `/practices/${practiceId}/clients/client-9/engagement-requests/new`;

interface SetupOptions {
	/** How the page was reached -- a Change link's round trip carries a
	 * query string, and nothing else on the sequence does. */
	search?: string;
	/**
	What the endpoint answers, for the tests that save.
	*/
	respond?: Response;
	/** What has been typed, where a test needs it to differ from the
	 * fixture's own Client. */
	answers?: Partial<IntakeAnswers>;
	/** The screen that opened intake directly (#1609); undefined is
	 * search. */
	origin?: IntakeOrigin;
}

/*
 * `page` comes from the route's own fixture (#596), through the same
 * `toPageState` the continuum check installs, so the two never measure
 * different screens. The component is passed in rather than inferred
 * because three routes share this setup and each renders its own.
 */
function setupFor(fixture: RouteFixture, Page: Component) {
	return async ({ search = '', respond, answers, origin }: SetupOptions = {}) => {
		const state = toPageState(fixture);
		Object.assign(pageState, { ...state, url: new URL(`${state.url.href}${search}`) });
		if (answers) intakeDraft.update(answers);
		intakeDraft.origin = origin;
		if (respond) apiFetchWithSession.mockResolvedValue(respond);
		await render(Page);
		/**
		The body of the first request the page made, decoded.
		*/
		const sent = () =>
			sentJson(apiFetchWithSession.mock.calls[0]?.[1]) as Record<string, unknown> & ClientNames;
		return { sent };
	};
}

beforeEach(() => {
	goto.mockReset();
	goto.mockResolvedValue(undefined);
	apiFetchWithSession.mockReset();
	seedIntake();
});

async function expectContactRefusalLinks() {
	await expect.element(testPage.getByRole('link', { name: EMAIL_REFUSAL })).toHaveAttribute('href', '#intake-email');
	await expect.element(testPage.getByRole('link', { name: PHONE_REFUSAL })).toHaveAttribute('href', '#intake-phone');
}

describe('the name question', () => {
	const setup = setupFor(nameFixture, NamePage);

	// #1611: one question, one button, and the save opens the Start work
	// form for the Client it saved.
	// #1710: and the Start work form says the Client is saved.
	it('saves the Client and opens the Start work form, which says the Client is saved', async () => {
		await setup({ respond: jsonResponse({ id: 'client-9' }, 201) });
		const message = clientSavedMessage(intakeDraft.answers);

		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		await expect.poll(() => landing.href).toBe(startWorkHref);
		expect(landing.message).toBe(message);
		// #2183: the Practice session is read again on the way, so a first
		// Client fills in the top bar.
		expect(goto).toHaveBeenLastCalledWith(startWorkHref, { invalidate: ['practice:session'] });
	});

	it('keeps what is typed with the service, and names the draft in the save (#1715)', async () => {
		apiFetch.mockResolvedValue(new Response(undefined, { status: 204 }));
		const { sent } = await setup({ respond: jsonResponse({ id: 'client-9' }, 201) });

		await testPage.getByLabelText('Preferred name (optional)').fill('Annie');
		await expect.element(testPage.getByText('Draft kept on your Clients list')).toBeVisible();
		const { id } = intakeDraft;
		expect(apiFetch.mock.lastCall?.[0]).toBe(`/api/practices/${practiceId}/client-drafts/${id}`);

		await testPage.getByRole('button', { name: 'Save and continue' }).click();
		await expect.poll(() => goto.mock.calls.length).toBe(1);
		expect(sent()).toMatchObject({ draftId: id });
	});

	it.each([
		['when the page is hidden or closed', () => dispatchEvent(new Event('pagehide'))],
		['when the tab is put away', () => {
			vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
			document.dispatchEvent(new Event('visibilitychange'));
			vi.restoreAllMocks();
		}]
	])('saves the last keys %s', async (_, leave) => {
		apiFetch.mockReset();
		apiFetch.mockResolvedValue(new Response(undefined, { status: 204 }));
		await setup();
		document.dispatchEvent(new Event('visibilitychange'));

		await testPage.getByLabelText('Preferred name (optional)').fill('Annie');
		leave();

		expect(apiFetch).toHaveBeenCalledOnce();
	});

	it('offers no later steps and no save for later', async () => {
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Save and continue' })).toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Save and come back later' }))
			.not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Continue', exact: true })).not.toBeInTheDocument();
		await expect.element(testPage.getByText(/Step 1 of 1/)).not.toBeInTheDocument();
	});

	it('says which names are optional', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Family name (optional)')).toBeVisible();
		await expect.element(testPage.getByLabelText('Preferred name (optional)')).toBeVisible();
	});

	// #3618: the email address and phone number are asked here, and saved
	// with the name so the match check has those keys too.
	it('asks for an email address and a phone number, both optional, and saves them', async () => {
		const { sent } = await setup({ respond: jsonResponse({ id: 'client-9' }, 201) });

		await expect.element(testPage.getByLabelText('Email address (optional)')).toHaveValue(
			'anne-marie.ochieng-whitfield@finger-lakes-midwifery.example.com'
		);
		await expect.element(testPage.getByLabelText('Phone number (optional)')).toHaveValue('+1 (585) 555-0142');
		await testPage.getByLabelText('Email address (optional)').fill('anne@example.com');
		await testPage.getByLabelText('Phone number (optional)').fill('585 555 0101');
		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		expect(sent()).toMatchObject({
			givenName: 'Anne-Marie',
			email: 'anne@example.com',
			phone: '585 555 0101',
			override: false
		});
	});

	it('saves with neither an email address nor a phone number', async () => {
		const { sent } = await setup({ answers: { email: '', phone: '' }, respond: jsonResponse({ id: 'client-9' }, 201) });

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		expect(sent()).toMatchObject({ givenName: 'Anne-Marie', email: '', phone: '' });
	});

	it('refuses an email address and a phone number that cannot be read, all at once, before saving', async () => {
		await setup({ answers: { givenName: '', email: 'sarah@', phone: '555-0100' } });

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		await expect
			.element(testPage.getByRole('link', { name: "Enter the Client's given name" }))
			.toHaveAttribute('href', '#intake-given-name');
		await expectContactRefusalLinks();
		await expect.element(testPage.getByLabelText('Email address (optional)')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(testPage.getByLabelText('Phone number (optional)')).toHaveAttribute('aria-invalid', 'true');
		await expect
			.element(testPage.getByText('Enter an email address in the correct format, like name@example.com').last())
			.toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});

	it('points the BFF\'s refusal of an email address or phone number at its field', async () => {
		await setup({
			respond: jsonResponse(
				{
					message: "We couldn't save this Client's record. Try again.",
					details: {
						email: 'Enter an email address in the correct format, like name@example.com',
						phone: 'Enter a phone number in the correct format, like 585 555 0101'
					}
				},
				400
			)
		});

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		await expect.element(testPage.getByRole('link', { name: EMAIL_REFUSAL })).toHaveAttribute('href', '#intake-email');
		await expect.element(testPage.getByRole('link', { name: PHONE_REFUSAL })).toHaveAttribute('href', '#intake-phone');
	});

	// #3177: added from a Consultation Request, the email address and phone
	// number are the request's own, shown and not editable, and not checked.
	it('shows a request\'s email address and phone number read-only, and checks neither', async () => {
		intakeDraft.requestId = 'request-1';
		const { sent } = await setup({
			answers: { email: 'dana@example.com', phone: '585-555-0147' },
			respond: jsonResponse({ id: 'client-9' }, 201)
		});

		await expect.element(testPage.getByText('From the request, also saved with the name:')).toBeVisible();
		await expect.element(testPage.getByText('dana@example.com')).toBeVisible();
		await expect.element(testPage.getByText('(585) 555-0147')).toBeVisible();
		await expect.element(testPage.getByLabelText('Email address (optional)')).not.toBeInTheDocument();
		await expect.element(testPage.getByLabelText('Phone number (optional)')).not.toBeInTheDocument();

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		expect(sent()).toMatchObject({ email: 'dana@example.com', consultationRequestId: 'request-1' });
	});

	it('lists nothing from a request that holds no email address or phone number', async () => {
		intakeDraft.requestId = 'request-1';
		await setup({ answers: { email: '', phone: '' } });

		await expect.element(testPage.getByRole('button', { name: 'Save and continue' })).toBeVisible();
		await expect.element(testPage.getByText('From the request, also saved with the name:')).not.toBeInTheDocument();
	});

	it('sends a save with a match to the duplicate check rather than showing an error', async () => {
		await setup({ respond: jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [{ id: 'client-1' }] } }, 409) });

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}/duplicate`);
	});

	// #488: a refusal the server names lands on the field it is about.
	it('points a refusal the server names at its field', async () => {
		await setup({
			respond: jsonResponse(
				{
					message: "We couldn't save this Client's record. Try again.",
					details: { givenName: 'Given name is too long' }
				},
				400
			)
		});

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Given name is too long' }))
			.toHaveAttribute('href', '#intake-given-name');
		expect(goto).not.toHaveBeenCalled();
	});

	// #1609: Back goes to the screen that opened the name question -- the
	// overview or the Clients list of an empty Practice open it directly,
	// and the Clients list is where Cancel goes otherwise.
	it.each([
		['the Clients list, when the screen is not known', undefined, `/practices/${practiceId}/clients`],
		['the overview', 'overview', `/practices/${practiceId}`],
		['the Clients list', 'clients', `/practices/${practiceId}/clients`],
		// #2194: the two settings screens a Practice with no Client yet
		// saves link on to her first one.
		['the Contract Template', 'contract-template', `/practices/${practiceId}/settings/contract-template`],
		['the Client Fields', 'client-fields', `/practices/${practiceId}/settings/client-fields`]
	] as const)('sends Cancel to %s that opened it', async (_screen, origin, href) => {
		await setup({ origin });

		await expect
			.element(testPage.getByRole('link', { name: 'Cancel', exact: true }))
			.toHaveAttribute('href', href);
	});

	// ADR-0017: only a given name is required, and a form that refuses to
	// save without a surname is a form that loses the record.
	it('refuses a Client with no given name, naming the field', async () => {
		await setup({ answers: { givenName: '' } });

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		await expect.element(testPage.getByText('There is a problem')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: "Enter the Client's given name" }))
			.toHaveAttribute('href', '#intake-given-name');
		await expect.element(testPage.getByLabelText('Given name')).toHaveAttribute('aria-invalid', 'true');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});

	// #1705: GOV.UK's "Error: " title prefix is for a page that was
	// really refused, never for a first visit.
	it('titles the page "Error: " only while a refusal is on it', async () => {
		await setup({ answers: { givenName: '' }, respond: jsonResponse({ id: 'client-9' }, 201) });

		expect(document.title).toMatch(/^Add a Client/);

		await testPage.getByRole('button', { name: 'Save and continue' }).click();
		await expect.poll(() => document.title).toMatch(/^Error: Add a Client/);

		await testPage.getByLabelText('Given name').fill('Pat');
		await testPage.getByRole('button', { name: 'Save and continue' }).click();
		await expect.poll(() => document.title).toMatch(/^Add a Client/);
	});

	it('keeps what is typed in the draft', async () => {
		await setup({ answers: { givenName: '', familyName: '', preferredName: '' } });

		await testPage.getByLabelText('Given name').fill('Pat');
		await testPage.getByLabelText('Family name (optional)').fill('Client');
		await testPage.getByLabelText('Preferred name (optional)').fill('P');

		expect(intakeDraft.answers).toMatchObject({ givenName: 'Pat', familyName: 'Client', preferredName: 'P' });
	});
});

describe('the duplicate check', () => {
	const setup = setupFor(duplicateFixture, DuplicatePage);

	it('offers every match plus a different person', async () => {
		await setup();

		// Two Clients with the same name is the case this page exists for.
		await expect
			.element(testPage.getByLabelText('Anne-Marie Ochieng-Whitfield').first())
			.toBeVisible();
		await expect.element(testPage.getByLabelText('No, this is a different person')).toBeVisible();
	});

	// #2143: under each existing record, when it was added and when the
	// Client was last cared for -- what tells two of one name apart --
	// and then what choosing it does.
	it('says under each existing record when it was added, when it was last cared for, and what choosing it does', async () => {
		await setup();

		const [busiest, empty] = testPage.getByLabelText('Anne-Marie Ochieng-Whitfield').all();
		await expect
			.element(defined(busiest))
			.toHaveAccessibleDescription(
				/^Matched: name\b.*Added Nov 14, 2023 · Birth, Postpartum · most recent ended Jun 12, 2026\s*Keeps this record\. You check any changes before they're saved\.$/
			);
		await expect.element(defined(empty)).toHaveAccessibleDescription(/^Matched: name\b.*Added Oct 20, 2026 · No care yet\s*Keeps this record\./);
		await expect.element(testPage.getByText(/Records are never merged here/)).not.toBeInTheDocument();
	});

	it('refuses to go on until one of them is chosen', async () => {
		await setup();
		// #1705: no "Error: " title until the page is really refused.
		expect(document.title).toMatch(/^Is this the same person\?/);

		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.poll(() => document.title).toMatch(/^Error: Is this the same person\?/);

		// GOV.UK asks for the message twice -- once in the summary at the
		// top of the page, again against the group itself -- and the
		// summary's entry links to the first control in the group.
		await expect
			.element(testPage.getByRole('link', { name: 'Choose whether this is the same person' }))
			.toHaveAttribute('href', '#intake-same-person-client-1');
		await expect
			.element(testPage.getByText('Choose whether this is the same person').last())
			.toBeVisible();
	});

	it('leads back to what was typed, and Cancel leaves for the Clients list', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Change what you typed' }))
			.toHaveAttribute('href', `${base}/name`);
		await expect
			.element(testPage.getByRole('link', { name: 'Cancel' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients`);
	});

	// ADR-0017's one deliberate override: it skips the match query
	// entirely rather than asking again, and opens the Start work form
	// (#1611).
	it('re-sends with override when a different person is chosen', async () => {
		const { sent } = await setup({ respond: jsonResponse({ id: 'client-9' }, 201) });
		const message = clientSavedMessage(intakeDraft.answers);

		await testPage.getByLabelText('No, this is a different person').click();
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(sent().override).toBe(true);
		await expect.poll(() => landing.message).toBe(message);
		// The LAST call, not merely one of them: clearing the draft empties
		// `matches`, and a reactive empty-matches guard on this page would
		// fire on the way out and send a reader who had just saved to the
		// name question instead of to the Start work form.
		expect(goto).toHaveBeenLastCalledWith(startWorkHref, { invalidate: ['practice:session'] });
	});

	it('reviews the changes before writing them to a Client already on file', async () => {
		await setup({ answers: { phone: '+1 (585) 555-0199' } });

		await testPage.getByLabelText('Anne-Marie Ochieng-Whitfield').first().click();
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}/duplicate?match=client-1`);
	});

	// #1710: the save leaves this page, so her record says it happened.
	it('writes the reviewed changes to the Client on file, and her record says so', async () => {
		const { sent } = await setup({
			search: '?match=client-1',
			answers: { phone: '+1 (585) 555-0199' },
			respond: jsonResponse({ id: 'client-1' })
		});

		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save changes to this record' }).click();

		await expect.poll(() => landing.href).toBe(`/practices/${practiceId}/clients/client-1`);
		expect(sent().phone).toBe('+1 (585) 555-0199');
		expect(landing.message).toBe(detailsSavedMessage(sent()));
	});

	// ADR-0017's "This is her" with nothing to propose: what was typed is
	// already what is on file, so there is nothing to confirm and nothing
	// to write, and a review screen listing no changes would be a page
	// asking a question with one answer.
	it('deletes the draft that ended in the Client on file (#1715)', async () => {
		intakeDraft.type({});
		const { id } = intakeDraft;
		apiFetch.mockReset();
		await setup({ search: '?match=client-1', respond: jsonResponse({ id: 'client-1' }) });

		await testPage.getByRole('button', { name: 'Save changes to this record' }).click();

		await expect.poll(() => apiFetch.mock.calls.map(([path]) => path)).toEqual([`/api/practices/${practiceId}/client-drafts/${id}`]);
	});

	it('goes straight to the record when nothing typed differs from it', async () => {
		await setup();

		await testPage.getByLabelText('Anne-Marie Ochieng-Whitfield').first().click();
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/client-1`);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});

// #3177: intake opened from a Consultation Request.
describe('intake opened from a Consultation Request', () => {
	const requestId = 'consultation-1';
	const nameSetup = setupFor(nameFixture, NamePage);
	const duplicateSetup = setupFor(duplicateFixture, DuplicatePage);

	beforeEach(() => {
		intakeDraft.requestId = requestId;
		intakeDraft.searched = { name: 'Anne-Marie Ochieng-Whitfield', dateOfBirth: '', email: '', phone: '' };
	});

	it('says the details come from the request, and sends Cancel to it', async () => {
		await nameSetup();

		await expect.element(testPage.getByText('The request is from "Anne-Marie Ochieng-Whitfield".', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('From the request, also saved with the name:')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Cancel', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/consultation-requests/${requestId}`);
	});

	it('names the request in the save', async () => {
		const { sent } = await nameSetup({ respond: jsonResponse({ id: 'client-9' }, 201) });

		await testPage.getByRole('button', { name: 'Save and continue' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(sent().consultationRequestId).toBe(requestId);
	});

	it('names the request again when a different person is chosen', async () => {
		const { sent } = await duplicateSetup({ respond: jsonResponse({ id: 'client-9' }, 201) });

		await testPage.getByLabelText('No, this is a different person').click();
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(sent()).toMatchObject({ override: true, consultationRequestId: requestId });
	});

	it('links the request to the Client on file when nothing differs', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}));
		await duplicateSetup();

		await testPage.getByLabelText('Anne-Marie Ochieng-Whitfield').first().click();
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/client-1`));
		expect(apiFetchWithSession).toHaveBeenCalledWith(
			`/api/practices/${practiceId}/consultation-requests/${requestId}/link`,
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ clientId: 'client-1' }) })
		);
		expect(intakeDraft.requestId).toBeUndefined();
	});

	it('links the request after the reviewed changes are written', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ id: 'client-1' }));
		await duplicateSetup({ search: '?match=client-1', answers: { phone: '+1 (585) 555-0199' } });

		await testPage.getByRole('button', { name: 'Save changes to this record' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		const paths = apiFetchWithSession.mock.calls.map(([path]) => path);
		expect(paths).toEqual([
			`/api/practices/${practiceId}/clients/client-1`,
			`/api/practices/${practiceId}/consultation-requests/${requestId}/link`
		]);
	});
});
