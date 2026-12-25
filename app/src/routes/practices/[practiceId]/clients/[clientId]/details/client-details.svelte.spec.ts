import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet, type Component } from 'svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
import { editMergeDraft } from '#lib/editMergeDraft.svelte.js';
import type { IntakeAnswers } from '#lib/intakeDraft.svelte.js';
import { RECORD_QUERY } from '#lib/intakeJourney.js';
import { captureLanding } from '#lib/testOutcome.js';
import { toPageState, type RouteFixture } from '../../../../../routeFixture.js';
import { clientId, practiceId, record, seedDetails } from './detailsFixture.js';
import Layout from './+layout.svelte';
import { detailsSave } from './detailsSave.svelte.js';
import NamePage from './name/+page.svelte';
import DateOfBirthPage from './date-of-birth/+page.svelte';
import EmailPage from './email/+page.svelte';
import PhonePage from './phone/+page.svelte';
import { fixture as phoneFixture } from './phone/page.fixture.js';
import SectionPage from './sections/[sectionIndex]/+page.svelte';
import CheckPage from './check/+page.svelte';
import { fixture as nameFixture } from './name/page.fixture.js';
import { fixture as dateOfBirthFixture } from './date-of-birth/page.fixture.js';
import { fixture as emailFixture } from './email/page.fixture.js';
import { fixture as sectionFixture } from './sections/[sectionIndex]/page.fixture.js';
import { fixture as checkFixture } from './check/page.fixture.js';
import { afterNavigate, beforeNavigate } from '$app/navigation';
import { takeChangeFocus } from '#lib/changeFocus.js';
import { goto, pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * A Client's details journey (#1610): each page starts from the value
 * on file, and the check page saves once, through the edit path's two
 * gates. The 320px conformance of each page is the continuum sweep's,
 * through the same fixtures; this spec is only about what the pages DO.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn()
}));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const base = `/practices/${practiceId}/clients/${clientId}/details`;
const recordHref = `/practices/${practiceId}/clients/${clientId}`;
const paneHref = `${recordHref}#details`;
const engagementHref = `/practices/${practiceId}/engagements/engagement-1#details`;

/*
 * Her record as the run reads it: nothing given but her name, so every
 * question of the run is asked. The save answers with `record`, which holds
 * three more facts, and the line on her record names exactly those.
 */
const wholeRun = {
	...record,
	createdAt: '2024-09-12T15:00:00Z',
	dateOfBirth: '',
	email: '',
	phone: '',
	addressLine1: '',
	addressLocality: '',
	addressRegion: '',
	addressPostalCode: ''
};
const match = { ...record, id: 'client-2', engagements: [], wouldSurvive: true };
// What the screen the save lands on says (#1710, #2754).
const savedLine = 'Date of birth, email address and address saved.';

interface SetupOptions {
	/**
	What the endpoint answers, in order, for the tests that save.
	*/
	responses?: Response[];
	/** What has been typed, where a test needs it to differ from the
	 * fixture's own draft. */
	answers?: Partial<IntakeAnswers>;
	/**
	The Engagement whose page opened the journey.
	*/
	engagementId?: string;
	/**
	The query the page was reached with, such as a Change's `?from=record`.
	*/
	search?: string;
}

function setupFor(fixture: RouteFixture, Page: Component) {
	return async ({ responses = [], answers, engagementId, search = '' }: SetupOptions = {}) => {
		const state = toPageState(fixture);
		Object.assign(pageState, { ...state, url: new URL(`${state.url.origin}${state.url.pathname}${search}`) });
		if (answers) clientDetails.draft.update(answers);
		clientDetails.engagementId = engagementId;
		for (const response of responses) apiFetchWithSession.mockResolvedValueOnce(response);
		await render(Page);
		// The layout draws the save's one dialog (#2048). Its record and the
		// Practice's template are already seeded, so it reads nothing.
		await render(Layout, { children: createRawSnippet(() => ({ render: () => '<span></span>' })) });
		return { sent: sentBody };
	};
}

/**
The body of the nth request the page made, decoded.
*/
function sentBody(call = 0): Record<string, unknown> {
	return sentJson(defined(apiFetchWithSession.mock.calls[call])[1]) as Record<string, unknown>;
}

/**
Presses Save on a name that matches another Client, answers the dialog "a different person", and waits for the landing.
*/
async function saveAsDifferentPerson() {
	await testPage.getByRole('button', { name: 'Save' }).click();
	await expect.element(testPage.getByRole('dialog')).toBeVisible();
	const landing = captureLanding(goto);
	await testPage.getByRole('button', { name: 'Yes, a different person' }).click();
	await vi.waitFor(() => expect(landing).toEqual({ href: paneHref, message: savedLine }));
	return landing;
}

/**
Presses Save and expects the journey's duplicate page, with `match` as the draft's one possible duplicate.
*/
async function saveIntoDuplicatePage() {
	await testPage.getByRole('button', { name: 'Save' }).click();
	expect(goto).toHaveBeenCalledWith(`${base}/duplicate`);
	expect(editMergeDraft.matches).toEqual([match]);
}

beforeEach(() => {
	goto.mockReset();
	goto.mockResolvedValue(undefined);
	apiFetchWithSession.mockReset();
	editMergeDraft.clear();
	// The save's dialog is module state, so a test that leaves it open
	// would leave the next test's page inert behind it.
	detailsSave.isConflictOpen = false;
	detailsSave.cancel();
	seedDetails();
	clientDetails.read.set(wholeRun);
	vi.mocked(beforeNavigate).mockReset();
	vi.mocked(afterNavigate).mockReset();
});

describe('the first question when only her preferred name is missing', () => {
	const setup = setupFor(nameFixture, NamePage);

	it('asks the preferred name alone, on a page of its own with one box', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: /like to be called\? \(optional\)$/ }))
			.toBeVisible();
		await expect.element(testPage.getByLabelText(/like to be called/)).toHaveValue('');
		await expect.element(testPage.getByLabelText('Given name')).not.toBeInTheDocument();
		await expect.element(testPage.getByLabelText('Family name (optional)')).not.toBeInTheDocument();
		expect(document.querySelectorAll('input')).toHaveLength(1);
	});

	it('goes on to the date of birth with nothing to refuse', async () => {
		await setup();

		await testPage.getByLabelText(/like to be called/).fill('Annie');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(clientDetails.draft.answers.preferredName).toBe('Annie');
		expect(goto).toHaveBeenCalledWith(`${base}/date-of-birth`);
	});

	it('keeps the whole name page for a Change on her record', async () => {
		await setup({ search: `?${RECORD_QUERY}` });

		await expect.element(testPage.getByLabelText('Given name')).toHaveValue(record.givenName);
		await expect.element(testPage.getByLabelText('Family name (optional)')).toHaveValue(record.familyName);
		await expect.element(testPage.getByLabelText('Preferred name (optional)')).toBeVisible();
	});
});

describe('the first question, her name', () => {
	const setup = setupFor(nameFixture, NamePage);

	beforeEach(() => {
		clientDetails.read.set({ ...wholeRun, familyName: '' });
	});

	it('starts from the name on file', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: /'s name\?$/ })).toBeVisible();
		await expect.element(testPage.getByLabelText('Given name')).toHaveValue(record.givenName);
		await expect.element(testPage.getByLabelText('Family name (optional)')).toHaveValue(record.familyName);
	});

	it.each([
		['her record', undefined, paneHref],
		['the Engagement page', 'engagement-1', engagementHref]
	])('sends Back to %s that opened it', async (_screen, engagementId, href) => {
		await setup({ engagementId });

		await expect
			.element(testPage.getByRole('link', { name: 'Back', exact: true }))
			.toHaveAttribute('href', href);
	});

	// ADR-0017: a record needs a given name and nothing else.
	it('refuses a blank given name', async () => {
		await setup({ answers: { givenName: '  ' } });

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Enter a given name' })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('goes on to the date of birth', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}/date-of-birth`);
	});
});

/*
 * A Change on her record (#2048) opens one question, through the door,
 * with `?from=record`: the reader came to change one thing, so the page
 * saves it and goes back to the record with a status Notice.
 */
describe('a question a Change on her record opened', () => {
	const setup = setupFor(nameFixture, NamePage);
	const setupPhone = setupFor(phoneFixture, PhonePage);
	const fromRecord = `?${RECORD_QUERY}`;

	it('is a journey of one, with Back to the Client\'s record and a Save', async () => {
		await setup({ search: fromRecord });

		await expect
			.element(testPage.getByRole('link', { name: 'Back', exact: true }))
			.toHaveAttribute('href', paneHref);
		await expect.element(testPage.getByRole('button', { name: 'Save' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
		// QuestionPage draws no rail for a journey of one step.
		await expect.element(testPage.getByRole('link', { name: /Date of birth/ })).not.toBeInTheDocument();
	});

	it('saves the change and says so on her record', async () => {
		const { sent } = await setup({
			search: fromRecord,
			responses: [jsonResponse({ ...wholeRun, givenName: 'Annie' })]
		});

		await testPage.getByLabelText('Given name').fill('Annie');
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(sent()).toMatchObject({ givenName: 'Annie', email: record.email, override: false });
		await vi.waitFor(() => expect(landing).toEqual({ href: paneHref, message: 'Given name saved.' }));
	});

	it.each([
		['says a cleared preferred name was removed, not saved', 'Annie', 'Preferred name removed.'],
		['lands on her record with nothing said when the save changed nothing', '', undefined]
	])('%s', async (_name, onFile, message) => {
		clientDetails.read.set({ ...wholeRun, preferredName: onFile });
		await setup({ search: fromRecord, responses: [jsonResponse(wholeRun)] });

		await testPage.getByLabelText('Preferred name (optional)').fill('');
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing).toEqual({ href: paneHref, message }));
	});

	it('saves a phone number from its own page, with no check page between', async () => {
		const { sent } = await setupPhone({
			search: fromRecord,
			responses: [jsonResponse({ ...wholeRun, phone: '+15855550100' })]
		});

		await expect.element(testPage.getByLabelText(/phone number/)).toHaveValue('+1 (585) 555-0142');
		await testPage.getByLabelText(/phone number/).fill('+15855550100');
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(sent()).toMatchObject({ phone: '+15855550100' });
		await vi.waitFor(() => expect(landing).toEqual({ href: paneHref, message: 'Phone number saved.' }));
		expect(goto).not.toHaveBeenCalledWith(`${base}/check`);
	});

	it('says to try again, and marks the field invalid, when the save is refused', async () => {
		await setupPhone({
			search: fromRecord,
			responses: [Response.json({ error: { code: 'internal', message: 'boom' } }, { status: 500 })]
		});

		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(testPage.getByRole('alert').getByText("We couldn't save the phone number. Try again.").last())
			.toBeVisible();
		await expect.element(testPage.getByLabelText(/phone number/)).toHaveAttribute('aria-invalid', 'true');
	});

	it('puts focus on the question as the page arrives', async () => {
		await setup({ search: fromRecord });
		const arrived = vi.mocked(afterNavigate).mock.calls.at(-1)![0] as () => void;

		arrived();

		await expect.element(testPage.getByRole('heading', { level: 1 })).toHaveFocus();
	});

	it('puts focus in the box an Add on her record named, as it mounts and as the page arrives', async () => {
		await setup({ search: `${fromRecord}&field=details-preferred-name` });

		await expect.element(testPage.getByLabelText('Preferred name (optional)')).toHaveFocus();
		testPage.getByLabelText('Given name').element().focus();
		(vi.mocked(afterNavigate).mock.calls.at(-1)![0] as () => void)();
		await expect.element(testPage.getByLabelText('Preferred name (optional)')).toHaveFocus();
	});

	it('puts focus on the question when the box named is not on the page', async () => {
		await setup({ search: `${fromRecord}&field=details-nowhere` });

		await expect.element(testPage.getByRole('heading', { level: 1 })).toHaveFocus();
	});

	it('puts focus on the question when it mounts after the navigation settled, on a single Change', async () => {
		await setupPhone({ search: fromRecord });

		await expect.element(testPage.getByRole('heading', { level: 1 })).toHaveFocus();
	});

	it('puts focus on the question when it mounts in the run', async () => {
		await setupPhone();

		await expect.element(testPage.getByRole('heading', { level: 1 })).toHaveFocus();
	});

	it('names her above the question, outside the heading, on a label question', async () => {
		await setupPhone({ search: fromRecord });

		const heading = document.querySelector('h1')!;
		expect(heading.textContent.trim()).toBe(`What is ${record.givenName}'s phone number? (optional)`);
		await expect.element(testPage.getByText(/Client since Sep 2024/)).toBeVisible();
		expect(heading.textContent).not.toContain('Client since');
		await expect.element(testPage.getByLabelText(/phone number/)).toBeVisible();
	});

	// T9: leaving the question for the record, by Back, by the browser's
	// Back or by the save landing, puts focus on the row's Change.
	it('holds focus for the row it came from when it leaves for the record', async () => {
		await setup({ search: fromRecord });
		const leave = vi.mocked(beforeNavigate).mock.calls.at(-1)![0] as (navigation: { to: { route: { id: string } } | null }) => void;

		leave({ to: { route: { id: '/practices/[practiceId]/clients' } } });
		expect(takeChangeFocus()).toBeUndefined();
		leave({ to: { route: { id: '/practices/[practiceId]/clients/[clientId]' } } });
		expect(takeChangeFocus()).toBe('name');
	});

	it('holds nothing when the question was reached in the run', async () => {
		await setup();
		const leave = vi.mocked(beforeNavigate).mock.calls.at(-1)![0] as (navigation: { to: { route: { id: string } } | null }) => void;

		leave({ to: { route: { id: '/practices/[practiceId]/clients/[clientId]' } } });

		expect(takeChangeFocus()).toBeUndefined();
	});

	it('says whose record it is above the question, with when she was added', async () => {
		await setup({ search: fromRecord });

		await expect.element(testPage.getByText('Anne-Marie Ochieng-Whitfield · Client since Sep 2024')).toBeVisible();
	});

	// The duplicate check moved here from the Edit form: a name that
	// matches another Client asks "Is this the same person?", with Back
	// to this question.
	it('asks whether a matching name is the same person', async () => {
		await setup({
			search: fromRecord,
			responses: [jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [match], substitution: false } }, 409)]
		});

		await saveIntoDuplicatePage();

		expect(editMergeDraft.backHref).toBe(`${base}/name${fromRecord}`);
	});

	it('asks the substitution question in the layout’s dialog', async () => {
		await setup({
			search: fromRecord,
			responses: [jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [match], substitution: true } }, 409), jsonResponse(record)]
		});

		expect(await saveAsDifferentPerson()).toEqual({ href: paneHref, message: savedLine });
	});

	it('shows a refused save on the question', async () => {
		await setup({
			search: fromRecord,
			responses: [jsonResponse({ code: 'INTERNAL', message: 'the save went wrong' }, 500)]
		});

		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('There is a problem')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});
});

describe('the date of birth', () => {
	const setup = setupFor(dateOfBirthFixture, DateOfBirthPage);

	it('starts from the value on file and says it is optional', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: /date of birth\? \(optional\)$/ }))
			.toBeVisible();
		await expect.element(testPage.getByLabelText('Year')).toHaveValue('1988');
	});

	it('sends Back to the Client\'s record from the first question of the run', async () => {
		clientDetails.read.set({ ...wholeRun, preferredName: 'Annie' });
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Back', exact: true }))
			.toHaveAttribute('href', paneHref);
	});

	it('sends Back to the name while the preferred name is blank, since the run asks it first', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Back', exact: true }))
			.toHaveAttribute('href', `${base}/name`);
	});

	it('asks nothing already on file, so the run goes on to the next blank one', async () => {
		clientDetails.read.set({ ...wholeRun, email: record.email });
		await setup();

		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}/phone`);
	});

	// #1705: GOV.UK's "Error: " title prefix is for a page that was
	// really refused, never for a first visit.
	it('titles the page "Error: " only while a refusal is on it', async () => {
		await setup();
		expect(document.title).toMatch(/^What is .+'s date of birth\?/);

		await testPage.getByLabelText('Day').fill('32');
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.poll(() => document.title).toMatch(/^Error: What is .+'s date of birth\?/);

		await testPage.getByLabelText('Day').fill('3');
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.poll(() => document.title).toMatch(/^What is .+'s date of birth\?/);
	});

	// The journey saves once, at its check page: the record already
	// exists, so there is nothing to keep for later.
	it('offers Continue and no save of its own', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}/email`);
		await expect
			.element(testPage.getByRole('button', { name: 'Save and come back later' }))
			.not.toBeInTheDocument();
	});
});

describe('a question with a value on file', () => {
	const setup = setupFor(emailFixture, EmailPage);

	it('shows the value on file', async () => {
		await setup();

		await expect.element(testPage.getByRole('textbox')).toHaveValue(record.email);
		await expect.element(testPage.getByText('cancels the invite', { exact: false })).not.toBeInTheDocument();
	});

	it.each([
		[undefined, 'The invitation to sign in and each Invoice are emailed to this address.'],
		['expired', 'The invitation to sign in and each Invoice are emailed to this address.'],
		[
			'invited',
			"The invitation to sign in and each Invoice are emailed to this address. Changing it cancels the invite sent to the old one. Send a new invite from Anne-Marie's record."
		],
		[
			'accepted',
			"The invitation to sign in and each Invoice are emailed to this address. Changing it doesn't change how Anne-Marie signs in to the portal."
		]
	] as const)('says what the address is for and what a change does when the portal is %s', async (portalInviteStatus, hint) => {
		clientDetails.read.set({ ...wholeRun, portalInviteStatus });
		await setup();

		await expect.element(testPage.getByText(hint)).toBeVisible();
	});
});

describe('a Practice section', () => {
	const setup = setupFor(sectionFixture, SectionPage);

	it('asks the Practice’s own questions, starting from the answers on file', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: /continuous labor support \(optional\)$/ }))
			.toBeVisible();
		await expect.element(testPage.getByLabelText('Partner')).toBeChecked();
	});
});

describe('the check page', () => {
	const setup = setupFor(checkFixture, CheckPage);

	it('saves one fact as one edit, with the record on file around it', async () => {
		const { sent } = await setup({ responses: [jsonResponse(record)] });

		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		expect(defined(apiFetchWithSession.mock.calls[0])[0]).toBe(`/api/practices/${practiceId}/clients/${clientId}`);
		expect(defined(apiFetchWithSession.mock.calls[0])[1]?.method).toBe('PUT');
		expect(sent()).toMatchObject({
			givenName: record.givenName,
			email: record.email,
			phone: '+1 (585) 555-0142',
			override: false
		});
		// #1710: her record says the save happened.
		expect(landing).toEqual({ href: paneHref, message: savedLine });
	});

	it('lists a preferred name given in the run, and says the name was saved', async () => {
		const { sent } = await setup({
			answers: { preferredName: 'Annie', dateOfBirth: '', phone: '' },
			responses: [jsonResponse({ ...wholeRun, preferredName: 'Annie' })]
		});

		await expect.element(testPage.getByText('Preferred name', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Annie', { exact: true })).toBeVisible();
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(sent()).toMatchObject({ preferredName: 'Annie' });
		await vi.waitFor(() => expect(landing).toEqual({ href: paneHref, message: 'Preferred name saved.' }));
	});

	it('lists what the run was given and a Practice question answered, and nothing passed over', async () => {
		clientDetails.read.set({
			...wholeRun,
			resolvedFields: [
				{ fieldId: 'referral', label: 'Referral', type: 'short_text', value: undefined },
				{ fieldId: 'section-care', label: 'Care', type: 'section_header', value: undefined },
				{ fieldId: 'hopes', label: 'Hopes', type: 'long_text', value: undefined },
				{ fieldId: 'birthplace', label: 'Place', type: 'single_select', value: undefined }
			]
		});
		await setup({ answers: { phone: '', fieldValues: { hopes: 'A calm, dim room' } } });

		await expect.element(testPage.getByText('A calm, dim room', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Planned place of birth', { exact: false })).not.toBeInTheDocument();
	});

	it('puts focus on the heading when it opens', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1 })).toHaveFocus();
	});

	it('sends the reader back to the record when no run is in progress, and names no match', async () => {
		clientDetails.draft.visitedSteps = [];
		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(paneHref, { replaceState: true }));
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('offers no Save and a way back when nothing was answered', async () => {
		await setup({
			answers: {
				dateOfBirth: '',
				email: '',
				phone: '',
				addressLine1: '',
				addressLocality: '',
				addressRegion: '',
				addressPostalCode: ''
			}
		});

		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		await expect
			.element(testPage.getByRole('link', { name: /Nothing was added/ }))
			.toHaveAttribute('href', paneHref);
	});

	it('goes back to the record when the run has no questions', async () => {
		clientDetails.read.set({
			...record,
			preferredName: 'Annie',
			dateOfBirth: '1988-02-09',
			phone: '+15855550142',
			resolvedFields: []
		});
		await setup({ answers: {} });

		await expect.element(testPage.getByRole('link', { name: 'Back', exact: true })).toHaveAttribute('href', paneHref);
	});

	it('returns to the Engagement page that opened the journey, and says the save happened there', async () => {
		await setup({ responses: [jsonResponse(record)], engagementId: 'engagement-1' });

		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(landing).toEqual({ href: engagementHref, message: savedLine });
	});

	// #2048: a question cleared on its page clears the value on file, and
	// the row says so before the save.
	it('clears the value on file where a question was cleared', async () => {
		const { sent } = await setup({ responses: [jsonResponse(record)], answers: { email: '' } });

		await expect.element(testPage.getByText(record.email)).not.toBeInTheDocument();
		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(sent().email).toBe('');
	});

	it('saves a Practice-defined value, and keeps one the Practice no longer asks', async () => {
		const { sent } = await setup({
			responses: [jsonResponse(record)],
			answers: { fieldValues: { ...record.fieldValues as object, hopes: 'A calm, dim room' } }
		});

		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(sent().fieldValues).toMatchObject({
			hopes: 'A calm, dim room',
			retired: 'Answered before the Practice stopped asking'
		});
	});

	// Gate two: a possible duplicate is asked on the journey's own page,
	// with Back to this one.
	it('opens the journey’s duplicate page for a possible duplicate', async () => {
		await setup({ responses: [jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [match], substitution: false } }, 409)] });

		await saveIntoDuplicatePage();

		expect(editMergeDraft.fields.phone).toBe('+1 (585) 555-0142');
		expect(editMergeDraft.backHref).toBe(`${base}/check`);
	});

	// Gate one: the name on file now exactly matches another Client's.
	it('saves with the one override once a substitution is answered', async () => {
		const { sent } = await setup({
			responses: [jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [match], substitution: true } }, 409), jsonResponse(record)]
		});

		await saveAsDifferentPerson();

		expect(sent(1).override).toBe(true);
	});

	it('keeps the dialog open over a refused override', async () => {
		await setup({
			responses: [
				jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [match], substitution: true } }, 409),
				jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [match], substitution: true } }, 409)
			]
		});

		await testPage.getByRole('button', { name: 'Save' }).click();
		await testPage.getByRole('button', { name: 'Yes, a different person' }).click();

		await expect
			.element(testPage.getByRole('dialog').getByText("We couldn't save this Client's record. Try again."))
			.toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('clears a refusal when the dialog is canceled', async () => {
		await setup({ responses: [jsonResponse({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches: [match], substitution: true } }, 409)] });

		await testPage.getByRole('button', { name: 'Save' }).click();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('dialog')).not.toBeInTheDocument();
	});

	// edit.go refuses a record erased or merged while the journey was open.
	it('shows the refusal of a record that can no longer be edited', async () => {
		await setup({
			responses: [
				jsonResponse({ code: 'ALREADY_EXISTS', message: "this client's data has been erased and cannot be edited" }, 409)
			]
		});
		// #1705: no "Error: " title until the save is really refused.
		expect(document.title).toMatch(/^Check /);

		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('There is a problem')).toBeVisible();
		await expect
			.element(testPage.getByText("this client's data has been erased and cannot be edited").first())
			.toBeVisible();
		await expect.poll(() => document.title).toMatch(/^Error: Check /);
		expect(goto).not.toHaveBeenCalled();
	});
});
