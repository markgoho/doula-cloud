import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { expectOneFramedHeading } from '#lib/components/templates/pageFrame.testing.js';
import { jsonResponse } from '#lib/testResponse.js';
import { isLinkKept, keepLink } from '#lib/emailedLink.testing.js';
import Page from './+page.svelte';
import { toPageState } from '../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

/*
 * The screen reads its token off `page.url` once, as it mounts, so each
 * test installs its own address before `render()`. The fixture's has no
 * token, which is the "missing code" branch.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/firebase.js', () => ({ getFirebaseAuth: () => ({ currentUser: undefined }) }));
const probeSession = vi.hoisted(() => vi.fn());
// Own mock: arranges probeSession itself rather than the apiFetch beneath it; no other spec does.
vi.mock('#lib/api.js', () => ({ apiBaseURL: () => '', probeSession }));

beforeEach(() => {
	sessionStorage.clear();
	probeSession.mockReset();
	probeSession.mockResolvedValue({ signedInAs: 'nobody' });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

async function setup({ token, respond }: { token?: string; respond?: () => Promise<Response> } = {}) {
	Object.assign(pageState, toPageState(fixture));
	if (token) pageState.url = new URL(`https://example.test/verify-email#token=${token}`);
	if (respond) vi.stubGlobal('fetch', vi.fn(respond));
	await render(Page);
}

// #1576: this screen sat straight in the signed-out layout, with no
// gutter, until it moved onto EntryPage.

describe('verifying an email address', () => {
	it('says it is checking the link while the check is in flight', async () => {
		await setup({ token: 'token-1', respond: () => new Promise<Response>(() => {}) });

		await expect.element(testPage.getByText('Checking your link…')).toBeVisible();
		await expectOneFramedHeading(fixture.readyText);
	});

	it('confirms the address and offers the way to sign in', async () => {
		await setup({ token: 'token-1', respond: () => Promise.resolve(new Response(undefined, { status: 204 })) });

		await expect.element(testPage.getByText('Your email address is verified.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Continue to sign in' })).toBeVisible();
		await expectOneFramedHeading(fixture.readyText);
	});

	// #1504: the Owner who signed up in this browser is still signed in, so
	// the link goes to her Practice and says so, not to a login screen.
	it('names where the link goes for a person who is signed in', async () => {
		probeSession.mockResolvedValue({ signedInAs: 'staff', staff: { staffId: 'staff-1' } });
		await setup({ token: 'token-1', respond: () => Promise.resolve(new Response(undefined, { status: 204 })) });

		await expect.element(testPage.getByRole('link', { name: 'Go to your Practice' })).toHaveAttribute('href', '/');
		expect(testPage.getByRole('link', { name: 'Continue to sign in' }).elements()).toHaveLength(0);
	});

	// A failed link is not a refused form, so the tab title carries no
	// "Error: " prefix: govuk-alignment.md keeps that for refused forms.
	it('reports a link with no code in words, without an error title', async () => {
		await setup();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link is not complete.');
		await expectOneFramedHeading(fixture.readyText);
		expect(document.title.startsWith('Error:')).toBe(false);
	});

	// #2025: a used or expired link is the link's fault, not the service's,
	// so the screen says so in its own words and offers the way to a new
	// one: a signed-in person asks again from the account screen.
	it('offers the way to a new link when the link has expired or was used', async () => {
		await setup({
			token: 'token-1',
			respond: () =>
				Promise.resolve(
					jsonResponse({ code: 'LINK_UNUSABLE', message: 'this link is invalid or has expired -- ask for a new one' }, 400)
				)
		});

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link has expired or was already used.');
		await expect
			.element(testPage.getByRole('link', { name: 'Sign in to get a new link' }))
			.toHaveAttribute('href', '/login');
		expect(document.title.startsWith('Error:')).toBe(false);
	});
});

describe('the token the tab keeps for a reload (#4169)', () => {
	const url = 'https://example.test/verify-email#token=token-1';

	it.each([
		['dropped once the address is verified', new Response(undefined, { status: 204 }), 'Your email address is verified.', false],
		['dropped when the link is refused', jsonResponse({ code: 'LINK_UNUSABLE', message: 'used' }, 400), 'This link has expired or was already used.', false],
		['kept after a server failure', jsonResponse({ code: 'INTERNAL', message: 'boom' }, 500), 'There is a problem with the service. Try again in a few minutes.', true]
	])('is %s', async (_, answer, text, isKept) => {
		keepLink(url);
		await setup({ token: 'token-1', respond: () => Promise.resolve(answer) });

		await expect.element(testPage.getByText(text)).toBeVisible();
		expect(isLinkKept(url)).toBe(isKept);
	});

	it('is kept after a lost connection', async () => {
		keepLink(url);
		await setup({ token: 'token-1', respond: () => Promise.reject(new TypeError('offline')) });

		await expect.element(testPage.getByText(CONNECTION_PROBLEM)).toBeVisible();
		expect(isLinkKept(url)).toBe(true);
	});
});
