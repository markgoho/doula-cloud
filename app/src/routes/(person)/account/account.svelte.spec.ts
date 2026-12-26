import { defined } from '#testing/defined.js';
import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { workStateReportedOn } from '#lib/workStates.js';
import { inReaderZone } from '#lib/testZone.js';
import { jsonResponse as buildResponse } from '#lib/testResponse.js';
import { expectFieldError, fieldErrorOf } from '#lib/components/molecules/LabeledField.testing.js';
import { DELETE_LOGIN } from '#lib/loginDeletion.js';
import type { SignOutOutcome } from '#lib/signOut.js';
import { billsMedicaid, toApiResponder, toPageState, toSweptFixtures } from '../../routeFixture.js';
import Page from './+page.svelte';
import { resetAccountSession } from '../session.svelte.js';
import { fixture, session, soleOwnerSession } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { signInWithEmailAndPassword, signOut, getMultiFactorResolver, assertionForSignIn, multiFactor, TotpMultiFactorGenerator } from '#testing/firebaseMock.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { installPushDevice, removePushDevice } from '#testing/pushDevice.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

/*
 * #606's removal flow, faking the Firebase SDK surface the same way
 * `mfa/enroll`'s and the login screen's own specs do -- it needs a live
 * project or emulator this suite never runs against.
 */
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/firebase.js', () => import('#testing/firebaseMock.js'));

const signOutTo = vi.hoisted(() => vi.fn<() => Promise<SignOutOutcome>>());
vi.mock('#lib/signOutTo.js', () => ({ signOutTo }));

const globalFetch = vi.hoisted(() => vi.fn());

function jsonResponse(body: unknown): Response {
	return buildResponse(body);
}

function refusal(status: number, message: string): Response {
	return buildResponse(message, status);
}

interface MockOptions {
	sessionResponse?: Response;
	identityResponse?: Response | Error;
	resendResponse?: Response;
	resendThrows?: boolean;
}

function mockApi({
	sessionResponse = jsonResponse(session),
	identityResponse = jsonResponse({ email: session.email, firstName: '', lastName: '', emailVerified: true }),
	resendResponse = new Response(undefined, { status: 202 }),
	resendThrows = false
}: MockOptions = {}) {
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path === '/api/staff/verify-email/request') {
			if (resendThrows) return Promise.reject(new Error('The network dropped'));
			return Promise.resolve(resendResponse);
		}
		if (path === '/api/staff/identity')
			return identityResponse instanceof Error ? Promise.reject(identityResponse) : Promise.resolve(identityResponse);
		return Promise.resolve(sessionResponse);
	});
}

const unverified = () => jsonResponse({ email: session.email, firstName: '', lastName: '', emailVerified: false });

beforeEach(() => {
	apiFetchWithSession.mockReset();
	// loadAccountSession() memoizes its in-flight request at module scope
	// (#474), so a fresh test needs a clean slate rather than replaying the
	// previous test's fetch.
	resetAccountSession();

	for (const mock of [goto, signInWithEmailAndPassword, signOut, getMultiFactorResolver, assertionForSignIn, globalFetch])
		mock.mockReset();
	vi.stubGlobal('fetch', globalFetch);
	signOut.mockResolvedValue(undefined);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const resendButton = () => testPage.getByRole('button', { name: 'Send a new link' });

async function setup(options: MockOptions = {}) {
	mockApi(options);
	await render(Page, {});
}

const notifications = () => testPage.getByRole('group', { name: 'Notifications on this device' });
const turnOn = () => notifications().getByRole('radio', { name: 'On' });
const turnOff = () => notifications().getByRole('radio', { name: 'Off' });
const paths = () => apiFetchWithSession.mock.calls.map(([path]) => path);

describe('notifications on this device', () => {
	afterEach(removePushDevice);

	it('asks the browser on the press and not before', async () => {
		const notification = installPushDevice({ permission: 'default' });
		await setup();

		await expect.element(testPage.getByText('Your browser asks you to allow them.')).toBeVisible();
		await expect.element(turnOff()).toBeChecked();
		expect(notification.requestPermission).not.toHaveBeenCalled();

		await turnOn().click();

		await expect.element(testPage.getByText('Your browser asks you to allow them.')).not.toBeInTheDocument();
		await expect.element(turnOn()).toBeChecked();
		expect(notification.requestPermission).toHaveBeenCalledOnce();
		expect(paths()).toContain('/api/practices/practice-1/push-subscriptions');
	});

	it('turns off and on again from the keyboard', async () => {
		installPushDevice();
		await setup();
		await expect.element(turnOn()).toBeChecked();

		(turnOn().element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');

		await vi.waitFor(() => expect(paths()).toContain('/api/practices/practice-1/push-subscriptions/unregister'));
		await expect.element(turnOff()).toBeChecked();
		await expect.element(turnOff()).toHaveFocus();
		await expect.element(turnOff()).not.toHaveAttribute('aria-disabled');

		await userEvent.keyboard('{ArrowLeft}');
		await expect.element(turnOn()).toBeChecked();
	});

	it('says how to allow them where the browser has blocked them, with no control', async () => {
		installPushDevice({ permission: 'denied' });
		await setup();

		await expect.element(testPage.getByText('Blocked by your browser')).toBeVisible();
		await expect.element(testPage.getByText("Allow notifications for this site in your browser's settings, then reload.")).toBeVisible();
		await expect.element(turnOn()).not.toBeInTheDocument();
	});

	it('moves to what happened where the press is answered with a block', async () => {
		installPushDevice({ permission: 'default', answer: 'denied' });
		await setup();

		await turnOn().click();

		await expect.element(testPage.getByRole('alert').filter({ hasText: 'Your browser blocked notifications' })).toHaveFocus();
	});

	it('leaves the question open where the prompt is dismissed', async () => {
		installPushDevice({ permission: 'default', answer: 'default' });
		await setup();

		await turnOn().click();

		await expect.element(turnOff()).toBeChecked();
		await expect.element(testPage.getByText('Your browser asks you to allow them.')).toBeVisible();
	});

	it.each([
		['on', "didn't turn off", turnOff],
		['off', "didn't turn on", turnOn]
	])('says so where a device that is %s %s', async (state, words, control) => {
		installPushDevice();
		mockApi();
		const answered = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
			path.includes('push-subscriptions') && (state === 'off' || path.endsWith('/unregister'))
				? Promise.resolve(refusal(500, 'no'))
				: answered(path, init)
		);
		await render(Page, {});

		await control().click();

		await expect.element(testPage.getByText(`Notifications ${words}. Try again.`)).toBeVisible();
		await expect.element(control()).not.toBeChecked();
	});

	it('draws no row for a person who works at no Practice', async () => {
		installPushDevice();
		await setup({ sessionResponse: jsonResponse({ ...session, memberships: [] }) });

		await expect.element(testPage.getByText('New York')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'This device' })).not.toBeInTheDocument();
	});

	it('registers through the Practice last used', async () => {
		installPushDevice();
		const [first] = session.memberships;
		await setup({
			sessionResponse: jsonResponse({ ...session, memberships: [first, { ...first, practiceId: 'practice-2' }], lastPracticeId: 'practice-2' })
		});

		await expect.element(turnOn()).toBeChecked();
		expect(paths()).toContain('/api/practices/practice-2/push-subscriptions');
	});
});

const change = (what: string, label = 'Change') => {
	const row = testPage.getByRole('button', { name: label, exact: true }).elements().find((button) => {
		const described = button.getAttribute('aria-describedby');
		return described !== null && document.querySelector(`#${CSS.escape(described)}`)?.textContent === what;
	});
	return testPage.elementLocator(defined(row));
};

/*
 * The page is the facts about the person, and each row says how it changes.
 * It asks no question itself: a press opens the one form that changes it.
 */
describe('the account summary', () => {
	// A person's own account reads dates in their own zone; the spec names it rather than trusting the runner's.
	inReaderZone('America/New_York');

	it('shows who you are, where you work and since when, how you sign in and what an insurer asks for', async () => {
		await setup({ sessionResponse: jsonResponse({ ...session, emailChangedAt: '2026-12-25T15:00:00Z' }) });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible();
		for (const fact of [
			`${session.firstName} ${session.lastName}`,
			'(585) 555-0142',
			'New York',
			`Last confirmed ${workStateReportedOn(session.workStateReportedAt, 'America/New_York')}`,
			session.email,
			'Changed Dec 25, 2026',
			session.npi,
			session.certification
		])
			await expect.element(testPage.getByText(fact).first()).toBeVisible();
		expect(testPage.getByRole('textbox').elements()).toHaveLength(0);
	});

	it.each([
		['name', 'Your name'],
		['phone number', 'Your phone number'],
		['email address', 'Your email address'],
		['where you work', 'Where you work'],
		['NPI', 'NPI and certification'],
		['certification', 'NPI and certification']
	])('opens what changes the %s over the page, and Cancel and Escape close it', async (what, heading) => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		const button = change(what);
		const dialog = testPage.getByRole('dialog', { name: heading });

		await button.click();
		await expect.element(dialog.getByRole('heading', { name: heading })).toBeVisible();
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(button).toHaveFocus();

		await button.click();
		await expect.element(dialog).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('shows the new name and says "Saved" on its row, until the next press', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		await change('name').click();
		await testPage.getByLabelText('First name').fill('Mary Anne');
		apiFetchWithSession.mockResolvedValue(jsonResponse({ firstName: 'Mary Anne', lastName: 'Smith' }));

		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('Mary Anne Smith')).toBeVisible();
		await expect.element(testPage.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
		await expect.element(testPage.getByRole('dialog')).not.toBeInTheDocument();

		await change('phone number').click();
		await expect.element(testPage.getByText('Saved', { exact: true })).not.toBeInTheDocument();
	});

	it('offers to add what is not given yet, with nothing else on the row', async () => {
		await setup({
			sessionResponse: jsonResponse({ ...session, npi: '', certification: '', phone: '', workState: '', workStateReportedAt: '' })
		});
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();

		for (const what of ['NPI', 'certification', 'phone number', 'where you work']) {
			const button = change(what, 'Add').element();
			const value = defined(button.closest('.row')?.querySelector('.value'));
			expect(getComputedStyle(value).display).toBe('none');
		}
		expect(testPage.getByText(/Last confirmed/).elements()).toHaveLength(0);
	});

	it('names each Practice and what they are there, and offers to set up another (#4864)', async () => {
		await setup({
			sessionResponse: jsonResponse({
				...session,
				memberships: [{ ...session.memberships[0], roles: ['doula'], employmentType: 'contractor' }]
			})
		});

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Practices' })).toBeVisible();
		await expect.element(testPage.getByText('Riverside Doula Collective')).toBeVisible();
		await expect.element(testPage.getByText('Doula, contractor')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Set up another Practice' })).toHaveAttribute('href', '/signup');
	});

	it('links a doula to Program enrollments at each Practice where they work as one (#3468)', async () => {
		await setup({
			sessionResponse: jsonResponse({
				...session,
				memberships: [{ ...session.memberships[0], roles: ['owner', 'doula'], flags: ['medicaid-billing'] }]
			})
		});

		await expect.element(testPage.getByText('Program enrollments')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Riverside Doula Collective' }))
			.toHaveAttribute('href', '/practices/practice-1/staff/staff-1/program-enrollments');
	});

	it.each([
		['a doula at a Practice with Medicaid billing off (#4608)', { roles: ['doula'] }],
		['someone who is not a doula', { roles: ['owner'], flags: ['medicaid-billing'] }]
	])('offers no Program enrollments to %s', async (_who, membership) => {
		await setup({ sessionResponse: jsonResponse({ ...session, memberships: [{ ...session.memberships[0], ...membership }] }) });

		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		expect(testPage.getByText('Program enrollments').elements()).toHaveLength(0);
	});

	// The nav is the way back (ADR-0077), except for a person who has none.
	it('goes back to the chooser only for a person in several Practices with none chosen', async () => {
		const memberships = [{ ...session.memberships[0], practiceId: 'practice-2' }, ...session.memberships];
		await setup({ sessionResponse: jsonResponse({ ...session, memberships, lastPracticeId: undefined }) });

		await expect.element(testPage.getByRole('link', { name: 'Back to your practices' })).toHaveAttribute('href', '/');
	});

	it('offers no way back beside a nav', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		expect(testPage.getByRole('link', { name: /^Back/ }).elements()).toHaveLength(0);
	});
});

describe('an email address that is not verified (#613)', () => {
	it('says so, and sends a new link on request', async () => {
		await setup({ identityResponse: unverified() });
		await expect.element(testPage.getByText('Not verified')).toBeVisible();

		await resendButton().click();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/verify-email/request', { method: 'POST' });
		await expect.element(testPage.getByRole('status').filter({ hasText: 'Link sent' })).toBeVisible();
	});

	it.each([
		['one that is verified', undefined],
		['one the service did not answer for', refusal(500, 'no')],
		['one the network dropped', new Error('The network dropped')]
	])('says nothing about %s', async (_what, identityResponse) => {
		await setup({ identityResponse });

		await vi.waitFor(() => expect(paths()).toContain('/api/staff/identity'));
		await expect.element(testPage.getByText(session.email)).toBeVisible();
		await expect.element(testPage.getByText('Not verified')).not.toBeInTheDocument();
		await expect.element(resendButton()).not.toBeInTheDocument();
	});

	it("shows the service's own words when the link is refused", async () => {
		await setup({ identityResponse: unverified(), resendResponse: refusal(429, 'too many requests -- try again later') });

		await resendButton().click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('too many requests -- try again later');
	});

	it('owns a link request that never reached the service', async () => {
		await setup({ identityResponse: unverified(), resendThrows: true });

		await resendButton().click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('There is a problem with the service. Try again in a few minutes.');
	});

	it('is what a changed address becomes, with the link on its way', async () => {
		signInWithEmailAndPassword.mockResolvedValue({ user: { getIdToken: async () => 'fresh-id-token' } });
		globalFetch.mockResolvedValue(new Response(undefined, { status: 204 }));
		await setup();
		await expect.element(testPage.getByText(session.email)).toBeVisible();

		await change('email address').click();
		await testPage.getByLabelText('New email address').fill('maya@example.test');
		await testPage.getByLabelText('Password').fill('correct horse');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('maya@example.test')).toBeVisible();
		await expect.element(testPage.getByText('Not verified')).toBeVisible();
		await expect.element(testPage.getByText(/^Changed /)).toBeVisible();
		await expect.element(testPage.getByRole('status').filter({ hasText: 'Link sent' })).toBeVisible();
	});
});

describe('when the account screen cannot do its job', () => {
	// A verified identity with no staff row behind it. Signed in, but
	// nobody here yet -- so there is nothing to change and no row to offer.
	it('says so, and offers nothing to change, when there is no Staff account', async () => {
		await setup({ sessionResponse: refusal(404, 'No account at a Practice matches this sign-in') });

		await expect
			.element(testPage.getByRole('alert'))
			.toHaveTextContent('No account at a Practice matches this sign-in');
		expect(testPage.getByRole('button', { name: 'Change' }).elements()).toHaveLength(0);
	});
});

/*
 * #606: whether a second factor is enrolled, and the two ways off this
 * screen -- voluntary enrollment when it is off, removal when it is on.
 * `secondFactor` is read as the session-carried fact it is (see
 * SessionInfo's own doc comment), so these tests set it on the session
 * response rather than modeling a fresh enrollment check.
 */
describe('setting up two-factor authentication (#606)', () => {
	it('opens the steps in a drawer, and the row then says it is on', async () => {
		const user = { emailVerified: true, getIdToken: async () => 'fresh-id-token' };
		signInWithEmailAndPassword.mockResolvedValue({ user });
		multiFactor.mockReturnValue({ getSession: async () => ({}), enroll: async () => {} });
		TotpMultiFactorGenerator.generateSecret.mockResolvedValue({ secretKey: 'JBSWY3DP', generateQrCodeUrl: () => 'otpauth://totp/x' });
		globalFetch.mockResolvedValue(new Response(undefined, { status: 204 }));
		await setup({ sessionResponse: jsonResponse({ ...session, soleOwner: true }) });
		await expect.element(recoveryCodesRow()).not.toBeInTheDocument();

		await change('two-factor authentication', 'Set up').click();
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.element(testPage.getByRole('link', { name: 'Enter your password' })).toBeVisible();
		await testPage.getByLabelText('Password').fill('correct horse');
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await testPage.getByLabelText('Authenticator app code').fill('123456');
		await testPage.getByRole('button', { name: 'Confirm and turn on' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
		await expect.element(change('two-factor authentication', 'Turn off')).toBeVisible();
		await expect.element(recoveryCodesRow()).toBeVisible();
	});

	it('closes on Cancel, with nothing set up', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();

		await change('two-factor authentication', 'Set up').click();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('dialog')).not.toBeInTheDocument();
	});
});

/*
 * #606's own AC: removing a second factor ends every live session for the
 * identity. `DELETE /api/staff/mfa` reads both a fresh Bearer ID token
 * (api/internal/staffauth/reauth.go's RequireRecentAuth) and the
 * `__session` cookie already on the request (authn.Begin) -- so the step-up
 * always re-authenticates, and Identity Platform itself challenges the
 * second factor on that reauth, since one is already enrolled.
 */
describe('turning two-factor authentication off (#606)', () => {
	const resolver = { hints: [{ uid: 'enrollment-1' }], resolveSignIn: vi.fn() };

	interface SetupOptions {
		deleteResponse?: Response;
	}

	async function setupRemoval({ deleteResponse = new Response(undefined, { status: 204 }) }: SetupOptions = {}) {
		mockApi({ sessionResponse: jsonResponse({ ...session, secondFactor: true }) });
		globalFetch.mockResolvedValue(deleteResponse);
		await render(Page, {});
		await testPage.getByRole('button', { name: 'Turn off' }).click();
		await expect.element(testPage.getByLabelText('Password')).toBeVisible();
	}

	async function reachCodeStep() {
		signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/multi-factor-auth-required' });
		getMultiFactorResolver.mockReturnValue(resolver);
		// jscpd:ignore-start -- a spec shape that repeats across specs; this change only awaits its render
		await setupRemoval();
		await testPage.getByLabelText('Password').fill('correct horse');
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
	}

	beforeEach(() => {
		resolver.resolveSignIn.mockReset();
		// jscpd:ignore-end
	});

	it('refuses an empty password without calling Identity Platform', async () => {
		await setupRemoval();

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expectFieldError('account-mfa-password', 'Enter your password');
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
	});

	it('shows a wrong password as a step-up refusal', async () => {
		signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/wrong-password' });
		await setupRemoval();

		await testPage.getByLabelText('Password').fill('wrong');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(await fieldErrorOf('account-mfa-password')).toBe("Password isn't correct");
	});

	it('closes on Cancel, with it still on', async () => {
		await setupRemoval();

		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByText('On', { exact: true })).toBeVisible();
		expect(testPage.getByLabelText('Password').elements()).toHaveLength(0);
	});

	it('challenges for a code, since the identity already holds one enrolled', async () => {
		await reachCodeStep();

		expect(testPage.getByLabelText('Password').elements()).toHaveLength(0);
	});

	it('refuses an empty code without resolving sign-in', async () => {
		await reachCodeStep();

		await testPage.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();

		await expectFieldError('account-mfa-code', 'Enter the 6-digit code from your authenticator app');
		expect(resolver.resolveSignIn).not.toHaveBeenCalled();
	});

	it('shows a wrong or expired code as a refusal she can retry', async () => {
		resolver.resolveSignIn.mockRejectedValue({ code: 'auth/invalid-verification-code' });
		await reachCodeStep();

		await testPage.getByLabelText('Authenticator app code').fill('000000');
		await testPage.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();

		expect(await fieldErrorOf('account-mfa-code')).toBe(
			"The code isn't correct. Enter the 6-digit code from your authenticator app."
		);
	});

	it('sends the fresh ID token as a Bearer credential alongside the session cookie, and ends every session on success', async () => {
		assertionForSignIn.mockReturnValue({ assertion: true });
		resolver.resolveSignIn.mockResolvedValue({
			user: { getIdToken: async () => 'fresh-id-token' }
		});
		await reachCodeStep();

		await testPage.getByLabelText('Authenticator app code').fill('123456');
		await testPage.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();

		expect(assertionForSignIn).toHaveBeenCalledWith('enrollment-1', '123456');
		await vi.waitFor(() =>
			expect(globalFetch).toHaveBeenCalledWith('/api/staff/mfa', {
				method: 'DELETE',
				credentials: 'include',
				headers: { Authorization: 'Bearer fresh-id-token' }
			})
		);
		expect(signOut).toHaveBeenCalled();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login?sessionEnded=true'));
	});

	// Identity Platform's reauth resolves directly whenever it does not
	// challenge for the second factor -- the general shape `handleMfaCodeSubmit`
	// also uses, exercised here since it is the branch that can reach
	// `finishMfaRemoval` without a code step first.
	it('shows a DELETE refusal as a service failure and sends her back to the step-up', async () => {
		signInWithEmailAndPassword.mockResolvedValue({
			user: { getIdToken: async () => 'fresh-id-token' }
		});
		await setupRemoval({ deleteResponse: refusal(500, '') });

		await testPage.getByLabelText('Password').fill('correct horse');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect
			.element(testPage.getByRole('alert'))
			.toHaveTextContent('There is a problem with the service. Try again in a few minutes.');
		await expect.element(testPage.getByLabelText('Password')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});
});

// Both the section's own button and the ConfirmDialog's confirm button
// carry this label on purpose -- ConfirmDialog names the act rather than
// saying "OK" -- so `.first()` is the one that opens and `.last()` the
// one that commits.
const deleteButton = () => testPage.getByRole('button', { name: 'Delete your account' });

async function setupDeleteLogin(outcome: SignOutOutcome) {
	signOutTo.mockReset();
	signOutTo.mockResolvedValue(outcome);
	await setup();
}

describe('deleting your own login', () => {
	it('is last, in the Danger Zone, and says what goes and what stays before the act', async () => {
		await setupDeleteLogin({ ok: true });
		await expect.element(testPage.getByRole('heading', { level: 2 }).last()).toHaveTextContent('Danger Zone');

		await deleteButton().click();

		const dialog = testPage.getByRole('dialog');
		await expect.element(dialog.getByText(/signed out everywhere and leave every Practice you work at/)).toBeVisible();
		await expect.element(dialog.getByText(/stay with those Practices\. Superbills already issued keep your name\./)).toBeVisible();
	});

	it('names Claims too where a Practice has Medicaid billing on', async () => {
		signOutTo.mockReset();
		await setup({
			sessionResponse: jsonResponse({ ...session, memberships: session.memberships.map((membership) => ({ ...membership, ...billsMedicaid })) })
		});

		await deleteButton().click();

		await expect.element(testPage.getByText(/Claims already sent to a payer and Superbills already issued keep your name\./)).toBeVisible();
	});

	it('deletes only after the confirmation, through the one sign-out, to the sign-in screen', async () => {
		await setupDeleteLogin({ ok: true });

		await deleteButton().first().click();
		// The dialog's own confirm button carries the same label, so the act
		// is the second one -- pressing the first has sent nothing yet.
		expect(signOutTo).not.toHaveBeenCalled();

		await deleteButton().last().click();
		expect(signOutTo).toHaveBeenCalledWith('/(signed-out)/login', { act: DELETE_LOGIN });
		// #167's shared-device rule: no client-side Identity Platform session
		// is left behind in this tab.
		expect(signOut).toHaveBeenCalled();
	});

	it('shows the last-Owner refusal with the practices in the way named, and stays put', async () => {
		await setupDeleteLogin({
			ok: false,
			message:
				"You're the only Owner of Riverside Doula Collective. Make someone else an Owner, or delete the Practice, before you delete your account."
		});

		await deleteButton().first().click();
		await deleteButton().last().click();

		// #804: the dialog stays open on a rejected onConfirm and renders
		// this inside itself, so the named Practices are in front of her
		// rather than behind its backdrop.
		const dialog = testPage.getByRole('dialog');
		await expect.element(dialog).toBeVisible();
		await expect.element(dialog.getByText(/only Owner of Riverside Doula Collective/)).toBeVisible();
		await expect.element(dialog.getByText(/signed out everywhere/)).not.toBeInTheDocument();
		expect(signOut).not.toHaveBeenCalled();

		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await deleteButton().first().click();

		await expect.element(dialog.getByText(/signed out everywhere/)).toBeVisible();
		await expect.element(dialog.getByText(/only Owner of Riverside Doula Collective/)).not.toBeInTheDocument();
	});
});

/*
 * #615's saved recovery codes, offered here and nowhere else (#694).
 *
 * The thing worth stating once, because the screen's whole shape follows
 * from it: there is no "show me the set I already have". Every set is
 * minted with its plaintext discarded except the one this button asks
 * for, so being shown them and rotating them are one act -- which is why
 * a confirmation stands between the offer and the codes.
 */
const CODES = ['AAAA1111BBBB2222', 'CCCC3333DDDD4444'];

// Press through the offer and its confirmation to the codes themselves.
async function revealSavedCodes() {
	await testPage.getByRole('button', { name: 'Get a new set' }).click();
	await testPage.getByRole('button', { name: 'Show a new set' }).click();
}

const recoveryCodesRow = () => testPage.getByRole('term').filter({ hasText: 'Recovery codes' });

function expectNoCodes() {
	expect(testPage.getByRole('button', { name: 'Get a new set' }).elements()).toHaveLength(0);
	expect(recoveryCodesRow().elements()).toHaveLength(0);
}

describe('recovery codes for a sole Owner (#615)', () => {

	interface CodesSetupOptions {
		soleOwner?: boolean;
		rotateResponse?: Response;
	}

	/*
	 * The session is the fixture's own sole-Owner variant (#596), not a
	 * second one written here: that variant is what the continuum sweep
	 * mounts, so this spec and the sweep describe one screen. `soleOwner:
	 * false` is the departure, written as a spread.
	 */
	async function setupCodes({ soleOwner = true, rotateResponse = jsonResponse({ codes: CODES }) }: CodesSetupOptions = {}) {
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (path === '/api/staff/mfa-recovery/saved-codes/rotate' && init?.method === 'POST') {
				return Promise.resolve(rotateResponse);
			}
			return Promise.resolve(jsonResponse({ ...soleOwnerSession, soleOwner }));
		});
		await render(Page, {});
	}

	// The AC's last clause, and the one a screen gets wrong by omission:
	// somebody who holds no saved codes must not be shown a section
	// implying she does. The two-factor line is asserted on its own
	// distinctive clause rather than on "Turned on.", which is a prefix of
	// nothing here but is one keystroke away from matching "Not turned
	// on." if this session's `secondFactor` ever drifts.
	it('offers nothing at all to a Staff member who is not a sole Owner', async () => {
		await setupCodes({ soleOwner: false });

		await expect.element(testPage.getByText('On', { exact: true })).toBeVisible();
		expectNoCodes();
	});

	// #1531: a sole Owner with no second factor has nothing for a code to
	// recover, and the BFF mints none for her.
	it('offers nothing to a sole Owner with no second factor', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ ...soleOwnerSession, secondFactor: false }));
		await render(Page, {});

		await expect.element(testPage.getByRole('heading', { name: 'Your account', exact: true })).toBeVisible();
		expectNoCodes();
	});

	it('says what pressing it costs before it mints anything', async () => {
		await setupCodes();

		await testPage.getByRole('button', { name: 'Get a new set' }).click();

		await expect
			.element(testPage.getByText('Showing a new set replaces the one you have.', { exact: false }))
			.toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(
			'/api/staff/mfa-recovery/saved-codes/rotate',
			expect.anything()
		);
	});

	it('shows every code once, with the warning that this is the only time', async () => {
		await setupCodes();

		await revealSavedCodes();

		for (const code of CODES) {
			await expect.element(testPage.getByText(code)).toBeVisible();
		}
		await expect
			.element(testPage.getByText('Write these down now.', { exact: false }))
			.toBeVisible();
	});

	// The half that works on a phone, where writing ten opaque strings
	// down by hand is not a real option.
	it('offers them as a file to keep', async () => {
		await setupCodes();

		await revealSavedCodes();

		await expect
			.element(testPage.getByRole('button', { name: 'Download these codes' }))
			.toBeVisible();
	});

	it("shows the BFF's own refusal when she is no longer a sole Owner", async () => {
		await setupCodes({
			rotateResponse: refusal(403, "Saved recovery codes are only for a Practice's only Owner")
		});

		await revealSavedCodes();

		await expect
			.element(testPage.getByText("Saved recovery codes are only for a Practice's only Owner"))
			.toBeVisible();
	});

	it('closes on Cancel and on Done', async () => {
		await setupCodes();
		await testPage.getByRole('button', { name: 'Get a new set' }).click();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(testPage.getByRole('dialog')).not.toBeInTheDocument();

		await revealSavedCodes();
		await testPage.getByRole('button', { name: 'Done' }).click();
		await expect.element(testPage.getByRole('dialog')).not.toBeInTheDocument();
		await expect.element(testPage.getByText(CODES[0]!)).not.toBeInTheDocument();
	});
});

/*
 * #2050: the sweep and the drag surface mount the base screen, then the
 * second-factor variant, in one module, with no spec `beforeEach` between
 * them. The memoized session read kept the first mount's answer, so the
 * variant drew the base screen; the fixture's `beforeMount` is what makes
 * each mount ask its own `respond`.
 */
describe('the account fixture, as the sweep mounts it', () => {
	it('draws the Recovery codes section on the second-factor variant mounted after the base', async () => {
		const swept = toSweptFixtures(fixture);
		const base = defined(swept[0]);
		const withSecondFactor = defined(swept[1]);
		for (const subject of [base, withSecondFactor]) {
			subject.beforeMount?.();
			apiFetchWithSession.mockImplementation(toApiResponder(subject));
			const { unmount } = await render(Page, {});
			await expect.element(testPage.getByRole('heading', { level: 1, name: subject.readyText })).toBeVisible();
			if (subject === base) await unmount();
		}

		await expect.element(recoveryCodesRow()).toBeVisible();
	});
});

/*
 * #3671: her picture, which is hers and not a Practice's. The account's own
 * read says whether there is one; the circle and the words beside it follow.
 */
const chooseFile = (name: string) => {
	const input = document.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error('no file input');
	const transfer = new DataTransfer();
	transfer.items.add(new File(['not a picture'], name, { type: 'image/png' }));
	input.files = transfer.files;
	input.dispatchEvent(new Event('change', { bubbles: true }));
};

async function setupPicture({
	hasPicture = false,
	put = jsonResponse({ pictureVersion: 'v2' }),
	remove = new Response(undefined, { status: 204 })
} = {}) {
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path === '/api/staff/picture') return Promise.resolve(init?.method === 'DELETE' ? remove : put);
		return Promise.resolve(jsonResponse(hasPicture ? { ...session, pictureVersion: 'v1' } : session));
	});
	await render(Page, {});
	await expect.element(testPage.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible();
}

describe('her picture (#3671)', () => {
	it('offers to add one when there is none, and offers no removal', async () => {
		await setupPicture();

		await expect.element(testPage.getByRole('button', { name: 'Add a picture' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Remove picture' })).not.toBeInTheDocument();
	});

	it('offers to change or remove the one she has', async () => {
		await setupPicture({ hasPicture: true });

		await expect.element(testPage.getByRole('button', { name: 'Change picture' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Remove picture' })).toBeVisible();
	});

	it('takes only the two kinds of file a phone can hand over as they are', async () => {
		await setupPicture();

		expect(document.querySelector('input[type="file"]')?.getAttribute('accept')).toBe('image/jpeg,image/png');
	});

	it('saves the one she chooses and says "Picture added"', async () => {
		await setupPicture();

		chooseFile('me.png');

		await expect.element(testPage.getByText('Picture added')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Change picture' })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/picture', expect.objectContaining({ method: 'PUT' }));
	});

	it('says "Picture changed" when she replaces one', async () => {
		await setupPicture({ hasPicture: true });

		chooseFile('me.png');

		await expect.element(testPage.getByText('Picture changed')).toBeVisible();
	});

	it('says what the service said when it refuses the file, and keeps what she had', async () => {
		await setupPicture({
			hasPicture: true,
			put: refusal(422, 'The selected file is a HEIC photo. Choose a JPG or PNG instead')
		});

		chooseFile('me.heic');

		await expect.element(testPage.getByText('The selected file is a HEIC photo. Choose a JPG or PNG instead')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Change picture' })).toBeVisible();
	});

	it('removes it and says "Picture removed"', async () => {
		await setupPicture({ hasPicture: true });

		await testPage.getByRole('button', { name: 'Remove picture' }).click();

		await expect.element(testPage.getByText('Picture removed')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a picture' })).toBeVisible();
	});

	it('says what the service said when it refuses the removal, and keeps the picture', async () => {
		await setupPicture({ hasPicture: true, remove: refusal(500, 'Something went wrong') });

		await testPage.getByRole('button', { name: 'Remove picture' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Remove picture' })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/picture', { method: 'DELETE' });
	});

	it('does nothing when the file chooser is closed with no file', async () => {
		await setupPicture();
		const calls = apiFetchWithSession.mock.calls.length;

		document.querySelector('input[type="file"]')?.dispatchEvent(new Event('change', { bubbles: true }));

		expect(apiFetchWithSession.mock.calls.length).toBe(calls);
	});
});
