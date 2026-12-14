// jscpd:ignore-start -- the imports and the two vi.mock lines every route spec opens with, as the svelte-tests rule prescribes
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { RequestLink } from '#lib/requestLink.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asAdmin, failed, fixture, forTesting, live, off, pending } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
// jscpd:ignore-end

interface SetupOptions {
	admin?: boolean;
	read?: RequestLink;
	readStatus?: number;
	putResponse?: () => Response;
}

/*
 * `puts` is every body the screen sent: "which way did she turn it?" is
 * the behavior the switch exists to produce.
 */
async function setup({ admin = false, read = live, readStatus = 200, putResponse }: SetupOptions = {}) {
	Object.assign(pageState, toPageState(admin ? { ...fixture, ...asAdmin } : fixture));
	const puts: unknown[] = [];
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
		if (init?.method === 'PUT') {
			puts.push(JSON.parse(String(init.body)));
			return Promise.resolve(putResponse ? putResponse() : jsonResponse(live));
		}
		return Promise.resolve(jsonResponse(readStatus === 200 ? read : { message: 'The request link could not be read' }, readStatus));
	});
	await render(Page, {});
	return { puts };
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('request link settings screen', () => {
	it('shows an Owner the link and the snippet once the page is live, and the switch on', async () => {
		await setup();

		await expect.element(testPage.getByRole('switch', { name: 'Request link' })).toBeChecked();
		await expect.element(testPage.getByText('On and live')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: live.linkUrl })).toHaveAttribute('href', live.linkUrl);
		await expect.element(testPage.getByText(live.snippet, { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Last changed by Anne-Marie Ochieng-Whitfield', { exact: false })).toBeVisible();
	});

	it('says why the link exists on the screen', async () => {
		await setup();

		await expect.element(testPage.getByText('The page ends with a link to DoulaCloud.', { exact: false })).toBeVisible();
	});

	it('turns the link on, and says the page is not live yet', async () => {
		const { puts } = await setup({ read: off, putResponse: () => jsonResponse(pending) });

		await testPage.getByRole('switch', { name: 'Request link' }).click();

		expect(puts).toEqual([{ enabled: true }]);
		await expect.element(testPage.getByText('Your request link is on.', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('On, being published')).toBeVisible();
		expect(testPage.getByText(live.snippet, { exact: true }).elements()).toHaveLength(0);
	});

	it('turns the link off', async () => {
		const { puts } = await setup({ putResponse: () => jsonResponse(off) });

		await testPage.getByRole('switch', { name: 'Request link' }).click();

		expect(puts).toEqual([{ enabled: false }]);
		await expect.element(testPage.getByText('Your request link is off.', { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('switch', { name: 'Request link' })).not.toBeChecked();
	});

	it('says what the BFF refused with when the switch cannot be saved', async () => {
		await setup({ putResponse: () => jsonResponse({ message: 'Could not save the request link' }, 500) });

		await testPage.getByRole('switch', { name: 'Request link' }).click();

		await expect.element(testPage.getByText('Could not save the request link')).toBeVisible();
	});

	it('shows an Admin the state and the link and no switch', async () => {
		await setup({ admin: true });

		await expect.element(testPage.getByText('On and live')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: live.linkUrl })).toBeVisible();
		expect(testPage.getByRole('switch').elements()).toHaveLength(0);
		await expect.element(testPage.getByText('Only a Practice Owner can turn this on or off.')).toBeVisible();
	});

	it('gives no link while the page is being published, and offers to check again', async () => {
		await setup({ read: pending });

		await expect.element(testPage.getByText('On, being published')).toBeVisible();
		expect(testPage.getByRole('link', { name: live.linkUrl }).elements()).toHaveLength(0);

		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse(live)));
		await testPage.getByRole('button', { name: 'Check again' }).click();

		await expect.element(testPage.getByText('On and live')).toBeVisible();
	});

	it('says a test Practice has no published page, whatever state the page holds, with no link', async () => {
		await setup({ read: { ...forTesting, state: 'live', linkUrl: live.linkUrl, snippet: live.snippet } });

		await expect.element(testPage.getByText('On, not published')).toBeVisible();
		await expect.element(testPage.getByText('not published on doula.cloud', { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('switch', { name: 'Request link' })).toBeChecked();
		expect(testPage.getByText('being published', { exact: false }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: live.linkUrl }).elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: 'Check again' }).elements()).toHaveLength(0);
	});

	it('says the same of a test Practice whose page is still pending', async () => {
		await setup({ read: forTesting });

		await expect.element(testPage.getByText('On, not published')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Check again' }).elements()).toHaveLength(0);
	});

	it('does not promise a live page when a test Practice turns the link on', async () => {
		const { puts } = await setup({ read: { ...forTesting, enabled: false, state: 'off' }, putResponse: () => jsonResponse(forTesting) });

		await testPage.getByRole('switch', { name: 'Request link' }).click();

		expect(puts).toEqual([{ enabled: true }]);
		await expect.element(testPage.getByText('Your request link is on.', { exact: true })).toBeVisible();
	});

	it('says why the page could not be loaded, with no link', async () => {
		await setup({ read: failed });

		await expect.element(testPage.getByText('We could not load your page: the site answered 404 for this page.', { exact: false })).toBeVisible();
		expect(testPage.getByRole('link', { name: live.linkUrl }).elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('button', { name: 'Check again' })).toBeVisible();
	});

	it('says so when the link cannot be read', async () => {
		await setup({ readStatus: 500 });

		await expect.element(testPage.getByText('The request link could not be read')).toBeVisible();
	});
});
