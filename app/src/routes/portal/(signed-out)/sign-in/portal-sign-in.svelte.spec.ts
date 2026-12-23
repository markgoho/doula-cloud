import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { isLinkKept, keepLink } from '#lib/emailedLink.testing.js';
import Page from './+page.svelte';
import { toPageState } from '../../../routeFixture.js';
import { fixture, linkNotComplete } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * #610: a browser holds exactly one DoulaCloud session, so redeeming a
 * sign-in link on the laptop where her Practice session is live ends
 * that one. The BFF refuses the first Continue and says what it costs;
 * this page shows it on the button rather than on a screen of its own.
 */

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

/*
 * The token arrives in the link, so this route reads it off `page.url` --
 * installed from the fixture's own URL rather than a second one written
 * here, so the spec and the continuum sweep describe one screen.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const WARNING = 'Continuing signs you out of your Practice in this browser.';

beforeEach(() => {
	sessionStorage.clear();
	goto.mockReset();
	apiFetchWithSession.mockReset();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

/*
 * Presses Continue once and gets the refusal, handing back the fetch
 * mock so a test can count the presses.
 *
 * The mock stands in for the BFF rather than answering blindly: it
 * refuses without `X-Confirmed` and redeems with it, exactly as
 * `clientauth.RedeemMagicLinkHandler` does. So "she lands" is only
 * reachable if the page actually sent the confirmation, and no test has
 * to reach into the mock's call arguments to prove it.
 */
async function reachWarning() {
	const redeem = vi.fn(async (_url: string, init: RequestInit) =>
		(init.headers as Record<string, string>)['X-Confirmed'] === 'true'
			? jsonResponse({ ok: true })
			: jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED', message: WARNING }, 409)
	);
	vi.stubGlobal('fetch', redeem);

	await render(Page, {});
	await testPage.getByRole('button', { name: 'Continue' }).click();

	await expect.element(testPage.getByText(WARNING)).toBeVisible();
	return redeem;
}

describe('Redeeming a sign-in link over a live Staff session (#610)', () => {
	it('warns on the button instead of signing her in', async () => {
		const redeem = await reachWarning();

		await expect
			.element(testPage.getByRole('button', { name: 'Continue and sign out' }))
			.toBeVisible();
		// Refused, not failed: nothing read a session the refusal never
		// minted, and the link was not spent.
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(redeem).toHaveBeenCalledTimes(1);
	});

	it('sends the same redeem again, confirmed, when she presses through', async () => {
		const redeem = await reachWarning();
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({
				engagements: [{ engagementId: 'engagement-1', practiceName: 'Bright Beginnings' }]
			})
		);

		await testPage.getByRole('button', { name: 'Continue and sign out' }).click();

		// The stand-in BFF redeems only for a confirmed press, so landing
		// here is itself the proof that the second press carried it.
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/portal/engagements/engagement-1'));
		expect(redeem).toHaveBeenCalledTimes(2);
	});

	// #312: with several Engagements, the app root is the address she can
	// return to for the same list -- this screen renders no picker of its
	// own any more.
	it('sends her to the portal root, not a picker of its own, when she holds several Engagements', async () => {
		const redeem = await reachWarning();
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
		expect(redeem).toHaveBeenCalledTimes(2);
	});

	it('reads a dead link as the link, not as something to press through', async () => {
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValue(
					jsonResponse(
						{ code: 'LINK_UNUSABLE', message: 'this link is invalid or has expired -- ask for a new one' },
						400
					)
				)
		);

		await render(Page, {});
		await testPage.getByRole('button', { name: 'Continue' }).click();

		// #2025: the link's own fault, so Continue gives way to the next step.
		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link has expired or was already used.');
		// The pressed button is gone, so focus moves to what replaced it.
		await expect.element(testPage.getByRole('alert')).toHaveFocus();
		// #2534: the dead link is the handle the BFF reads its page back by.
		await expect
			.element(testPage.getByRole('link', { name: 'Ask for a new sign-in link' }))
			.toHaveAttribute('href', '/portal/login#priorLink=magic-link-token-1');
		expect(testPage.getByRole('button', { name: 'Continue' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: 'Continue and sign out' }).elements()).toHaveLength(
			0
		);
	});
});

/*
 * #2025: the line under the heading names the address the link was
 * mailed to, read from the link's fragment, and a link with no token ends
 * on the way to a new one.
 */
describe('Where a sign-in link leads (#2025)', () => {
	afterEach(() => {
		Object.assign(pageState, toPageState(fixture));
	});

	it('names the address that is signing in', async () => {
		await render(Page, {});

		await expect
			.element(
				testPage.getByText(
					'You are signing in as anne-marie.ochieng-whitfield+portal@highland-midwifery-group.example.org.'
				)
			)
			.toBeVisible();
	});

	it('says what Continue does when the link carries no address', async () => {
		Object.assign(
			pageState,
			toPageState({ ...fixture, url: 'https://example.test/portal/(signed-out)/sign-in#token=magic-link-token-1' })
		);

		await render(Page, {});

		await expect.element(testPage.getByText('Continue to see your care.')).toBeVisible();
	});

	it('ends on the way to a new link when the link is not complete', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...linkNotComplete }));

		await render(Page, {});

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link is not complete.');
		await expect
			.element(testPage.getByRole('link', { name: 'Ask for a new sign-in link' }))
			.toHaveAttribute('href', '/portal/login');
	});
});

/*
 * #2496: the BFF hands back the page the link was asked for from, and she
 * lands on it without a second read of her session.
 */
describe('Landing on the page she asked for (#2496)', () => {
	it('goes to the page bound to the link', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => jsonResponse({ ok: true, returnTo: '/portal/engagements/engagement-1/birth-plan' }))
		);

		await render(Page, {});
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/portal/engagements/engagement-1/birth-plan'));
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('never leaves this app for an address on another origin', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ ok: true, returnTo: '//evil.example.com/portal' })));
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({ engagements: [{ engagementId: 'engagement-1', practiceName: 'Bright Beginnings' }] })
		);

		await render(Page, {});
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/portal/engagements/engagement-1'));
		expect(goto).toHaveBeenCalledTimes(1);
	});
});

async function continueWith(answer: () => Promise<Response>) {
	keepLink(fixture.url);
	vi.stubGlobal('fetch', vi.fn(answer));
	await render(Page, {});
	await testPage.getByRole('button', { name: 'Continue' }).click();
}

describe('the token the tab keeps for a reload (#4169)', () => {
	it('is dropped once signed in, even when the session read then fails', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ code: 'INTERNAL', message: 'boom' }, 500));
		await continueWith(async () => jsonResponse({ ok: true }));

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
});
