import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { toPageState } from '../../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { respond } from '../page.fixture.js';
import Page from './TestContractSetting.svelte';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-start -- the module mocks every route spec installs, which vi.mock hoists only from the spec itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const navigation = vi.hoisted(() => ({ before: [] as ((navigation: unknown) => void)[] }));
vi.mock('$app/navigation', () => ({
	beforeNavigate: (callback: (navigation: unknown) => void) => {
		navigation.before.push(callback);
	},
	afterNavigate: vi.fn(),
	goto: vi.fn(),
	invalidateAll: vi.fn(),
	replaceState: vi.fn()
}));
// jscpd:ignore-end

const template = {
	prose: ['The opening.', '## Dates of care', 'The dates.', '## Your fee', 'The fee.'].join('\n\n'),
	isStarting: false
};

const press = (name: string | RegExp) => testPage.getByRole('button', { name }).first().click();

async function moveDown() {
	await press(/^Dates of care/);
	await press('Move Dates of care down');
}

async function add() {
	await press('Add a section');
	await press(/^Canceling/);
}

async function remove() {
	await press(/^Dates of care/);
	await press('Remove Dates of care');
}

function leave() {
	const cancel = vi.fn();
	const to = { url: new URL('https://example.test/practices/practice-1/settings/rates') };
	for (const callback of navigation.before) callback({ type: 'link', willUnload: false, from: { url: pageState.url }, to, cancel });
	return cancel;
}

beforeEach(async () => {
	sessionStorage.clear();
	navigation.before.length = 0;
	Object.assign(pageState, toPageState(fixture));
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(path.endsWith('/contract-template') ? jsonResponse(template) : respond(path))
	);
	await render(Page, {});
	await expect.element(testPage.getByRole('button', { name: /^Dates of care/ })).toBeVisible();
});

describe('leaving the Contract with sections changed by a button', () => {
	it('lets a move through when nothing changed', () => {
		expect(leave()).not.toHaveBeenCalled();
	});

	it.each([
		{ act: 'moved', change: moveDown },
		{ act: 'added', change: add },
		{ act: 'removed', change: remove }
	])('asks first when a section was $act', async ({ change }) => {
		await change();

		await expect.poll(() => leave().mock.calls.length).toBe(1);
		await expect.element(testPage.getByRole('heading', { name: 'Leave without saving?' })).toBeVisible();
	});

	it('lets a move through once the change is saved', async () => {
		await moveDown();
		await press('Save');
		await expect.element(testPage.getByText('Terms saved.', { exact: false })).toBeVisible();

		expect(leave()).not.toHaveBeenCalled();
	});
});
