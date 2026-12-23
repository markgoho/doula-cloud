import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { expectFieldError } from '#lib/components/molecules/LabeledField.testing.js';
import Page from './+page.svelte';
import { toApiResponder, toPageState } from '../../routeFixture.js';
import { afterSessionEnded, fixture, session } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetch, apiFetchWithSession } from '#testing/apiMock.js';
import { expectOrdinaryLoginForm } from '#testing/loginForm.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { defined } from '#testing/defined.js';
import { signInWithEmailAndPassword, signOut, getMultiFactorResolver, assertionForSignIn } from '#testing/firebaseMock.js';

/*
 * The screen reads its own URL for #757's `sessionEnded` flag, through
 * `#lib/appState.svelte.js` -- which reads `$app/state` rather than
 * replacing it, so mocking the source here is what reaches it. Same
 * installation as `clients-list.svelte.spec.ts` and the continuum check:
 * `vi.mock` is hoisted above every import, so the object is declared
 * empty and filled from the fixture once the imports have run. A test
 * that needs the ended-session address installs the fixture's own
 * variant over it, before `render()`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

// #283: on load, this screen probes for a live Staff session of its own
// and, if one exists, sends the visitor on exactly the way a fresh
// sign-in would -- reusing decideLanding rather than a second copy of
// that decision. These tests cover only that on-load probe; the sign-in
// form's own submit flow is unchanged and untouched here.

const goto = vi.hoisted(() => vi.fn());
const preloadCode = vi.hoisted(() => vi.fn());
const arrival = vi.hoisted(() => ({ arrived: undefined as (() => void) | undefined }));
vi.mock('$app/navigation', () => ({
	goto,
	preloadCode,
	afterNavigate: (callback: () => void) => {
		arrival.arrived = callback;
	}
}));

vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/firebase.js', () => import('#testing/firebaseMock.js'));

/*
 * This screen calls `probeSession` directly rather than
 * `apiFetchWithSession` (#lib/api.js's own doc comment on why), so the
 * mock is one level lower, on `apiFetch`, which `#testing/apiMock.js`'s
 * `probeSession` closes over. That is what lets `toApiResponder(fixture)`
 * answer this route's fetch the same way it answers every other route's.
 */
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

beforeEach(() => {
	for (const mock of [
		goto,
		apiFetch,
		apiFetchWithSession,
		signInWithEmailAndPassword,
		signOut,
		getMultiFactorResolver,
		assertionForSignIn
	])
		mock.mockReset();

	// Back to the base fixture's own address, so a test that installed
	// #757's ended-session variant -- or #694's spent-code one -- does not
	// leave it on the next one.
	Object.assign(pageState, toPageState(fixture));
});

afterEach(() => {
	vi.unstubAllGlobals();
});

/*
 * #694's way back for a lost authenticator app. Both halves matter: the
 * link has to be findable from the screen a locked-out person is
 * actually stuck on, and coming back from having spent a code has to say
 * what just happened -- the spend mints no session, so without a word
 * here she lands on an unchanged sign-in form with nothing to show for it.
 */
// Shared by both blocks below: each test's own construction is the
// `apiFetch`/`pageState` staging done before this call, not any argument
// this render would take.
async function setup() {
	await render(Page, {});
}

async function submitCredentials(email = 'priya@example.com') {
	await testPage.getByLabelText('Email address').fill(email);
	await testPage.getByLabelText('Password').fill('correct horse');
	await testPage.getByRole('button', { name: 'Sign in' }).click();
}

describe('Staff login -- the way back from a lost authenticator app (#694)', () => {
	it('offers the recovery-code screen from the credentials step', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Use a recovery code' }))
			.toHaveAttribute('href', '/recovery-code');
	});

	it('offers it again on the code challenge, the screen she is actually stuck on', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/multi-factor-auth-required' });
		getMultiFactorResolver.mockReturnValue({ hints: [{ uid: 'enrollment-1' }] });
		await setup();

		await submitCredentials('anne-marie@example.test');

		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Use a recovery code' }))
			.toHaveAttribute('href', '/recovery-code');
	});

	it('states no password rule on a password she is only typing back in (#1813)', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		await setup();

		await expect.element(testPage.getByLabelText('Password')).not.toHaveAttribute('passwordrules');
	});

	it('says what a spent code did, since spending one mints no session', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		pageState.url = new URL('https://example.test/login?codeSpent=true');
		await setup();

		await expect
			.element(testPage.getByText('Your recovery code worked.', { exact: false }))
			.toBeVisible();
	});
});

const firstMembership = defined(session.memberships[0]);
const secondMembership = defined(session.memberships[1]);

describe('Staff login -- on-load session probe (#283)', () => {
	it('redirects a signed-in visitor to her only Practice, without showing the form', async () => {
		// One Membership rather than the fixture's two, so this is a
		// departure from it -- written as a spread rather than a fresh
		// object that re-states the Membership fields it shares.
		apiFetch.mockResolvedValue(
			jsonResponse({ signedInAs: 'staff', staff: { ...session, memberships: [firstMembership] } })
		);

		await setup();

		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith(`/practices/${firstMembership.practiceId}`)
		);
		expect(apiFetch).toHaveBeenCalledWith('/api/session');
	});

	it('shows the Practice picker for a signed-in visitor with several memberships and no last-used one', async () => {
		// The fixture's own session already has two Memberships and no
		// last-used one -- it is this test's happy path, not a reason to
		// invent a second one.
		apiFetch.mockImplementation(toApiResponder(fixture));

		await setup();

		const heading = testPage.getByRole('heading', { name: 'Choose a Practice' });
		await expect.element(heading).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: secondMembership.practiceName }))
			.toHaveAccessibleDescription('Doula, as a contractor');
		expect(goto).not.toHaveBeenCalled();
		// #2027: the chooser replaces the form rather than sitting under it,
		// and takes focus from the form that has gone.
		await expect.element(heading).toHaveFocus();
		await expect.element(testPage.getByLabelText('Email address')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
	});

	it('renders the ordinary login form for a signed-out visitor, with no session-ended messaging', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));

		await setup();

		await expectOrdinaryLoginForm();
	});

	it('loads the Overview code while she is still on the form (#2233)', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));

		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Sign in' })).toBeVisible();
		expect(preloadCode).toHaveBeenCalledWith('/practices/[practiceId]');
	});

	it('falls back to the ordinary form when the probe reports no session, network failure included', async () => {
		apiFetch.mockRejectedValue(new TypeError('Failed to fetch'));

		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Sign in' })).toBeVisible();
	});

	it('leaves the form alone for a signed-in Client', async () => {
		apiFetch.mockResolvedValue(
			jsonResponse({ signedInAs: 'client', client: { signInAddress: 'tasha.bell@example.test', engagements: [] } })
		);

		await setup();

		await vi.waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
		await expect.element(testPage.getByRole('button', { name: 'Sign in' })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});
});

/*
 * #745: a credential Identity Platform accepts can still belong to
 * neither population -- a signup whose BFF half failed leaves exactly
 * that. This screen used to print the BFF's own `no matching staff
 * account` at her, which names an internal lookup and offers nothing to
 * do about it. These cover what the submit does with that 404 instead.
 */
async function signIn() {
	signInWithEmailAndPassword.mockResolvedValue({ user: { getIdToken: async () => 'id-token' } });
	// The session exchange (`POST /api/session`) is a plain, one-off
	// `fetch` rather than an `apiFetch`, so it is stubbed at that level.
	vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 200)));

	await render(Page, {});
	await submitCredentials();
}

describe('Staff login -- a credential that resolves to no Practice (#745)', () => {
	it('sends an identity that is in neither population to the no-Practice screen', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		apiFetchWithSession.mockResolvedValue(jsonResponse('no matching staff account', 404));

		await signIn();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/no-practice'));
	});

	// A Client signing in at the Staff door is a different problem, and
	// #610 owns it -- so the BFF's own refusal is left to stand.
	it('leaves a Client-portal identity with the refusal it already gets', async () => {
		apiFetch.mockImplementation(async () =>
			jsonResponse({ signedInAs: 'client', client: { signInAddress: 'tasha.bell@example.test', engagements: [] } })
		);
		apiFetchWithSession.mockResolvedValue(jsonResponse('no matching staff account', 404));

		await signIn();

		await expect
			.element(testPage.getByText('no matching staff account', { exact: false }))
			.toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	// The same screen, reached the other way: her last Membership was
	// removed, so the session resolves to her and to no Practice at all.
	it('sends a Staff member with no Membership left to the same screen', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({ ...session, memberships: [], lastPracticeId: undefined })
		);

		await signIn();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/no-practice'));
	});
});

describe('Staff login -- a password accepted for several Practices (#2027)', () => {
	it('replaces the form with the chooser and moves focus to its heading', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		apiFetchWithSession.mockResolvedValue(jsonResponse(session));

		await signIn();

		const heading = testPage.getByRole('heading', { name: 'Choose a Practice' });
		await expect.element(heading).toHaveFocus();
		await expect
			.element(testPage.getByRole('link', { name: firstMembership.practiceName }))
			.toHaveAttribute('href', `/practices/${firstMembership.practiceId}`);
		await expect.element(testPage.getByLabelText('Password')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Forgot your password?' })).not.toBeInTheDocument();
	});
});

/*
 * #606: the sign-in challenge for a Staff member who has already
 * enrolled a TOTP authenticator. `signInWithEmailAndPassword` itself
 * raises `auth/multi-factor-auth-required` and issues no credential at
 * all -- the credential only ever arrives from `resolver.resolveSignIn`,
 * once the code is confirmed.
 */
describe('Staff login -- the TOTP sign-in challenge (#606)', () => {
	const resolver = { hints: [{ uid: 'enrollment-1' }], resolveSignIn: vi.fn() };

	async function reachChallenge() {
		signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/multi-factor-auth-required' });
		getMultiFactorResolver.mockReturnValue(resolver);

		await render(Page, {});
		await submitCredentials();

		await expect
			.element(testPage.getByLabelText('Authenticator app code'))
			.toBeVisible();
	}

	beforeEach(() => {
		resolver.resolveSignIn.mockReset();
	});

	it('challenges for the code instead of showing a refusal, and asks for nothing else', async () => {
		await reachChallenge();

		expect(testPage.getByLabelText('Email address').elements()).toHaveLength(0);
		expect(testPage.getByLabelText('Password').elements()).toHaveLength(0);
		expect(testPage.getByText(/is not correct/i).elements()).toHaveLength(0);
	});

	it('refuses an empty code without resolving sign-in', async () => {
		await reachChallenge();

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expectFieldError('login-totp-code', 'Enter the 6-digit code from your authenticator app');
		expect(resolver.resolveSignIn).not.toHaveBeenCalled();
	});

	it('resolves sign-in with the one enrolled factor and finishes exactly like a plain sign-in', async () => {
		assertionForSignIn.mockReturnValue({ assertion: true });
		resolver.resolveSignIn.mockResolvedValue({
			user: { getIdToken: async () => 'id-token-after-mfa' }
		});
		vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 200)));
		apiFetchWithSession.mockResolvedValue(jsonResponse({ ...session, memberships: [firstMembership] }));

		await reachChallenge();
		await testPage.getByLabelText('Authenticator app code').fill('123456');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(assertionForSignIn).toHaveBeenCalledWith('enrollment-1', '123456');
		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith(`/practices/${firstMembership.practiceId}`)
		);
	});

	// #606's own AC: fails as a sign-in failure, not an app error, and she
	// can retry the code without being sent back to re-enter her password.
	it('shows a wrong or expired code as a refusal she can retry in place', async () => {
		resolver.resolveSignIn.mockRejectedValue({ code: 'auth/invalid-verification-code' });

		await reachChallenge();
		await testPage.getByLabelText('Authenticator app code').fill('000000');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expectFieldError(
			'login-totp-code',
			'The code is not correct. Enter the 6-digit code from your authenticator app.'
		);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(testPage.getByLabelText('Password').elements()).toHaveLength(0);
	});
});

/*
 * #610: a browser holds exactly one DoulaCloud session, so signing in
 * here while the Client portal's session is live ends that one. The BFF
 * refuses the first exchange and says what continuing costs; the page
 * shows it and offers the press-through.
 */
describe('Staff login -- signing in over a live portal session (#610)', () => {
	const WARNING = 'Continuing signs you out of the client portal in this browser.';

	/*
	 * Signs in far enough for the exchange to be refused, and hands back
	 * the fetch mock so a test can count the presses.
	 *
	 * The mock stands in for the BFF rather than answering blindly: it
	 * refuses without `X-Confirmed` and mints with it, exactly as
	 * `session.CreateHandler` does. So "she lands" is only reachable if
	 * the page actually sent the confirmation, and no test has to reach
	 * into the mock's call arguments to prove it.
	 */
	async function reachWarning() {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		signInWithEmailAndPassword.mockResolvedValue({
			user: { getIdToken: () => Promise.resolve('id-token') }
		});
		const exchange = vi.fn(async (_url: string, init: RequestInit) =>
			(init.headers as Record<string, string>)['X-Confirmed'] === 'true'
				? jsonResponse({ ok: true })
				: jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED', message: WARNING }, 409)
		);
		vi.stubGlobal('fetch', exchange);

		await render(Page, {});
		await submitCredentials();

		await expect.element(testPage.getByText(WARNING)).toBeVisible();
		return exchange;
	}

	it('shows what continuing costs instead of signing her in', async () => {
		const exchange = await reachWarning();

		await expect
			.element(testPage.getByRole('button', { name: 'Continue and sign out' }))
			.toBeVisible();
		// Refused, not failed: the first press minted nothing, and nothing
		// went on to read a session that does not exist.
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(exchange).toHaveBeenCalledTimes(1);
	});

	it('sends the same exchange again, confirmed, when she presses through', async () => {
		const exchange = await reachWarning();
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({ ...session, memberships: [firstMembership] })
		);

		await testPage.getByRole('button', { name: 'Continue and sign out' }).click();

		// The stand-in BFF mints only for a confirmed exchange, so landing
		// here is itself the proof that the second press carried it.
		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith(`/practices/${firstMembership.practiceId}`)
		);
		expect(exchange).toHaveBeenCalledTimes(2);
	});

	it('moves focus to the warning, since the button she pressed unmounted with the form', async () => {
		await reachWarning();

		await expect
			.element(testPage.getByRole('heading', { name: 'Before you continue' }))
			.toHaveFocus();
	});

	it('keeps her portal session and sends her back to the form when she cancels', async () => {
		const exchange = await reachWarning();

		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Sign in' })).toBeVisible();
		expect(testPage.getByText(WARNING).elements()).toHaveLength(0);
		// Nothing further asked of the BFF, so the portal session stands.
		expect(exchange).toHaveBeenCalledTimes(1);
		expect(signOut).toHaveBeenCalled();
	});
});

/*
 * #757: `handleExpiredSession` (#lib/api.js) and the account screen's own
 * second-factor removal both land here with `sessionEnded=true`. The flag
 * is the only thing that separates that arrival from an ordinary visit,
 * so both directions are asserted -- a notice that rendered
 * unconditionally would tell a first-time visitor she was signed out of a
 * session she never had.
 *
 * The flag is the whole variable, so it is `setup`'s one parameter, and
 * the fixture's own ended-session variant is where its URL is written
 * rather than a second copy of that address in this file. At module scope
 * because it closes over nothing the describe owns.
 */
async function setupSessionEnded({ hasSessionEnded = true } = {}) {
	// Nothing is signed in on this screen in any of these -- the probe
	// answers the way it does for a visitor whose session just ended.
	apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
	if (hasSessionEnded) Object.assign(pageState, toPageState({ ...fixture, ...afterSessionEnded }));

	await render(Page, {});
}

const birthPlan = '/practices/practice-1/engagements/engagement-1/birth-plan';

function loginReturningTo(target: string): URL {
	const url = new URL(fixture.url);
	url.searchParams.set('returnTo', target);
	return url;
}

async function signInReturningTo(target: string) {
	pageState.url = loginReturningTo(target);
	apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
	signInWithEmailAndPassword.mockResolvedValue({ user: { getIdToken: async () => 'id-token' } });
	vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 200)));
	apiFetchWithSession.mockResolvedValue(jsonResponse({ ...session, memberships: [firstMembership] }));
	await setup();

	await submitCredentials();
}

describe('Staff login -- back to the address she opened (#2259)', () => {
	it('lands her on the address she opened signed out, not the Overview', async () => {
		await signInReturningTo(birthPlan);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(birthPlan));
		expect(goto).toHaveBeenCalledTimes(1);
	});

	it('sends a visitor already signed in there too, past the chooser', async () => {
		pageState.url = loginReturningTo(birthPlan);
		apiFetch.mockImplementation(toApiResponder(fixture));
		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(birthPlan));
		expect(testPage.getByRole('heading', { name: 'Choose a Practice' }).elements()).toHaveLength(0);
	});

	it('ignores an address on another site and lands her as usual', async () => {
		await signInReturningTo('//evil.example.com/practices');

		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith(`/practices/${firstMembership.practiceId}`)
		);
		expect(goto).toHaveBeenCalledTimes(1);
	});

	it('lands her as usual when no screen answers the address', async () => {
		goto.mockRejectedValueOnce(new Error('no route'));
		await signInReturningTo('/no-such-screen');

		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith(`/practices/${firstMembership.practiceId}`)
		);
		expect(goto).toHaveBeenCalledWith('/no-such-screen');
	});
});

describe('Staff login -- the session-ended notice (#757)', () => {
	const NOTICE = 'For your security, we signed you out. Sign in again to continue.';

	it('says why she is back here when the URL carries the flag', async () => {
		await setupSessionEnded();

		await expect.element(testPage.getByText(NOTICE)).toBeVisible();
	});

	it('leaves the form usable, rather than replacing it', async () => {
		await setupSessionEnded();

		await expect.element(testPage.getByLabelText('Email address')).toBeVisible();
		await expect.element(testPage.getByLabelText('Password')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Sign in' })).toBeVisible();
	});

	it('says nothing on an ordinary visit', async () => {
		await setupSessionEnded({ hasSessionEnded: false });

		await expect.element(testPage.getByRole('button', { name: 'Sign in' })).toBeVisible();
		expect(testPage.getByText(NOTICE).elements()).toHaveLength(0);
	});

	it('drops the notice once Identity Platform asks for the second factor', async () => {
		// By the challenge step the ended session is two steps back, and
		// the screen is asking her something else.
		signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/multi-factor-auth-required' });
		getMultiFactorResolver.mockReturnValue({ hints: [{ uid: 'enrollment-1' }] });

		await setupSessionEnded();
		await submitCredentials();

		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
		expect(testPage.getByText(NOTICE).elements()).toHaveLength(0);
	});
});

/*
 * #2434: the exchange answers with the Staff session, so the press lands
 * her without waiting on a second request.
 */
describe('Staff login -- the exchange carries the Staff session (#2434)', () => {
	it('lands her from the exchange alone, with no second session read', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
		signInWithEmailAndPassword.mockResolvedValue({ user: { getIdToken: async () => 'id-token' } });
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => jsonResponse({ ok: true, staff: { ...session, memberships: [firstMembership] } }))
		);

		await render(Page, {});
		await submitCredentials();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/practices/${firstMembership.practiceId}`));
		expect(apiFetchWithSession).not.toHaveBeenCalledWith('/api/staff/session');
	});
});

const SESSION_ENDED = 'For your security, we signed you out. Sign in again to continue.';

async function setupAfterSignOut({ hasSessionEnded = false } = {}) {
	apiFetch.mockResolvedValue(jsonResponse({ signedInAs: 'nobody' }));
	if (hasSessionEnded) Object.assign(pageState, toPageState({ ...fixture, ...afterSessionEnded }));
	await render(Page, {});
	goto.mockImplementationOnce(async () => arrival.arrived?.());
	await gotoWithOutcome(pageState.url.pathname, 'Signed out');
	return testPage.getByRole('status');
}

describe('Staff login -- after Sign out (#4110)', () => {
	it('says it in a focused status, with the form ready under it', async () => {
		const status = await setupAfterSignOut();

		await expect.element(status).toHaveTextContent('Signed out');
		await expect.element(status).toHaveFocus();
		await expect.element(testPage.getByLabelText('Email address')).toBeVisible();
	});

	it('shows it alone when the session had also ended by itself, and still after a refused submit', async () => {
		const status = await setupAfterSignOut({ hasSessionEnded: true });

		await expect.element(status).toHaveTextContent('Signed out');
		expect(testPage.getByText(SESSION_ENDED).elements()).toHaveLength(0);

		await testPage.getByRole('button', { name: 'Sign in' }).click();
		await expect.element(testPage.getByRole('link', { name: 'Enter your password' })).toBeVisible();
		await expect.element(testPage.getByText('Signed out')).not.toBeInTheDocument();
		expect(testPage.getByText(SESSION_ENDED).elements()).toHaveLength(0);
	});

	it('does not say it again when the person comes back to the page', async () => {
		const status = await setupAfterSignOut();
		await expect.element(status).toBeVisible();

		arrival.arrived?.();

		await expect.element(status).not.toBeInTheDocument();
	});
});
