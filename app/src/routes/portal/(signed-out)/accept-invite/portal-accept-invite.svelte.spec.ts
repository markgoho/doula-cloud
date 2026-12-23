import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { isLinkKept, keepLink } from '#lib/emailedLink.testing.js';
import Page from './+page.svelte';
import { toPageState } from '../../../routeFixture.js';
import { fixture, linkNotComplete } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession, apiFetch } from '#testing/apiMock.js';

/*
 * #610 on the invitation: ADR-0026 makes it the first magic link, so
 * this Continue is a Client sign-in and can evict a live Practice
 * session exactly as a later one can. The BFF refuses the first press
 * and says what it costs; the page shows it on the button.
 */

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

// The invitation token arrives in the link, so this route reads it off
// `page.url` -- installed from the fixture's own URL rather than a second
// one written here, so the spec and the continuum sweep describe one
// screen.
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const WARNING = 'Continuing signs you out of your Practice in this browser.';

beforeEach(() => {
	sessionStorage.clear();
	goto.mockReset();
	apiFetchWithSession.mockReset();
	apiFetch.mockReset();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

/*
 * Presses Continue once and gets the refusal, handing back the fetch
 * mock so a test can count the presses.
 *
 * The mock stands in for the BFF rather than answering blindly: it
 * refuses without `X-Confirmed` and claims the invitation with it,
 * exactly as `portalinvite.AcceptInviteHandler` does. So "she lands" is
 * only reachable if the page actually sent the confirmation.
 */
async function reachWarning() {
	const accept = vi.fn(async (_url: string, init: RequestInit) =>
		(init.headers as Record<string, string>)['X-Confirmed'] === 'true'
			? jsonResponse({ clientId: 'client-1' })
			: jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED', message: WARNING }, 409)
	);
	vi.stubGlobal('fetch', accept);

	await render(Page, {});
	await testPage.getByRole('button', { name: 'Continue' }).click();

	await expect.element(testPage.getByText(WARNING)).toBeVisible();
	return accept;
}

describe('Accepting a portal invitation over a live Staff session (#610)', () => {
	it('warns on the button instead of claiming the invitation', async () => {
		const accept = await reachWarning();

		await expect
			.element(testPage.getByRole('button', { name: 'Continue and sign out' }))
			.toBeVisible();
		// Refused, not failed: the refusal rolled back everything the
		// handler wrote, so nothing went on to read a session it never
		// minted.
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(accept).toHaveBeenCalledTimes(1);
	});

	it('sends the same accept again, confirmed, when she presses through', async () => {
		const accept = await reachWarning();
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({
				engagements: [{ engagementId: 'engagement-1', practiceName: 'Bright Beginnings' }]
			})
		);

		await testPage.getByRole('button', { name: 'Continue and sign out' }).click();

		// The stand-in BFF claims the invitation only for a confirmed
		// press, so landing here is itself the proof it carried one.
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/portal/engagements/engagement-1'));
		expect(accept).toHaveBeenCalledTimes(2);
	});

	// #312, ADR-0015: accepting a second Practice's invite through an
	// existing Portal Account (#309) is exactly how a person ends up with
	// several Engagements here. The app root is the address she can
	// return to for the same list -- this screen renders no picker of its
	// own any more.
	it('sends her to the portal root, not a picker of its own, when she holds several Engagements', async () => {
		const accept = await reachWarning();
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({
				engagements: [
					{ engagementId: 'engagement-1', practiceName: 'Bright Beginnings' },
					{ engagementId: 'engagement-2', practiceName: 'Hilltop Doulas' }
				]
			})
		);

		await testPage.getByRole('button', { name: 'Continue and sign out' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
		expect(accept).toHaveBeenCalledTimes(2);
	});

	it('reads an ordinary refusal as an error, not as something to press through', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValue(
					jsonResponse({ code: 'CONFLICT', message: 'a portal account already exists for this address' }, 409)
				)
		);

		await render(Page, {});
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect
			.element(testPage.getByText('a portal account already exists for this address'))
			.toBeVisible();
		expect(testPage.getByRole('button', { name: 'Continue and sign out' }).elements()).toHaveLength(
			0
		);
	});
});

const ALREADY_HERE = 'You can already see your care at Rooted Birth Collective.';

// #2279: the BFF refuses an invite whose login already reaches another
// Client record at this Practice, under a code of its own.
async function refuseAsAlreadyHere() {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => jsonResponse({ code: 'PORTAL_ACCESS_ALREADY_HERE', message: ALREADY_HERE }, 409))
	);
	await render(Page, {});
}

/*
 * #2025: the line under the heading says what Continue does, and a link
 * that cannot be used ends on the one next step rather than on a refusal
 * above a Continue that can only be refused again.
 */
describe('Where an invitation link leads (#2025)', () => {
	afterEach(() => {
		Object.assign(pageState, toPageState(fixture));
	});

	it('says what the invitation is for under the heading', async () => {
		await render(Page, {});

		await expect.element(testPage.getByText('Your doula invited you to see your care online.')).toBeVisible();
	});

	it('ends on the next step when the invitation has expired or was accepted already', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ code: 'LINK_UNUSABLE', message: 'invite not found or already accepted' }, 404)));

		await render(Page, {});
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link has expired or was already used.');
		await expect.element(testPage.getByText('Ask your doula to send the invite again.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Continue' }).elements()).toHaveLength(0);
		expect(testPage.getByText('Your doula invited you to see your care online.').elements()).toHaveLength(0);
	});

	it('ends on the way to sign in when her login already reaches her care here and she is signed out (#2279)', async () => {
		await refuseAsAlreadyHere();
		apiFetch.mockResolvedValue(jsonResponse({ message: 'not signed in' }, 401));

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent(ALREADY_HERE);
		await expect.element(testPage.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/portal/login');
		expect(testPage.getByRole('button', { name: 'Continue' }).elements()).toHaveLength(0);
		expect(testPage.getByText('Your doula invited you to see your care online.').elements()).toHaveLength(0);
	});

	it('ends on the way to her care when her login already reaches it and she is signed in (#2279)', async () => {
		await refuseAsAlreadyHere();
		apiFetch.mockResolvedValue(
			jsonResponse({ engagements: [{ engagementId: 'engagement-1', practiceName: 'Rooted Birth Collective' }] })
		);

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent(ALREADY_HERE);
		await expect
			.element(testPage.getByRole('link', { name: 'Go to your care' }))
			.toHaveAttribute('href', '/portal/engagements/engagement-1');
		expect(testPage.getByRole('button', { name: 'Continue' }).elements()).toHaveLength(0);
		expect(goto).not.toHaveBeenCalled();
	});

	it('ends on the list of her care when she is signed in with several Engagements (#2279)', async () => {
		await refuseAsAlreadyHere();
		apiFetch.mockResolvedValue(
			jsonResponse({
				engagements: [
					{ engagementId: 'engagement-1', practiceName: 'Rooted Birth Collective' },
					{ engagementId: 'engagement-2', practiceName: 'Hilltop Doulas' }
				]
			})
		);

		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Go to your care' })).toHaveAttribute('href', '/');
	});

	it('ends on the next step when the link is not complete', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...linkNotComplete }));

		await render(Page, {});

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link is not complete.');
		await expect.element(testPage.getByText('Ask your doula to send the invite again.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Continue' }).elements()).toHaveLength(0);
	});
});

async function continueWith(answer: () => Promise<Response>) {
	keepLink(fixture.url);
	vi.stubGlobal('fetch', vi.fn(answer));
	await render(Page, {});
	await testPage.getByRole('button', { name: 'Continue' }).click();
}

describe('the token the tab keeps for a reload (#4169)', () => {
	it('is dropped once accepted, even when the session read then fails', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ code: 'INTERNAL', message: 'boom' }, 500));
		await continueWith(async () => jsonResponse({ clientId: 'client-1' }));

		await expect.element(testPage.getByText(/problem with the service/)).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(false);
	});

	it('is dropped when the link is refused', async () => {
		await continueWith(async () => jsonResponse({ code: 'LINK_UNUSABLE', message: 'used' }, 400));

		await expect.element(testPage.getByText('This link has expired or was already used.')).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(false);
	});

	it.each([
		['a server failure', async () => jsonResponse({ code: 'INTERNAL', message: 'boom' }, 500), /problem with the service/],
		['a lost connection', () => Promise.reject(new TypeError('offline')), /problem with the service/],
		['a warning to confirm', async () => jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED', message: WARNING }, 409), WARNING]
	])('is kept after %s', async (_, answer, text) => {
		await continueWith(answer);

		await expect.element(testPage.getByText(text)).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(true);
	});

	it('is dropped when the invite can never be accepted', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ message: 'not signed in' }, 401));
		await continueWith(async () => jsonResponse({ code: 'PORTAL_ACCESS_ALREADY_HERE', message: ALREADY_HERE }, 409));

		await expect.element(testPage.getByText(ALREADY_HERE)).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(false);
	});
});
