import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Component } from 'svelte';
import { toPageState, type RouteFixture } from '../../routeFixture.js';
import { SignupDraft, signupDraft } from './signupJourney.svelte.js';
import YouPage from './+page.svelte';
import PracticePage from './practice/+page.svelte';
import WherePage from './where/+page.svelte';
import { fixture as youFixture } from './page.fixture.js';
import { fixture as practiceFixture } from './practice/page.fixture.js';
import { fixture as whereFixture } from './where/page.fixture.js';
import { goto, pageState, refreshAll } from '#testing/routePage.js';
import { question } from '#testing/question.js';

/*
 * Setting up a Practice as three question pages (#2049). These are the
 * pages; the check page, where the Practice is created, has its own file
 * beside its route. The 320px conformance of each page is the continuum
 * sweep's, through the same fixtures.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

const arrival = vi.hoisted(() => ({ arrived: undefined as (() => void) | undefined }));
vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	afterNavigate: (callback: () => void) => {
		arrival.arrived = callback;
	}
}));

const globalFetch = vi.hoisted(() => vi.fn());

beforeEach(() => {
	vi.stubGlobal('fetch', globalFetch);
	goto.mockReset();
	refreshAll.mockReset();
	globalFetch.mockReset();
	signupDraft.clear();
});

interface SetupOptions {
	/**
	The page reached by a Change link, or by a refusal's link.
	*/
	isFromCheck?: boolean;
}

function setupFor(fixture: RouteFixture, Page: Component) {
	return async ({ isFromCheck = false }: SetupOptions = {}) => {
		const state = toPageState(fixture);
		if (isFromCheck) state.url = new URL(`${state.url.href}?from=check`);
		Object.assign(pageState, state);
		await render(Page);
	};
}

const setupYou = setupFor(youFixture, YouPage);
const setupPractice = setupFor(practiceFixture, PracticePage);
const setupWhere = setupFor(whereFixture, WherePage);

const continueButton = () => testPage.getByRole('button', { name: 'Continue' });

async function fillYou(password = 'correct horse battery') {
	await testPage.getByLabelText('First name').fill('Priya');
	await testPage.getByLabelText('Last name').fill('Sharma');
	await testPage.getByLabelText('Email address').fill('priya@example.com');
	await testPage.getByLabelText('Password').fill(password);
}

function summaryLinks() {
	return testPage
		.getByRole('alert')
		.getByRole('link')
		.elements()
		.map((link) => link.textContent.trim());
}

describe('the first page: about you', () => {
	it('asks the question as the page heading, inside the journey', async () => {
		await setupYou();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'About you' })).toBeVisible();
		await expect.element(testPage.getByRole('navigation', { name: 'Setting up your Practice' })).toBeVisible();
		await expect.element(testPage.getByText('Step 1 of 3 · You')).toBeVisible();
		// Cancel is the way out, to the screen with the door on it.
		await expect.element(testPage.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/');
	});

	it('asks for a first name and a last name with GOV.UK autocomplete tokens (#1537)', async () => {
		await setupYou();

		await expect.element(testPage.getByLabelText('First name')).toHaveAttribute('autocomplete', 'given-name');
		await expect.element(testPage.getByLabelText('Last name')).toHaveAttribute('autocomplete', 'family-name');
	});

	it('states the password rule before she types (#1538), and tells Safari (#1813)', async () => {
		await setupYou();

		await expect
			.element(testPage.getByText('Must be 15 characters or more, and not a commonly used password'))
			.toBeVisible();
		await expect.element(testPage.getByLabelText('Password')).toHaveAttribute('passwordrules', 'minlength: 15;');
	});

	it('refuses an empty Continue, every reason in the order of the boxes', async () => {
		await setupYou();
		await continueButton().click();

		await expect.element(testPage.getByRole('link', { name: 'Enter your first name' })).toBeVisible();
		expect(summaryLinks()).toEqual([
			'Enter your first name',
			'Enter your last name',
			'Enter your email address',
			'Enter a password'
		]);
		expect(goto).not.toHaveBeenCalled();
	});

	it('refuses a commonly used password, and sends it nowhere (#1539)', async () => {
		await setupYou();
		await fillYou('PasswordPassword');
		await continueButton().click();

		await expect
			.element(testPage.getByRole('link', { name: 'Password is too common. Enter a different password' }))
			.toBeVisible();
		// The list is in the browser: checking a password against it is no request at all.
		expect(globalFetch).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});

	it('refuses a password of 14 characters', async () => {
		await setupYou();
		await fillYou('a'.repeat(14));
		await continueButton().click();

		await expect
			.element(testPage.getByRole('link', { name: 'Password must be 15 characters or more' }))
			.toBeVisible();
	});

	it('goes on to the Practice name, and keeps the answers for a reload but never the password', async () => {
		await setupYou();
		await fillYou('correct horse battery staple');
		await continueButton().click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/practice'));
		const stored = sessionStorage.getItem('signup-draft') ?? '';
		expect(JSON.parse(stored)).toMatchObject({
			answers: { firstName: 'Priya', lastName: 'Sharma', email: 'priya@example.com' },
			visited: ['you']
		});
		expect(stored).not.toContain('correct horse');
		expect(signupDraft.password).toBe('correct horse battery staple');
	});

	it('goes back to the check page when reached from it', async () => {
		await setupYou({ isFromCheck: true });
		await fillYou();
		await continueButton().click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/check'));
		await expect.element(testPage.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/');
	});

	it("says what the check page's button was refused for, beside the box it is about", async () => {
		signupDraft.refusals = [
			{
				message: 'This email address already has an account. Sign in instead.',
				targetId: 'signup-email',
				href: '/signup?from=check'
			},
			{ message: 'Choose the state you work from', targetId: 'signup-work-state', href: '/signup/where?from=check' }
		];
		await setupYou({ isFromCheck: true });

		// Its own refusal, in its summary linking to its own box, and not
		// the refusal that belongs to another page.
		await expect
			.element(testPage.getByRole('link', { name: 'This email address already has an account. Sign in instead.' }))
			.toHaveAttribute('href', '#signup-email');
		await expect
			.element(testPage.getByLabelText('Email address'))
			.toHaveAccessibleDescription('This email address already has an account. Sign in instead.');
		expect(testPage.getByText('Choose the state you work from').elements()).toHaveLength(0);

		await fillYou();
		await continueButton().click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/check'));
		// Answered here, so no page shows it again; the other page's stays.
		expect(signupDraft.refusals.map((refusal) => refusal.targetId)).toEqual(['signup-work-state']);
	});
});

const field = () => testPage.getByLabelText('What is your Practice called? (optional)');

async function openAt(query: string) {
	const state = toPageState(youFixture);
	state.url = new URL(`${state.url.href}${query}`);
	Object.assign(pageState, state);
	await render(YouPage);
}

/**
The four hidden inputs' values, in the order they are asked for.
*/
function hiddenValues() {
	const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type="hidden"]')];
	return ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].map(
		(name) => inputs.find((input) => input.name === name)?.value
	);
}

describe('the UTM tags on the address (#1393)', () => {
	it('fills each hidden input from its parameter', async () => {
		await openAt('?utm_source=fb&utm_medium=social&utm_campaign=january&utm_content=post-2');

		await expect.poll(hiddenValues).toEqual(['fb', 'social', 'january', 'post-2']);
		expect(new SignupDraft().source).toEqual({
			utmSource: 'fb',
			utmMedium: 'social',
			utmCampaign: 'january',
			utmContent: 'post-2'
		});
	});

	it('leaves each empty on an address without it, and stores nothing', async () => {
		await openAt('');

		await expect.poll(hiddenValues).toEqual(['', '', '', '']);
		expect(sessionStorage.getItem('signup-draft')).toBeNull();
	});

	it('keeps the held tags on an address with none, such as a Change link', async () => {
		signupDraft.takeSource(new URLSearchParams('utm_source=booth'));

		await openAt('?from=check');

		await expect.poll(hiddenValues).toEqual(['booth', '', '', '']);
	});

	it('replaces all four together, and bounds a long one by whole characters', async () => {
		signupDraft.takeSource(new URLSearchParams('utm_source=booth&utm_content=card'));

		await openAt(`?utm_medium=${encodeURIComponent('😀'.repeat(300))}`);

		await expect.poll(hiddenValues).toEqual(['', '😀'.repeat(200), '', '']);
	});
});

describe('the second page: the Practice name (#1536)', () => {
	it('says it is optional, and what an empty one does, before she types', async () => {
		await setupPractice();

		await expect.element(testPage.getByRole('heading', { level: 1, name: /What is your Practice called/ })).toBeVisible();
		await expect.element(field()).toHaveAttribute('autocomplete', 'organization');
		await expect.element(field()).not.toBeRequired();
		await expect
			.element(field())
			.toHaveAccessibleDescription('Clients see it on Contracts and card statements. Leave it empty to use your own name.');
	});

	it('goes on with the box empty, since nothing here is required', async () => {
		await setupPractice();
		await continueButton().click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/where'));
		await expect.element(testPage.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/');
	});

	it('keeps what she types', async () => {
		await setupPractice();
		await field().fill('Riverside Doulas');
		await continueButton().click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(signupDraft.answers.practiceName).toBe('Riverside Doulas');
	});
});

describe('the third page: where she works', () => {
	it('refuses a Continue with no state chosen, and goes on to the check page once one is', async () => {
		await setupWhere();
		await continueButton().click();

		await expect.element(testPage.getByRole('link', { name: 'Choose the state you work from' })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();

		await question('Which state do you work from?').choose('New Jersey');
		await question('What timezone does this Practice work in?').choose('Central time (Chicago)');
		await continueButton().click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/check'));
		expect(signupDraft.answers).toMatchObject({ workStateName: 'New Jersey', timezone: 'America/Chicago' });
		expect(signupDraft.visited).toEqual(['where']);
	});

	it('marks the pages she has continued from as completed in the rail', async () => {
		signupDraft.visit('you');
		signupDraft.visit('practice');
		await setupWhere();

		await expect.element(testPage.getByText('Step 3 of 3 · Where you work')).toBeVisible();
	});
});

function refuse(): never {
	throw new DOMException('denied', 'SecurityError');
}

/*
 * #3377: sent here by /no-practice, a person is already signed in, so the
 * first page asks her name and nothing it already knows.
 */
describe('the first page when already signed in (#3377)', () => {
	const identity = { email: 'priya@example.com', firstName: '', lastName: '', workState: '', practiceCount: 0 };

	it('asks for the name only, and shows the address it will use', async () => {
		signupDraft.setIdentity(identity);
		await setupYou();

		await expect.element(testPage.getByLabelText('First name')).toBeVisible();
		await expect.element(testPage.getByText('priya@example.com')).toBeVisible();
		expect(testPage.getByLabelText('Email address').elements()).toHaveLength(0);
		expect(testPage.getByLabelText('Password').elements()).toHaveLength(0);
	});

	it('opens on the name a Staff row already holds', async () => {
		signupDraft.setIdentity({ ...identity, firstName: 'Priya', lastName: 'Sharma' });
		await setupYou();

		await expect.element(testPage.getByLabelText('First name')).toHaveValue('Priya');
		await expect.element(testPage.getByLabelText('Last name')).toHaveValue('Sharma');
	});

	it('keeps a name she has typed over the one on file', () => {
		signupDraft.update({ firstName: 'Pri' });
		signupDraft.setIdentity({ ...identity, firstName: 'Priya', lastName: 'Sharma' });

		expect(signupDraft.answers).toMatchObject({ firstName: 'Pri', lastName: 'Sharma' });
	});

	it('replaces an address left by an earlier signed-out draft, and forgets it when nobody is signed in', () => {
		signupDraft.update({ email: 'stale@example.com' });
		signupDraft.password = 'left behind';
		signupDraft.setIdentity(identity);

		expect(signupDraft.answers.email).toBe('priya@example.com');
		expect(signupDraft.password).toBe('');

		signupDraft.setIdentity(undefined);
		expect(signupDraft.answers.email).toBe('');
	});

	it('refuses an empty Continue for the names alone', async () => {
		signupDraft.setIdentity(identity);
		await setupYou();
		await continueButton().click();

		await expect.element(testPage.getByRole('link', { name: 'Enter your first name' })).toBeVisible();
		expect(summaryLinks()).toEqual(['Enter your first name', 'Enter your last name']);
	});

	it('goes on once the name is given, with no password', async () => {
		signupDraft.setIdentity(identity);
		await setupYou();
		await testPage.getByLabelText('First name').fill('Priya');
		await testPage.getByLabelText('Last name').fill('Sharma');
		await continueButton().click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/practice'));
	});

	it('signs out and opens the journey again as nobody when it is not her', async () => {
		signupDraft.setIdentity(identity);
		globalFetch.mockResolvedValueOnce(new Response(undefined, { status: 204 }));
		await setupYou();
		await testPage.getByRole('button', { name: 'Sign out' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup'));
		expect(refreshAll).toHaveBeenCalledOnce();
	});

	it('says it signed out in a focused status, and keeps the names typed (#3758)', async () => {
		signupDraft.setIdentity(identity);
		globalFetch.mockResolvedValueOnce(new Response(undefined, { status: 204 }));
		refreshAll.mockImplementationOnce(async () => signupDraft.setIdentity(undefined));
		goto.mockImplementationOnce(async () => arrival.arrived?.());
		await setupYou();
		await testPage.getByLabelText('First name').fill('Tasha');
		await testPage.getByLabelText('Last name').fill('Bell');
		expect(testPage.getByRole('status').elements()).toHaveLength(0);
		await testPage.getByRole('button', { name: 'Sign out' }).click();

		const status = testPage.getByRole('status');
		await expect.element(status).toHaveTextContent('Signed out');
		await expect.element(status).toHaveFocus();
		await expect.element(testPage.getByLabelText('Email address')).toHaveValue('');
		await expect.element(testPage.getByLabelText('First name')).toHaveValue('Tasha');
		await expect.element(testPage.getByLabelText('Last name')).toHaveValue('Bell');
	});

	it('stays put and says so when sign-out fails', async () => {
		signupDraft.setIdentity(identity);
		globalFetch.mockResolvedValueOnce(new Response(undefined, { status: 500 }));
		await setupYou();
		await testPage.getByRole('button', { name: 'Sign out' }).click();

		await expect.element(testPage.getByText(/Sign-out failed/)).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});
});

/*
 * #4864: a person who works at a Practice sets up one more. Who they are and
 * where they work are known, so the journey is the new Practice's own facts.
 */
describe('setting up another Practice (#4864)', () => {
	beforeEach(() => {
		signupDraft.update({ firstName: 'Old', lastName: 'Draft', workStateName: 'Vermont' });
		signupDraft.setIdentity({
			email: 'priya@example.com',
			firstName: 'Priya',
			lastName: 'Sharma',
			workState: 'NY',
			practiceCount: 1
		});
	});

	it('answers for the person from the account, over an earlier draft', () => {
		expect(signupDraft.answers).toMatchObject({ firstName: 'Priya', lastName: 'Sharma', workStateName: 'New York' });
	});

	it('starts at the name, as the first of two steps', async () => {
		await setupPractice();

		await expect.element(testPage.getByText('Step 1 of 2 · Your Practice')).toBeVisible();
		await continueButton().click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/where'));
	});

	it('asks the timezone and not the state', async () => {
		signupDraft.update({ timezone: 'America/New_York' });
		await setupWhere();

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'What timezone does this Practice work in?' }))
			.toBeVisible();
		await expect.element(testPage.getByText('Step 2 of 2 · Timezone')).toBeVisible();
		expect(testPage.getByText('Which state do you work from?').elements()).toHaveLength(0);
		await continueButton().click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/signup/check'));
	});
});

describe('the draft through a reload (ADR-0059)', () => {
	it('is read back from the tab, every answer but the password', () => {
		sessionStorage.setItem(
			'signup-draft',
			JSON.stringify({ answers: { firstName: 'Priya', email: 'priya@example.com' }, visited: ['you'] })
		);
		const reloaded = new SignupDraft();

		expect(reloaded.answers).toMatchObject({ firstName: 'Priya', email: 'priya@example.com', lastName: '' });
		expect(reloaded.visited).toEqual(['you']);
		expect(reloaded.password).toBe('');
	});

	it('reads a stored copy with no list of pages as none visited', () => {
		sessionStorage.setItem('signup-draft', JSON.stringify({ answers: { firstName: 'Priya' } }));

		expect(new SignupDraft().visited).toEqual([]);
	});

	it('starts empty from a stored copy that is not JSON', () => {
		sessionStorage.setItem('signup-draft', '{not json');

		expect(new SignupDraft().answers.firstName).toBe('');
	});

	it('keeps working in a browser that refuses the storage', () => {
		const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
		const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse);
		try {
			signupDraft.update({ firstName: 'Priya' });
			expect(signupDraft.answers.firstName).toBe('Priya');
			signupDraft.clear();
			expect(signupDraft.answers.firstName).toBe('');
		} finally {
			setItem.mockRestore();
			removeItem.mockRestore();
		}
	});
});
