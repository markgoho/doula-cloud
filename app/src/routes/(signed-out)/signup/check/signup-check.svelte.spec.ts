import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { privacyPolicyUrl, termsOfServiceUrl } from '#lib/legal.js';
import { takeOutcome } from '#lib/outcome.js';
import { toPageState } from '../../../routeFixture.js';
import { signupDraft } from '../signupJourney.svelte.js';
import Page from './+page.svelte';
import { answers, data, fixture, seedSignup } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from '#testing/firebaseMock.js';

/*
 * The check page that ends setting up a Practice (#2049), and the one
 * button that creates it. Everything the one-page form's spec held about
 * the press itself is here: the half-landed account (#745), the password
 * going to Identity Platform alone (#1539), the address on the token
 * (#614), the agreement (#1547, #1824), the signup gate (#1790) and the portal
 * session (#816).
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/firebase.js', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const globalFetch = vi.hoisted(() => vi.fn());

const credential = { user: { getIdToken: async () => 'id-token' } };
const password = 'correct horse battery staple';
// What Identity Platform throws for an address that already has an account.
const emailTaken = { code: 'auth/email-already-in-use' };

beforeEach(() => {
	vi.stubGlobal('fetch', globalFetch);
	for (const mock of [goto, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, globalFetch])
		mock.mockReset();
	seedSignup();
	Object.assign(pageState, toPageState(fixture));
});

// The form outside a notice period: no version of either document is
// coming, which is every day but the 30 before a material change (#1824).
const outsideANotice = { ...data, coming: [] };

async function setup(pageData = data) {
	await render(Page, { params: {}, data: pageData });
}

const create = () => testPage.getByRole('button', { name: 'Create your Practice' }).click();

/**
A created Practice: the account, then the BFF's 201.
*/
function answerCreated() {
	createUserWithEmailAndPassword.mockResolvedValueOnce(credential);
	globalFetch.mockResolvedValueOnce(jsonResponse({ practiceId: 'practice-1' }, 201));
}

function sentBody(call = 0): Record<string, unknown> {
	const [, init] = globalFetch.mock.calls[call] as [string, RequestInit];
	return JSON.parse(bodyText(init)) as Record<string, unknown>;
}

describe('the answers', () => {
	it('lists each answer with a Change link back to the page that asks it', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Check your answers' })).toBeVisible();
		await expect.element(testPage.getByText('Anne-Marie Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByText(answers.practiceName)).toBeVisible();
		await expect.element(testPage.getByText('Mountain time, no daylight saving (Phoenix)')).toBeVisible();
		const changes = testPage.getByRole('link', { name: /^Change/ }).elements();
		expect(changes.map((link) => link.getAttribute('href'))).toEqual([
			'/signup?from=check',
			'/signup?from=check',
			'/signup/practice?from=check',
			'/signup/where?from=check',
			'/signup/where?from=check'
		]);
		await expect.element(testPage.getByText('3 of 3 steps completed')).toBeVisible();
	});

	it('shows her own name as the Practice name when she left it empty (#1536)', async () => {
		signupDraft.update({ practiceName: '' });
		await setup();

		await expect.element(testPage.getByRole('definition').filter({ hasText: /^Anne-Marie Ochieng-Whitfield$/ }).first()).toBeVisible();
		expect(testPage.getByText(answers.practiceName).elements()).toHaveLength(0);
	});

	it('says what is not answered on a page reached by its address', async () => {
		signupDraft.clear();
		signupDraft.update({ timezone: '' });
		await setup();

		expect(testPage.getByText('Not answered').elements()).toHaveLength(4);
		await expect.element(testPage.getByText('Your own name')).toBeVisible();
	});
});

/**
What the Overview is given to say on arrival (#2182): the message the
outcome carrier holds for the Practice's path while `goto` runs.
*/
function carriedOnArrival(): Promise<string | undefined> {
	return new Promise((resolve) => {
		goto.mockImplementationOnce(async (href: string) => resolve(takeOutcome(new URL(href, 'https://example.test/'))));
	});
}

describe('what the Overview says on arrival (#2182)', () => {
	it('says the Practice was created, by its name', async () => {
		await setup();
		answerCreated();
		const carried = carriedOnArrival();
		await create();

		expect(await carried).toBe(`${answers.practiceName} is ready. Start with a Client you have now.`);
		expect(goto).toHaveBeenCalledWith('/practices/practice-1');
	});

	it('names it after her when she left the Practice name empty (#1536)', async () => {
		signupDraft.update({ practiceName: '' });
		await setup();
		answerCreated();
		const carried = carriedOnArrival();
		await create();

		expect(await carried).toBe('Anne-Marie Ochieng-Whitfield is ready. Start with a Client you have now.');
	});
});

describe('creating the Practice', () => {
	it('gives the password to Identity Platform alone, and the address to nobody but the token (#1539, #614)', async () => {
		await setup();
		answerCreated();
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1'));
		expect(createUserWithEmailAndPassword).toHaveBeenCalledWith({}, answers.email, password);
		expect(globalFetch).toHaveBeenCalledTimes(1);
		const [url, init] = globalFetch.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
		expect(url).toBe('/api/staff/signup');
		expect(sentBody()).toEqual({
			practiceName: answers.practiceName,
			firstName: answers.firstName,
			lastName: answers.lastName,
			workState: 'DC',
			timezone: 'America/Phoenix',
			utmSource: '',
			utmMedium: '',
			utmCampaign: '',
			utmContent: ''
		});
		expect(init.headers.Authorization).toBe('Bearer id-token');
		expect(JSON.stringify(init)).not.toContain(password);
	});

	it('drops the draft once the Practice exists', async () => {
		await setup();
		answerCreated();
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(signupDraft.answers.firstName).toBe('');
		expect(sessionStorage.getItem('signup-draft')).toBeNull();
	});

	it('sends the UTM tags the journey was opened with (#1393)', async () => {
		signupDraft.takeSource(
			new URLSearchParams('utm_source=fb&utm_medium=social&utm_campaign=january&utm_content=post-2&utm_term=x')
		);
		await setup();
		answerCreated();
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(sentBody()).toMatchObject({
			utmSource: 'fb',
			utmMedium: 'social',
			utmCampaign: 'january',
			utmContent: 'post-2'
		});
		expect(sentBody()).not.toHaveProperty('utmTerm');
		expect(sessionStorage.getItem('signup-draft')).toBeNull();
	});

	it('sends an empty Practice name for the BFF to fill with her own name (#1536)', async () => {
		signupDraft.update({ practiceName: '' });
		await setup();
		answerCreated();
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(sentBody()).toMatchObject({ practiceName: '', firstName: answers.firstName });
	});

	it('asks for the password again after a reload, linked to the first page', async () => {
		signupDraft.password = '';
		await setup();
		await create();

		const link = testPage.getByRole('link', { name: 'Enter a password' });
		await expect.element(link).toHaveAttribute('href', '/signup?from=check');
		expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
		// The first page says it beside the box, once she follows the link.
		expect(signupDraft.refusalsFor('you')).toEqual([{ message: 'Enter a password', targetId: 'signup-password' }]);
	});

	it('links a field the BFF refused to the page that asks it', async () => {
		await setup();
		createUserWithEmailAndPassword.mockResolvedValueOnce(credential);
		globalFetch.mockResolvedValueOnce(
			jsonResponse(
				{ code: 'VALIDATION', message: 'Invalid signup', details: { workState: 'Choose the state you work from' } },
				400
			)
		);
		await create();

		await expect
			.element(testPage.getByRole('link', { name: 'Choose the state you work from' }))
			.toHaveAttribute('href', '/signup/where?from=check');
		expect(signOut).toHaveBeenCalled();
	});

	it('shows the policy refusal Identity Platform sends in the same words, linked to the first page', async () => {
		await setup();
		createUserWithEmailAndPassword.mockRejectedValueOnce({ code: 'auth/password-does-not-meet-requirements' });
		await create();

		await expect
			.element(testPage.getByRole('link', { name: 'Password must be 15 characters or more' }))
			.toHaveAttribute('href', '/signup?from=check');
	});
});

describe('signing up when the account half-landed (#745)', () => {
	it('finishes the Practice on a second press, against the account the first press created', async () => {
		await setup();

		// First press: the account is created, and the BFF half is refused
		// by the signup rate limiter.
		createUserWithEmailAndPassword.mockResolvedValueOnce(credential);
		globalFetch.mockResolvedValueOnce(jsonResponse('too many attempts', 403));
		await create();
		await expect.element(testPage.getByText('too many attempts')).toBeVisible();

		// Second press: Identity Platform now refuses the address, so the
		// page signs in with the same password instead of stopping there.
		createUserWithEmailAndPassword.mockRejectedValueOnce(emailTaken);
		signInWithEmailAndPassword.mockResolvedValueOnce(credential);
		globalFetch.mockResolvedValueOnce(jsonResponse({ practiceId: 'practice-1' }, 201));
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1'));
		expect(signInWithEmailAndPassword).toHaveBeenCalledWith({}, answers.email, password);
		expect(createUserWithEmailAndPassword).toHaveBeenCalledTimes(2);
	});

	it('still tells someone whose address belongs to another account to sign in instead', async () => {
		await setup();
		createUserWithEmailAndPassword.mockRejectedValueOnce(emailTaken);
		signInWithEmailAndPassword.mockRejectedValueOnce({ code: 'auth/invalid-credential' });
		await create();

		await expect
			.element(testPage.getByRole('link', { name: 'This email address already has an account. Sign in instead.' }))
			.toHaveAttribute('href', '/signup?from=check');
		expect(globalFetch).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});
});

/*
 * #3377: sent here by /no-practice, a person is signed in with the session
 * cookie and no ID token. The Practice is made with that cookie, and
 * nothing asks her for, or makes, a credential.
 */
describe('creating the Practice when already signed in (#3377)', () => {
	const identity = { email: 'priya@example.com', firstName: 'Priya', lastName: 'Sharma', workState: 'NY', practiceCount: 0 };

	beforeEach(() => {
		signupDraft.setIdentity(identity);
		signupDraft.password = '';
	});

	it('sends the cookie to the signed-in route, with no token, no account and no password', async () => {
		await setup();
		globalFetch.mockResolvedValueOnce(jsonResponse({ practiceId: 'practice-1' }, 201));
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1'));
		expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
		const [url, init] = globalFetch.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
		expect(url).toBe('/api/staff/practice');
		expect(init.credentials).toBe('include');
		expect(init.headers).not.toHaveProperty('Authorization');
		expect(sentBody()).not.toHaveProperty('email');
	});

	it("shows the account's address with no Change link beside it", async () => {
		await setup();

		await expect.element(testPage.getByText('priya@example.com')).toBeVisible();
		const changes = testPage.getByRole('link', { name: /^Change/ }).elements();
		expect(changes.map((link) => link.getAttribute('href'))).toEqual([
			'/signup?from=check',
			'/signup/practice?from=check',
			'/signup/where?from=check',
			'/signup/where?from=check'
		]);
	});

	it('is not refused for a password nobody asked her for', async () => {
		await setup();
		globalFetch.mockResolvedValueOnce(jsonResponse({ practiceId: 'practice-1' }, 201));
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(testPage.getByRole('link', { name: 'Enter a password' }).elements()).toHaveLength(0);
	});

	it('asks a person who works at a Practice for the new one alone, and says the others cannot see it (#4864)', async () => {
		signupDraft.setIdentity({ ...identity, practiceCount: 1 });
		await setup();

		const changes = testPage.getByRole('link', { name: /^Change/ }).elements();
		expect(changes.map((link) => link.getAttribute('href'))).toEqual([
			'/signup/practice?from=check',
			'/signup/where?from=check'
		]);
		await expect.element(testPage.getByText('2 of 2 steps completed')).toBeVisible();
		await expect.element(testPage.getByText("Other Practices you work at can't see this one.")).toBeVisible();

		globalFetch.mockResolvedValueOnce(jsonResponse({ practiceId: 'practice-2' }, 201));
		await create();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-2'));
		expect(sentBody()).toMatchObject({ practiceCount: 1, firstName: 'Priya', lastName: 'Sharma', workState: 'NY' });
	});

	it('says nothing of other Practices to a person who has none', async () => {
		await setup();

		await expect.element(testPage.getByText('priya@example.com')).toBeVisible();
		expect(testPage.getByText(/Other Practices/).elements()).toHaveLength(0);
	});

	it('offers the way to the Practice, and nothing to press again, when it may be made already (#3404, #4864)', async () => {
		await setup();
		const message = 'Your Practices have changed since you started. This one may already be set up.';
		globalFetch.mockResolvedValueOnce(jsonResponse({ code: 'ALREADY_IN_A_PRACTICE', message }, 409));
		await create();

		await expect.element(testPage.getByText(message)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Go to your Practice' }))
			.toHaveAttribute('href', '/');
		expect(testPage.getByRole('button', { name: 'Create your Practice' }).elements()).toHaveLength(0);
	});

	it('offers sign-out, not a different address to type, when signup is not open', async () => {
		await setup();
		globalFetch.mockResolvedValueOnce(jsonResponse(signupNotOpen, 403));
		await create();

		await expect.element(testPage.getByRole('button', { name: 'Sign out' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Use a different email address' }).elements()).toHaveLength(0);
	});
});

describe('the agreement sentence (#1547)', () => {
	const sentence =
		'By creating your Practice, you agree to the Terms of Service (opens in new tab) and the Privacy Policy (opens in new tab).';

	it('sits after the answers and above the button, which it describes', async () => {
		await setup(outsideANotice);

		const button = testPage.getByRole('button', { name: 'Create your Practice' });
		// The full stop follows the last link with no space before it (#1808).
		await expect.element(button).toHaveAccessibleDescription(sentence);
		const paragraph = testPage.getByRole('paragraph').filter({ hasText: 'By creating your Practice' });
		await expect.element(paragraph).toBeVisible();
		const lastAnswer = testPage.getByText('Mountain time, no daylight saving (Phoenix)').element();
		expect(lastAnswer.compareDocumentPosition(paragraph.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(paragraph.element().compareDocumentPosition(button.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('links each document on the marketing site, in a new tab', async () => {
		await setup();

		for (const [name, href] of [
			['Terms of Service (opens in new tab)', termsOfServiceUrl],
			['Privacy Policy (opens in new tab)', privacyPolicyUrl]
		]) {
			const link = testPage.getByRole('link', { name });
			await expect.element(link).toHaveAttribute('href', href);
			await expect.element(link).toHaveAttribute('target', '_blank');
		}
	});
});

describe('the coming versions, during a notice period (#1824)', () => {
	const leadIn = testPage.getByText('You also agree to:');

	it('names each coming version with the date it starts, linked to its own page', async () => {
		await setup();

		await expect.element(leadIn).toBeVisible();
		for (const [name, href] of [
			['Terms of Service from Nov 30, 2026 (opens in new tab)', 'https://doula.cloud/terms/2026-11-30'],
			['Terms of Service from Dec 15, 2026 (opens in new tab)', 'https://doula.cloud/terms/2026-12-15'],
			['Privacy Policy from Dec 1, 2026 (opens in new tab)', 'https://doula.cloud/privacy/2026-12-01']
		]) {
			const link = testPage.getByRole('link', { name });
			await expect.element(link).toHaveAttribute('href', href);
			await expect.element(link).toHaveAttribute('target', '_blank');
		}
	});

	it('is read after the agreement sentence in the description of the button', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('button', { name: 'Create your Practice' }))
			.toHaveAccessibleDescription(
				/^By creating your Practice, you agree to .+ You also agree to: Terms of Service from Nov 30, 2026 .+ Privacy Policy from Dec 1, 2026 \(opens in new tab\)$/
			);
	});

	it('shows nothing more than the agreement sentence outside a notice period', async () => {
		await setup(outsideANotice);

		expect(leadIn.elements()).toHaveLength(0);
	});
});

/*
 * #1790: until January, only an address the founder added can create a
 * Practice. The BFF says so with its own code, and the page answers that
 * code with a screen of its own rather than an error summary.
 */
const signupNotOpen = {
	code: 'SIGNUP_NOT_OPEN',
	message: "DoulaCloud opens in January 2027. Until then, only doulas I've let in can sign up."
};

describe('an address not on the signup allowlist (#1790)', () => {
	it('says DoulaCloud opens in January 2027 and links to the waitlist', async () => {
		await setup();
		createUserWithEmailAndPassword.mockResolvedValueOnce(credential);
		globalFetch.mockResolvedValueOnce(jsonResponse(signupNotOpen, 403));
		await create();

		await expect
			.element(testPage.getByRole('heading', { name: 'DoulaCloud opens in January 2027' }))
			.toBeVisible();
		const waitlist = testPage.getByRole('link', { name: 'Join the waitlist' });
		await expect.element(waitlist).toBeVisible();
		expect(waitlist.element().getAttribute('href')).toMatch(/^https:\/\/doula\.cloud\/\?utm_source=/);
		await expect.element(testPage.getByText(/Until then, only doulas I've let in/)).toHaveFocus();
		// Not an error summary: nothing she typed is wrong.
		expect(testPage.getByRole('alert').elements()).toHaveLength(0);
		expect(signOut).toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});

	it('goes back to the first page for a different email address', async () => {
		await setup();
		createUserWithEmailAndPassword.mockResolvedValueOnce(credential);
		globalFetch.mockResolvedValueOnce(jsonResponse(signupNotOpen, 403));
		await create();
		await testPage.getByRole('button', { name: 'Use a different email address' }).click();

		expect(goto).toHaveBeenCalledWith('/signup?from=check');
	});
});

/*
 * #816: signing up over a live portal session ends that session, so the
 * BFF refuses the first press and says what continuing costs.
 */
const evictionUnconfirmed = {
	code: 'SESSION_EVICTION_UNCONFIRMED',
	message: 'Continuing signs you out of the client portal in this browser.'
};

async function pressIntoTheWarning() {
	await setup();
	createUserWithEmailAndPassword.mockResolvedValueOnce(credential);
	globalFetch.mockResolvedValueOnce(jsonResponse(evictionUnconfirmed, 409));
	await create();
}

describe('signing up over a live portal session (#816)', () => {
	it('moves focus to the warning, since the button she pressed is gone', async () => {
		await pressIntoTheWarning();

		await expect
			.element(testPage.getByRole('heading', { level: 2, name: 'Before you continue' }))
			.toHaveFocus();
		await expect.element(testPage.getByText(evictionUnconfirmed.message)).toBeVisible();
	});

	it('sends the same signup again with X-Confirmed on Continue and sign out', async () => {
		await pressIntoTheWarning();
		globalFetch.mockResolvedValueOnce(jsonResponse({ practiceId: 'practice-1' }, 201));
		await testPage.getByRole('button', { name: 'Continue and sign out' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1'));
		const [, init] = globalFetch.mock.calls[1] as [string, RequestInit & { headers: Record<string, string> }];
		expect(init.headers['X-Confirmed']).toBe('true');
		expect(sentBody(1)).toEqual(sentBody(0));
	});

	it('shows a refusal of the confirmed press on the check page', async () => {
		await pressIntoTheWarning();
		globalFetch.mockResolvedValueOnce(jsonResponse('too many attempts', 403));
		await testPage.getByRole('button', { name: 'Continue and sign out' }).click();

		await expect.element(testPage.getByText('too many attempts')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Check your answers' })).toBeVisible();
	});

	it('returns to the answers on Cancel, signed out of the attempt', async () => {
		await pressIntoTheWarning();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Create your Practice' })).toBeVisible();
		expect(signOut).toHaveBeenCalled();
	});
});
