import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { isLinkKept } from '#lib/emailedLink.testing.js';
import { jsonResponse } from '#lib/testResponse.js';
import { goto, pageState } from '#testing/routePage.js';
import { toPageState } from '../../../routeFixture.js';
import { continueWith } from '../linkKept.testing.js';
import { fixture, linkNotComplete } from './page.fixture.js';
import Page from './+page.svelte';

vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const WARNING = 'Continuing signs you out of your Practice in this browser.';
const ASK_AGAIN = 'Ask the person who invited you to send a new one.';

beforeEach(() => {
	sessionStorage.clear();
	goto.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('Accepting an invite to someone else\'s care (#4243)', () => {
	it('says before anything is spent that Continue signs out the Client who opens it', async () => {
		const accept = vi.fn();
		vi.stubGlobal('fetch', accept);
		await render(Page);

		await expect.element(testPage.getByText('Someone shared their care with you.')).toBeVisible();
		await expect.element(testPage.getByText('Did you send this invite? Continuing here signs you out.')).toBeVisible();
		expect(accept).not.toHaveBeenCalled();
	});

	it('spends the invite and opens the care it is for', async () => {
		await continueWith(Page, fixture.url, async () => jsonResponse({ engagementId: 'engagement-7' }));

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/portal/engagements/engagement-7'));
		expect(isLinkKept(fixture.url)).toBe(false);
	});

	it('warns a signed-in Staff member on the button, and goes on only when pressed again', async () => {
		await continueWith(Page, fixture.url, async () => jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED', message: WARNING }, 409));

		await expect.element(testPage.getByText(WARNING)).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_url: string, init: RequestInit) =>
				(init.headers as Record<string, string>)['X-Confirmed'] === 'true' ? jsonResponse({ engagementId: 'engagement-7' }) : jsonResponse('', 500)
			)
		);
		await testPage.getByRole('button', { name: 'Continue and sign out' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/portal/engagements/engagement-7'));
	});

	it.each([
		['expired', 410],
		['already accepted, replaced or removed', 404]
	])('ends on who to ask when the invite is %s', async (_state, status) => {
		await continueWith(Page, fixture.url, async () => jsonResponse({ code: 'LINK_UNUSABLE', message: 'no' }, status));

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link has expired or was already used.');
		await expect.element(testPage.getByText(ASK_AGAIN)).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Continue' }).elements()).toHaveLength(0);
		expect(isLinkKept(fixture.url)).toBe(false);
	});

	it('sends the Client who accepts their own invite to sign in', async () => {
		const message = 'This invite is for someone else. You already see this care when you sign in.';
		await continueWith(Page, fixture.url, async () => jsonResponse({ code: 'LINK_UNUSABLE', message }, 409));

		await expect.element(testPage.getByText(message)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/portal/login');
	});

	it('keeps the invite when the service failed', async () => {
		await continueWith(Page, fixture.url, async () => jsonResponse({ code: 'INTERNAL', message: 'boom' }, 500));

		await expect.element(testPage.getByText(/problem with the service/)).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(true);
	});

	it('ends on who to ask when the link is not complete', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...linkNotComplete }));
		await render(Page);

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link is not complete.');
		await expect.element(testPage.getByText(ASK_AGAIN)).toBeVisible();
	});
});
