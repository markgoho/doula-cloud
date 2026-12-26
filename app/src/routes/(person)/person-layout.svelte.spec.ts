import { sentJson } from '#testing/sentRequests.js';
import { createRawSnippet, tick } from 'svelte';
import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { SignOutOutcome } from '#lib/signOut.js';
import { jsonResponse } from '#lib/testResponse.js';
import Layout from './+layout.svelte';
import { accountRead } from '#lib/accountRead.svelte.js';
import { forgetPerson } from '#lib/forgetPerson.js';
import { resetAccountSession } from './session.svelte.js';
// The skip link parks itself off-screen with a transform written in
// spacing tokens, so without these the token is invalid, the transform
// computes to none, and an unfocused skip link sits over the top bar --
// where it swallows a click meant for the hamburger.
import '#lib/styles/tokens.css';
import { apiFetch, apiFetchWithSession } from '#testing/apiMock.js';
import { forgetSessionRead, noteSessionRead } from '#lib/practiceSession.js';
import type { PracticeSession } from '../practices/[practiceId]/+layout.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto, beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));
vi.mock('$app/state', () => ({
	page: { route: { id: '/(person)/account' }, params: {}, url: new URL('http://localhost/account'), data: {} }
}));

const signOutTo = vi.hoisted(() => vi.fn<() => Promise<SignOutOutcome>>());
vi.mock('#lib/signOutTo.js', () => ({ signOutTo }));

const session = {
	staffId: 'staff-1',
	name: 'Priya Sharma',
	firstName: 'Priya',
	lastName: 'Sharma',
	email: 'priya@example.test',
	workState: 'NY',
	workStateReportedAt: '2026-08-28T14:02:11Z',
	lastPracticeId: 'practice-1',
	memberships: [{ practiceId: 'practice-1', practiceName: 'Rochester Doulas', roles: ['doula'], employmentType: 'employee' }]
};

const practice: PracticeSession = {
	practiceId: 'practice-1',
	staffId: 'staff-1',
	practiceName: 'Rochester Doulas',
	roles: ['doula'],
	isContractor: false,
	timezone: 'America/New_York',
	onCallChangesAt: '08:00'
};

const second = { practiceId: 'practice-2', practiceName: 'Finger Lakes Births', roles: ['owner'], employmentType: 'employee' };

const nav = () => testPage.getByRole('navigation', { name: 'Practice', exact: true });

/*
 * The two sides of StaffShell's 48rem floor, named the way StaffShell's
 * own spec names them. Which one is pinned decides which of the two navs is
 * the visible one, so it is never left to the runner's default.
 */
const WIDE = [1440, 900] as const;
const NARROW = [390, 844] as const;

interface RenderOptions {
	sessionResponse?: Response;
	viewport?: readonly [number, number];
	/**
	What the Practice's own session read answers, or the failure it throws.
	*/
	practiceAnswer?: Response | Error;
	/**
	The Practice this tab was in before it came here.
	*/
	held?: PracticeSession;
}

async function renderLayout({
	sessionResponse = jsonResponse(session),
	viewport = WIDE,
	practiceAnswer = jsonResponse(practice),
	held
}: RenderOptions = {}) {
	// StaffShell keeps both its navs in the document with
	// StaffTopBar keeps both its wide and narrow trees in the document with
	// one display:none, so which one is visible -- and so which holds the
	// accessible avatar button this spec queries by role -- is a fact about
	// narrow bar's own shape.
	// sheet that only exists under the bar's content floor.
	await testPage.viewport(...viewport);
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(() => Promise.resolve(sessionResponse));
	apiFetch.mockReset();
	if (practiceAnswer instanceof Error) apiFetch.mockRejectedValue(practiceAnswer);
	else apiFetch.mockResolvedValue(practiceAnswer);
	forgetSessionRead();
	if (held) noteSessionRead(held);
	goto.mockReset();
	signOutTo.mockReset();
	signOutTo.mockResolvedValue({ ok: true });
	// loadAccountSession() memoizes its in-flight request at module scope
	// (#474), so a fresh test needs a clean slate rather than replaying the
	// previous test's fetch.
	resetAccountSession();
	const { unmount } = await render(Layout, {
		children: createRawSnippet(() => ({ render: () => '<p>account page content</p>' }))
	});
	return { unmount, avatar: testPage.getByRole('button', { name: 'Your account, Priya Sharma' }) };
}

describe('the account route layout', () => {
	it('renders the page content it wraps', async () => {
		await renderLayout();

		await expect.element(testPage.getByText('account page content')).toBeVisible();
	});

	it('gives the page a main landmark for the skip link to target', async () => {
		await renderLayout();

		await expect.element(testPage.getByRole('main')).toBeVisible();
	});

	it('puts a skip link ahead of the bar, because every authenticated Staff route carries one', async () => {
		await renderLayout();

		await expect
			.element(testPage.getByRole('link', { name: 'Skip to main content' }))
			.toHaveAttribute('href', '#main');
	});

	it('keeps the nav of the Practice this tab was in, with no read of its own', async () => {
		const memberships = [...session.memberships, second];
		await renderLayout({
			sessionResponse: jsonResponse({ ...session, memberships }),
			held: { ...practice, practiceId: 'practice-2', practiceName: 'Finger Lakes Births', roles: ['owner'] }
		});

		await expect.element(testPage.getByRole('button', { name: 'Your account, Priya Sharma' })).toBeVisible();
		await expect.element(nav().getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/practices/practice-2');
		await expect.element(nav().getByRole('link', { name: 'Staff' })).toBeVisible();
		await expect.element(nav().getByRole('button', { name: 'Finger Lakes Births' })).toBeVisible();
		expect(apiFetch).not.toHaveBeenCalled();
	});

	it('draws the held Practice before the person has been read', async () => {
		await renderLayout({ sessionResponse: jsonResponse('Try again', 503), held: practice });

		await expect.element(nav().getByRole('link', { name: 'Clients' })).toBeVisible();
		await expect.element(nav().getByText('Rochester Doulas')).toBeVisible();
	});

	it('marks no place in the nav as the current one', async () => {
		await renderLayout({ held: practice });

		await expect.element(nav().getByRole('link', { name: 'Overview' })).toBeVisible();
		expect(nav().element().querySelector('[aria-current]')).toBeNull();
	});

	it('draws the nav of the last-used Practice on an address opened directly', async () => {
		await renderLayout({
			sessionResponse: jsonResponse({ ...session, memberships: [second, ...session.memberships] }),
			practiceAnswer: jsonResponse({ ...practice, hasClients: false })
		});

		await expect.element(nav().getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/practices/practice-1/settings');
		// The Practice's own answer, which a Membership does not carry.
		await expect.element(nav().getByRole('link', { name: 'Schedule' })).not.toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/api/practices/practice-1/session');
	});

	it('leaves a held Practice the person is no longer in', async () => {
		await renderLayout({ held: { ...practice, practiceId: 'practice-9', practiceName: 'Left Behind' } });

		await expect.element(nav().getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/practices/practice-1');
	});

	it.each([
		['no connection', new TypeError('lost')],
		['a service problem', jsonResponse('Try again', 503)]
	])('draws the nav from the Membership through %s', async (_name, practiceAnswer) => {
		await renderLayout({ practiceAnswer });

		await expect.element(nav().getByRole('link', { name: 'Clients' })).toBeVisible();
	});

	it.each([
		['is in no Practice', { sessionResponse: () => jsonResponse({ ...session, memberships: [] }) }],
		[
			'has several and none chosen',
			{ sessionResponse: () => jsonResponse({ ...session, lastPracticeId: undefined, memberships: [...session.memberships, second] }) }
		],
		['is refused until two-factor is on', { practiceAnswer: () => jsonResponse({ code: 'MFA_REQUIRED' }, 403) }]
	])('draws no nav for a person who %s', async (_name, answers: { sessionResponse?: () => Response; practiceAnswer?: () => Response }) => {
		await renderLayout({
			...(answers.sessionResponse && { sessionResponse: answers.sessionResponse() }),
			...(answers.practiceAnswer && { practiceAnswer: answers.practiceAnswer() }),
			viewport: WIDE
		});

		await expect.element(testPage.getByRole('button', { name: 'Your account, Priya Sharma' })).toBeVisible();
		await expect.element(nav()).not.toBeInTheDocument();
		expect(goto).not.toHaveBeenCalled();
	});

	it('draws the places at the bottom of a phone', async () => {
		await renderLayout({ viewport: NARROW, held: practice });

		await expect.element(testPage.getByRole('button', { name: 'More' })).toBeVisible();
		await expect.element(nav().getByRole('link', { name: 'Clients' })).toBeVisible();
	});

	it('draws no More button on a phone where there is no nav', async () => {
		await renderLayout({ viewport: NARROW, sessionResponse: jsonResponse({ ...session, memberships: [] }) });

		await expect.element(testPage.getByRole('button', { name: 'Your account, Priya Sharma' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'More' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('banner').getByText('DoulaCloud').last()).toBeVisible();
	});

	// A save on one of the account's question pages forgets the memoized
	// session before it goes back; the bar reads it again then.
	it('names her by the name she has just saved, without a reload', async () => {
		await renderLayout();
		await expect.element(testPage.getByRole('button', { name: 'Your account, Priya Sharma' })).toBeVisible();

		apiFetchWithSession.mockImplementation(() =>
			Promise.resolve(jsonResponse({ ...session, firstName: 'Priya', lastName: 'Sharma-Okafor' }))
		);
		resetAccountSession();

		await expect
			.element(testPage.getByRole('button', { name: 'Your account, Priya Sharma-Okafor' }))
			.toBeVisible();
	});

	it('does not read again behind a session that has just ended (#4478)', async () => {
		await renderLayout();
		await expect.element(testPage.getByRole('button', { name: 'Your account, Priya Sharma' })).toBeVisible();

		forgetPerson();
		await tick();

		expect(apiFetchWithSession).toHaveBeenCalledOnce();
	});

	it('keeps the read while an account screen is open, and forgets it when they are left (#4478)', async () => {
		const { unmount } = await renderLayout();
		expect(accountRead.latest).toBeDefined();

		await unmount();

		expect(accountRead.latest).toBeUndefined();
	});

	it('names no one when the session read fails', async () => {
		await renderLayout({ sessionResponse: jsonResponse('No account at a Practice matches this sign-in', 404) });

		await expect.element(testPage.getByText('account page content')).toBeVisible();
		expect(testPage.getByRole('button', { name: /Priya/ }).elements()).toHaveLength(0);
	});

	it('signs out without an unregister -- /account never carries a Practice', async () => {
		const { avatar } = await renderLayout();

		await avatar.click();
		await testPage.getByRole('button', { name: 'Sign out' }).click();

		expect(signOutTo).toHaveBeenCalledWith('/(signed-out)/login');
	});

	it('opens Your account in Help, with no version, for a person at no Practice (#4676)', async () => {
		const { avatar } = await renderLayout({ sessionResponse: jsonResponse({ ...session, memberships: [] }) });

		await avatar.click();

		await expect
			.element(testPage.getByRole('link', { name: 'Help (opens in new tab)' }))
			.toHaveAttribute('href', 'https://doula.cloud/help/your-account');
	});

	it('stays put and reports a sign-out that failed', async () => {
		const { avatar } = await renderLayout();
		signOutTo.mockResolvedValue({ ok: false, message: 'Sign-out failed.' });

		await avatar.click();
		await testPage.getByRole('button', { name: 'Sign out' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('Sign-out failed.');
		expect(goto).not.toHaveBeenCalled();
	});
});

describe('the Feedback drawer (#1527, #3025)', () => {
	it('draws no Beta bar on /account either', async () => {
		await renderLayout();

		await expect.element(testPage.getByText('Beta', { exact: true })).not.toBeInTheDocument();
	});

	// #2529: under load a click could land on the drawer mid-slide, so each
	// step waits on what a person sees: the drawer at rest, the kind chosen.
	it('posts a send to /api/staff/feedback with no practiceId, since /account carries none', async () => {
		await renderLayout();

		await testPage.getByRole('button', { name: /Your account/ }).click();
		await testPage.getByRole('button', { name: 'Tell us what you think' }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Send feedback to DoulaCloud' });
		await expect.element(drawer).toBeVisible();
		await Promise.all(drawer.element().getAnimations().map((animation) => animation.finished));
		const kind = drawer.getByLabelText('Something else');
		await kind.click();
		await expect.element(kind).toBeChecked();
		await drawer.getByRole('button', { name: 'Send feedback' }).click();

		await expect.element(testPage.getByText('Feedback sent. Thank you.', { exact: false })).toBeVisible();
		const [, init] = apiFetchWithSession.mock.calls.find(
			(call: unknown[]) => call[0] === '/api/staff/feedback'
		) as [string, RequestInit];
		expect(sentJson(init)).toMatchObject({ kind: 'something_else' });
		expect(sentJson(init)).not.toHaveProperty('practiceId');
	});
});
