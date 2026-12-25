// jscpd:ignore-start -- the imports and the two vi.mock lines every route spec opens with, as the svelte-tests rule prescribes
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { toApiResponder, toPageState, type RouteFixture } from '../../../../routeFixture.js';
import { connected, fixture, notOn, off, offAsAdmin, turnedOff } from './page.fixture.js';
import Page from './+page.svelte';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

interface SetupOptions {
	subject?: Partial<RouteFixture>;
	refusal?: string;
	/**
	What the list reads once something was sent.
	*/
	after?: unknown;
}

async function setup({ subject = {}, refusal, after }: SetupOptions = {}) {
	const shown = { ...fixture, ...subject } as RouteFixture;
	Object.assign(pageState, toPageState(shown));
	const read = toApiResponder(shown);
	const sent: { path: string; method: string; body?: unknown }[] = [];
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method !== undefined) {
			const body = bodyText(init);
			sent.push({ path, method: init.method, ...(body && { body: JSON.parse(body) as unknown }) });
			return Promise.resolve(refusal ? jsonResponse({ message: refusal }, 409) : jsonResponse('', 204));
		}
		if (sent.length > 0 && after !== undefined && path.endsWith('/assistants')) return Promise.resolve(jsonResponse(after));
		return read(path);
	});
	await render(Page, {});
	return { sent };
}

const base = '/api/practices/practice-1/assistants';

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('AI assistants in Settings', () => {
	it('lists each one, who connected it and when it was last used, and the address to give another', async () => {
		await setup();

		await expect.element(testPage.getByText(connected.address)).toBeVisible();
		await expect.element(testPage.getByText('Anne-Marie Ochieng-Whitfield').first()).toBeInTheDocument();
		await expect.element(testPage.getByText('Not used yet').first()).toBeInTheDocument();
	});

	it('links each Suggestion waiting to the page that shows it', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: /Contract terms.*From Claude/ }))
			.toHaveAttribute('href', '/practices/practice-1/settings/suggestions/contract_terms');
		await expect
			.element(testPage.getByRole('link', { name: /Care Plan questions/ }))
			.toHaveAttribute('href', '/practices/practice-1/settings/suggestions/care_plan');
	});

	it('disconnects one after asking, and says so', async () => {
		const { sent } = await setup({ after: { ...connected, items: connected.items.slice(1) } });

		await testPage.getByRole('button', { name: 'Disconnect', exact: true }).first().click();
		await testPage.getByRole('dialog', { name: 'Disconnect Claude?' }).getByRole('button', { name: 'Disconnect' }).click();

		await expect.element(testPage.getByText('Claude disconnected.')).toBeVisible();
		expect(sent).toEqual([{ path: `${base}/connection-1`, method: 'DELETE' }]);
	});

	it('keeps the question open and says why when one could not be disconnected', async () => {
		await setup({ refusal: 'Try again in a minute' });

		await testPage.getByRole('button', { name: 'Disconnect', exact: true }).first().click();
		const dialog = testPage.getByRole('dialog', { name: 'Disconnect Claude?' });
		await dialog.getByRole('button', { name: 'Disconnect' }).click();

		await expect.element(dialog.getByText('Try again in a minute')).toBeVisible();
	});

	it('lets an Owner turn them off for everyone, after asking', async () => {
		const { sent } = await setup({ after: turnedOff });

		await testPage.getByRole('button', { name: 'Turn off AI assistants' }).click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'Turn off AI assistants' }).click();

		await expect.element(testPage.getByText('AI assistants are off, and none is connected.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Turn on AI assistants' })).toBeVisible();
		expect(sent).toEqual([{ path: `${base}/allowed`, method: 'PUT', body: { allowed: false } }]);
	});

	it('lets an Owner turn them on again', async () => {
		const { sent } = await setup({ subject: off, after: { ...connected, items: [] } });

		await testPage.getByRole('button', { name: 'Turn on AI assistants' }).click();

		await expect.element(testPage.getByText('AI assistants are on.')).toBeVisible();
		await expect.element(testPage.getByText('No assistants connected')).toBeVisible();
		expect(sent).toEqual([{ path: `${base}/allowed`, method: 'PUT', body: { allowed: true } }]);
	});

	it('says why they could not be turned on', async () => {
		await setup({ subject: off, refusal: 'Try again in a minute' });

		await testPage.getByRole('button', { name: 'Turn on AI assistants' }).click();

		await expect.element(testPage.getByText('Try again in a minute')).toBeVisible();
	});

	it('gives an Admin no way to turn them on or off', async () => {
		await setup({ subject: offAsAdmin });

		await expect.element(testPage.getByText(/An Owner can turn them on/)).toBeVisible();
		expect(testPage.getByRole('button', { name: /AI assistants/ }).elements()).toHaveLength(0);
	});

	it('says they are not on yet, and asks for nothing', async () => {
		await setup({ subject: notOn });

		await expect.element(testPage.getByText("AI assistants aren't on for your Practice yet.")).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
