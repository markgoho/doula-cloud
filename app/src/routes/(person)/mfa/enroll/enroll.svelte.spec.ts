import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { expectFieldError, fieldErrorOf } from '#lib/components/molecules/LabeledField.testing.js';
import Page from './+page.svelte';
import { toPageState } from '../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { takeArrival } from '#lib/outcome.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { resetAccountSession } from '../../session.svelte.js';
import { signInWithEmailAndPassword, signOut, generateSecret, assertionForEnrollment, multiFactor as multiFactorFunction } from '#testing/firebaseMock.js';

/*
 * TOTP enrollment (#606): step one re-authenticates and opens an
 * enrollment session, step two shows the QR code/secret and confirms the
 * code it produces. These specs fake the Firebase SDK surface entirely
 * -- `#lib/firebase.js`'s own doc comment is why: it needs a live
 * project or emulator this suite never runs against.
 */

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

function urlWith(returnTo?: string): URL {
	const url = new URL(fixture.url);
	if (returnTo) url.searchParams.set('returnTo', returnTo);
	return url;
}

const passwordId = 'mfa-enroll-password';
const codeId = 'mfa-enroll-code';

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

const getSession = vi.hoisted(() => vi.fn());
const enroll = vi.hoisted(() => vi.fn());
vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/firebase.js', () => import('#testing/firebaseMock.js'));

const toDataURL = vi.hoisted(() => vi.fn());
vi.mock('qrcode', () => ({ default: { toDataURL }, toDataURL }));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const globalFetch = vi.hoisted(() => vi.fn());
vi.stubGlobal('fetch', globalFetch);

const session = {
	memberships: [{ practiceId: 'practice-1', practiceName: 'Riverside Doulas', roles: ['owner'] }],
	lastPracticeId: undefined,
	staffId: 'staff-1',
	name: 'Anne-Marie Ochieng-Whitfield',
	email: 'anne-marie@example.test',
	workState: 'NY',
	workStateReportedAt: '2026-01-01T00:00:00Z',
	secondFactor: false
};

const totpSecret = {
	secretKey: 'JBSWY3DPEHPK3PXP',
	generateQrCodeUrl: vi.fn(() => 'otpauth://totp/Doula%20Cloud:anne-marie@example.test')
};

beforeEach(() => {
	for (const mock of [
		goto,
		apiFetchWithSession,
		globalFetch,
		signInWithEmailAndPassword,
		signOut,
		multiFactorFunction,
		getSession,
		enroll,
		generateSecret,
		assertionForEnrollment,
		toDataURL
	])
		mock.mockReset();

	resetAccountSession();
	pageState.url = urlWith();
	apiFetchWithSession.mockResolvedValue(jsonResponse(session));
	multiFactorFunction.mockReturnValue({ getSession, enroll });
	getSession.mockResolvedValue({});
	generateSecret.mockResolvedValue(totpSecret);
	assertionForEnrollment.mockReturnValue({ assertion: true });
	toDataURL.mockResolvedValue('data:image/png;base64,fake');
	signInWithEmailAndPassword.mockResolvedValue({
		user: { emailVerified: true, getIdToken: vi.fn().mockResolvedValue('id-token') }
	});
	signOut.mockResolvedValue(undefined);
	enroll.mockResolvedValue(undefined);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.stubGlobal('fetch', globalFetch);
});

async function goToSetupStep() {
	await render(Page, {});
	await testPage.getByLabelText('Password').fill('correct horse');
	await testPage.getByRole('button', { name: 'Continue' }).click();
	await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
}

async function confirmCode() {
	await testPage.getByLabelText('Authenticator app code').fill('123456');
	await testPage.getByRole('button', { name: 'Confirm and turn on' }).click();
}

// What the screen `goto` lands on would read while it renders.
function arrivalAtLanding(): () => string | undefined {
	let message: string | undefined;
	goto.mockImplementation(async () => {
		message = takeArrival();
	});
	return () => message;
}

function withMember(over: object): void {
	apiFetchWithSession.mockResolvedValue(jsonResponse({ ...session, ...over }));
}

async function setup() {
	await render(Page, {});
}

const cancel = () => testPage.getByRole('link', { name: 'Cancel' });

describe('TOTP enrollment -- the way out (#2592)', () => {
	it('goes to the screen she came from', async () => {
		pageState.url = urlWith('/practices/practice-1/settings#security-and-data');
		await setup();
		await expect.element(cancel()).toHaveAttribute('href', '/practices/practice-1/settings#security-and-data');
	});

	it('goes to the Staff home when no returnTo came with her', async () => {
		await setup();
		await expect.element(cancel()).toHaveAttribute('href', '/');
	});

	// jscpd:ignore-start -- the presses of one password step, in two specs that ask different things of it
	it('stays through a refusal on the page, on the verify step and on the QR code', async () => {
		pageState.url = urlWith('/practices/practice-1/settings');
		await render(Page, {});
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.element(testPage.getByText('There is a problem')).toBeVisible();
		await expect.element(cancel()).toHaveAttribute('href', '/practices/practice-1/settings');

		await testPage.getByLabelText('Password').fill('correct horse');
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
		await expect.element(cancel()).toHaveAttribute('href', '/practices/practice-1/settings');
	});
	// jscpd:ignore-end

	it('shows on the verify-your-email step', async () => {
		signInUnverified();
		await goToVerifyStep();
		await expect.element(cancel()).toHaveAttribute('href', '/');
	});
});

describe('TOTP enrollment -- step one, re-authenticating', () => {
	it('asks for the password again rather than assuming a live sign-in', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Password')).toBeVisible();
	});

	it('sends a visitor with no session at all to the login screen', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('no matching staff session', 404));

		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login'));
	});

	it('leaves a session that has ended to the way it is already going', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('Unauthorized', 401));

		await setup();
		await testPage.getByLabelText('Password').fill('correct horse');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Continue' })).toBeEnabled();
		expect(goto).not.toHaveBeenCalled();
	});

	it('sends a visitor whose session cannot be read to the login screen', async () => {
		apiFetchWithSession.mockRejectedValue(new TypeError('lost'));

		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login'));
	});

	it('refuses an empty submission without calling Identity Platform', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expectFieldError(passwordId, 'Enter your password');
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
	});

	it('reads the email from the session probe, not from a form field', async () => {
		await setup();
		await testPage.getByLabelText('Password').fill('correct horse');

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await vi.waitFor(() =>
			expect(signInWithEmailAndPassword).toHaveBeenCalledWith({}, session.email, 'correct horse')
		);
	});

	it('waits for a slow session probe and re-authenticates with its email (#2506)', async () => {
		const answerProbe = Promise.withResolvers<Response>();
		apiFetchWithSession.mockReturnValue(answerProbe.promise);
		await setup();
		await testPage.getByLabelText('Password').fill('correct horse');

		await testPage.getByRole('button', { name: 'Continue' }).click();
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
		answerProbe.resolve(jsonResponse(session));

		await vi.waitFor(() =>
			expect(signInWithEmailAndPassword).toHaveBeenCalledWith({}, session.email, 'correct horse')
		);
		expect(signInWithEmailAndPassword).toHaveBeenCalledTimes(1);
	});

	it('never re-authenticates when the session probe finds no session', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('no matching staff session', 404));
		await setup();
		await testPage.getByLabelText('Password').fill('correct horse');

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login'));
		await expect.element(testPage.getByRole('button', { name: 'Continue' })).toBeEnabled();
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
	});

	it('shows a wrong password as a step-up refusal', async () => {
		signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/wrong-password' });
		await setup();
		await testPage.getByLabelText('Password').fill('wrong');

		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(await fieldErrorOf(passwordId)).toBe("Password isn't correct");
	});
});

/*
 * #1504: a new Owner arrives here before the verification message signup
 * queued has reached her, and Identity Platform refuses a second factor for
 * an unverified address. Wherever she arrives from, she is told to verify
 * first and never shown a QR code step that cannot succeed.
 */
function signInUnverified() {
	const user = {
		emailVerified: false,
		reload: vi.fn().mockResolvedValue(undefined),
		getIdToken: vi.fn().mockResolvedValue('id-token')
	};
	signInWithEmailAndPassword.mockResolvedValue({ user });
	return user;
}

async function goToVerifyStep() {
	await render(Page, {});
	await testPage.getByLabelText('Password').fill('correct horse');
	await testPage.getByRole('button', { name: 'Continue' }).click();
	await expect.element(testPage.getByRole('heading', { name: 'Verify your email address first' })).toBeVisible();
}

describe('TOTP enrollment -- an email address not yet verified (#1504)', () => {
	it('says to verify first, to which address, and how to get a new link, before any enrollment call', async () => {
		signInUnverified();

		await goToVerifyStep();

		await expect.element(testPage.getByText(session.email, { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Send a new verification link' })).toBeVisible();
		expect(getSession).not.toHaveBeenCalled();
		expect(generateSecret).not.toHaveBeenCalled();
		expect(testPage.getByAltText(/QR code/).elements()).toHaveLength(0);
	});

	it('names the cause when Identity Platform refuses an address the sign-in showed as verified', async () => {
		generateSecret.mockRejectedValue({ code: 'auth/unverified-email' });

		await goToVerifyStep();

		await expect.element(testPage.getByText(`We sent a link to ${session.email}.`, { exact: false })).toBeVisible();
		expect(testPage.getByAltText(/QR code/).elements()).toHaveLength(0);
	});

	it('still reports any other refusal while opening the enrollment session', async () => {
		generateSecret.mockRejectedValue({ code: 'auth/network-request-failed' });
		await render(Page, {});
		await testPage.getByLabelText('Password').fill('correct horse');

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent("We couldn't reach the service. Check your connection and try again.");
	});

	it('stays on the step, with the reason, while the address is still not verified', async () => {
		signInUnverified();
		await goToVerifyStep();

		await testPage.getByRole('button', { name: 'I have verified my email address' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent("Your email address isn't verified yet.");
		expect(generateSecret).not.toHaveBeenCalled();
	});

	it('moves on to the QR code once the address is verified', async () => {
		const user = signInUnverified();
		await goToVerifyStep();
		user.reload.mockImplementation(async () => {
			user.emailVerified = true;
		});

		await testPage.getByRole('button', { name: 'I have verified my email address' }).click();

		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
		expect(user.getIdToken).toHaveBeenCalledWith(true);
	});

	it('sends a new verification link on request and says so', async () => {
		signInUnverified();
		await goToVerifyStep();
		apiFetchWithSession.mockResolvedValue(new Response(undefined, { status: 202 }));

		await testPage.getByRole('button', { name: 'Send a new verification link' }).click();

		await expect.element(testPage.getByText(`We've sent a new verification link to ${session.email}.`)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/verify-email/request', { method: 'POST' });
	});

	it('reports a refused request for a new link in the server’s words', async () => {
		signInUnverified();
		await goToVerifyStep();
		apiFetchWithSession.mockResolvedValue(jsonResponse('Too many requests. Try again later.', 429));

		await testPage.getByRole('button', { name: 'Send a new verification link' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('Too many requests');
	});
});

/*
 * #1510: no term of art goes unexplained, the phone that holds the app is a
 * path of its own, and the way back in after a lost phone is said before she
 * leaves.
 */
describe('TOTP enrollment -- the words (#1510)', () => {
	it('says what the second step is, which apps are free, and why the password is asked again', async () => {
		await setup();

		await expect.element(testPage.getByText('enter your password and then a code from your phone', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Google Authenticator and Microsoft Authenticator', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('We ask for your password again', { exact: false })).toBeVisible();
	});

	it('gives the phone that holds the app a link into it', async () => {
		await goToSetupStep();

		await expect
			.element(testPage.getByRole('link', { name: 'Add DoulaCloud to the app' }))
			.toHaveAttribute('href', 'otpauth://totp/Doula%20Cloud:anne-marie@example.test');
	});

	it('copies the key', async () => {
		const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
		await goToSetupStep();

		await testPage.getByRole('button', { name: 'Copy key' }).click();

		await expect.element(testPage.getByText('Key copied.')).toBeVisible();
		expect(writeText).toHaveBeenCalledWith(totpSecret.secretKey);
	});

	it('says how to copy the key by hand when the browser refuses', async () => {
		vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
		await goToSetupStep();

		await testPage.getByRole('button', { name: 'Copy key' }).click();

		await expect.element(testPage.getByText('Select the key and copy it.', { exact: false })).toBeVisible();
	});

	it('tells a sole Owner about recovery codes before the last press, and again on landing', async () => {
		withMember({ soleOwner: true });
		globalFetch.mockResolvedValue(jsonResponse({ ok: true }));
		await goToSetupStep();
		await expect.element(testPage.getByText('get your recovery codes from Your account', { exact: false })).toBeVisible();
		const arrived = arrivalAtLanding();

		await confirmCode();

		await vi.waitFor(() => expect(arrived()).toBe('Two-factor authentication is on. Next, get your recovery codes from Your account.'));
	});

	it.each([
		['owner', 'another Owner at your Practice'],
		['doula', 'an Owner or Admin at your Practice']
	])('tells a %s who can let them back in: %s', async (role, who) => {
		withMember({ memberships: [{ ...session.memberships[0], roles: [role] }] });
		await goToSetupStep();

		await expect.element(testPage.getByText(`${who} can let you back in.`, { exact: false })).toBeVisible();
	});

	it('names nobody when the account has no Practice', async () => {
		withMember({ memberships: [] });
		await goToSetupStep();

		expect(testPage.getByText('can let you back in', { exact: false }).elements()).toHaveLength(0);
	});
});

describe('TOTP enrollment -- step two, the QR code and secret', () => {
	it('opens an enrollment session and shows the QR code and secret as text', async () => {
		await goToSetupStep();

		await expect
			.element(testPage.getByAltText('QR code for setting up two-factor authentication in an authenticator app'))
			.toBeVisible();
		await expect.element(testPage.getByText(totpSecret.secretKey)).toBeVisible();
		expect(getSession).toHaveBeenCalled();
		expect(generateSecret).toHaveBeenCalled();
	});

	it('refuses an empty code without calling Identity Platform', async () => {
		await goToSetupStep();

		await testPage.getByRole('button', { name: 'Confirm and turn on' }).click();

		await expectFieldError(codeId, 'Enter the 6-digit code from your authenticator app');
		expect(enroll).not.toHaveBeenCalled();
	});

	it('shows a wrong code as a sign-in failure, not an app error', async () => {
		enroll.mockRejectedValue({ code: 'auth/invalid-verification-code' });
		await goToSetupStep();
		await testPage.getByLabelText('Authenticator app code').fill('000000');

		await testPage.getByRole('button', { name: 'Confirm and turn on' }).click();

		expect(await fieldErrorOf(codeId)).toBe(
			"The code isn't correct. Enter the 6-digit code from your authenticator app."
		);
	});

	it('force-refreshes the ID token before finishing enrollment', async () => {
		const getIdToken = vi.fn().mockResolvedValue('fresh-id-token');
		signInWithEmailAndPassword.mockResolvedValue({ user: { emailVerified: true, getIdToken } });
		globalFetch.mockResolvedValue(jsonResponse({ ok: true }));
		await goToSetupStep();

		await confirmCode();

		await vi.waitFor(() => expect(getIdToken).toHaveBeenCalledWith(true));
		expect(globalFetch).toHaveBeenCalledWith(
			'/api/staff/mfa',
			expect.objectContaining({
				method: 'POST',
				headers: { Authorization: 'Bearer fresh-id-token' }
			})
		);
	});

	it('signs out of the JS SDK and lands on / with no returnTo', async () => {
		globalFetch.mockResolvedValue(jsonResponse({ ok: true }));
		await goToSetupStep();
		const arrived = arrivalAtLanding();

		await confirmCode();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
		expect(signOut).toHaveBeenCalled();
		expect(arrived()).toBe('Two-factor authentication is on.');
	});

	it('lands on a same-origin returnTo once enrollment finishes', async () => {
		pageState.url = urlWith('/practices/practice-1');
		globalFetch.mockResolvedValue(jsonResponse({ ok: true }));
		await goToSetupStep();
		const arrived = arrivalAtLanding();

		await confirmCode();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1'));
		expect(arrived()).toBe('Two-factor authentication is on.');
	});

	// An open-redirect guard: a protocol-relative target is not a path on
	// this app, so it is treated as absent rather than followed.
	it.each(['//evil.example.com', String.raw`/\evil.example.com`])('ignores a returnTo that is not a same-origin path: %s', async (target) => {
		pageState.url = urlWith(target);
		globalFetch.mockResolvedValue(jsonResponse({ ok: true }));
		await goToSetupStep();

		await confirmCode();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
	});

	// SvelteKit 3's `goto` rejects a path no route answers (#1657). A stale
	// `returnTo` then lands on the root, not on a failure.
	it('lands on / when no route answers the returnTo', async () => {
		pageState.url = urlWith('/no-such-screen');
		goto.mockRejectedValueOnce(new Error('no route'));
		globalFetch.mockResolvedValue(jsonResponse({ ok: true }));
		await goToSetupStep();

		await confirmCode();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
		expect(goto).toHaveBeenCalledWith('/no-such-screen');
	});

	// Decision 4: the post-enrollment token turned out not to carry the
	// claim yet. Fallback plumbing, not a form refusal.
	it('routes to the ordinary sign-in flow when the fresh token still shows no second factor', async () => {
		globalFetch.mockResolvedValue(jsonResponse("That sign-in doesn't show two-factor authentication", 400));
		await goToSetupStep();

		await confirmCode();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login'));
		expect(signOut).toHaveBeenCalled();
		expect(testPage.getByText("That sign-in doesn't show two-factor authentication").elements()).toHaveLength(0);
	});

	it('shows an unexpected refusal as a service problem, and lets her retry in place', async () => {
		globalFetch.mockResolvedValue(jsonResponse('', 500));
		await goToSetupStep();

		await confirmCode();

		await expect
			.element(testPage.getByText('There is a problem with the service. Try again in a few minutes.'))
			.toBeVisible();
		expect(goto).not.toHaveBeenCalledWith('/login');
	});
});

describe('TOTP enrollment -- leaving the JS SDK signed out (#167)', () => {
	it('signs out of the JS SDK when the screen is left mid-flow', async () => {
		const { unmount } = await render(Page, {});

		await unmount();

		expect(signOut).toHaveBeenCalled();
	});
});

/*
 * #816: finishing enrollment over a live portal session ends that session,
 * so the BFF refuses the first finish and says what continuing costs. The
 * form unmounts with the button she pressed, so the warning's heading takes
 * focus (#2018 moved it onto the `Heading` atom).
 */
describe('TOTP enrollment -- finishing over a live portal session (#816)', () => {
	async function goToWarning() {
		globalFetch.mockResolvedValueOnce(
			jsonResponse(
				{
					code: 'SESSION_EVICTION_UNCONFIRMED',
					message: 'Continuing signs you out of the client portal in this browser.'
				},
				409
			)
		);
		await goToSetupStep();
		await confirmCode();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Before you continue' })).toBeVisible();
	}

	it('moves focus to the warning, since the button she pressed unmounted with the form', async () => {
		await goToWarning();

		await expect
			.element(testPage.getByRole('heading', { level: 2, name: 'Before you continue' }))
			.toHaveFocus();
	});

	it('sends the same finish again, confirmed, and lands', async () => {
		await goToWarning();
		globalFetch.mockResolvedValueOnce(jsonResponse({ ok: true }));

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
		expect(globalFetch).toHaveBeenLastCalledWith(
			'/api/staff/mfa',
			expect.objectContaining({ headers: { Authorization: 'Bearer id-token', 'X-Confirmed': 'true' } })
		);
		expect(signOut).toHaveBeenCalled();
	});

	it('goes back to the code with the reason when the confirmed finish is refused', async () => {
		await goToWarning();
		globalFetch.mockResolvedValueOnce(jsonResponse('', 500));

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect
			.element(testPage.getByText('There is a problem with the service. Try again in a few minutes.'))
			.toBeVisible();
		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('goes back to the code, with nothing sent, when she backs out', async () => {
		await goToWarning();

		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
		expect(globalFetch).toHaveBeenCalledOnce();
	});
});
