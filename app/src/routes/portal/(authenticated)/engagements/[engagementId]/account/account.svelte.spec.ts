import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { toApiResponder, toPageState } from '../../../../../routeFixture.js';
import { session } from '../sign-in-address/page.fixture.js';
import { person } from '../share-care/page.fixture.js';
import { asSharedWith, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const pushPermission = vi.hoisted(() => vi.fn<() => NotificationPermission>());
vi.mock('#lib/pushRegistration.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/pushRegistration.js')>()),
	pushPermission
}));

const HOME = '/portal/engagements/engagement-1';
const row = (name: string) => page.getByRole('link', { name });

/**
Draws the page; `answers` replaces the fixture's own answer for a path that ends with its key.
*/
async function setup(answers: Record<string, () => Response> = {}, screen = fixture) {
	Object.assign(pageState, toPageState(screen));
	const usual = toApiResponder(screen);
	apiFetchWithSession.mockImplementation((path: string) => {
		const answer = Object.entries(answers).find(([end]) => path.endsWith(end));
		return answer ? Promise.resolve(answer[1]()) : usual(path);
	});
	await render(Page);
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	pushPermission.mockReset();
	pushPermission.mockReturnValue('default');
	sessionStorage.clear();
});

describe('the Client-portal Account page', () => {
	it('has a row for each thing to set, with what it is now', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible();
		await expect.element(row(`Share your care ${person.name}`)).toHaveAttribute('href', `${HOME}/share-care`);
		await expect.element(row('Notifications Off')).toHaveAttribute('href', `${HOME}/notifications`);
		await expect.element(row(`Email you sign in with ${session.signInAddress}`)).toHaveAttribute('href', `${HOME}/sign-in-address`);
	});

	it('says when nobody shares the care, and when this device gets notifications', async () => {
		pushPermission.mockReturnValue('granted');
		await setup({
			'/support-person': () => jsonResponse({}),
			'/notification-preference': () => jsonResponse({ enabled: true })
		});

		await expect.element(row('Share your care Nobody')).toBeVisible();
		await expect.element(row('Notifications On for this device')).toBeVisible();
	});

	it('says Off where notifications are wanted and this device does not allow them', async () => {
		await setup({ '/notification-preference': () => jsonResponse({ enabled: true }) });

		await expect.element(row('Notifications Off')).toBeVisible();
	});

	it('gives a person the care is shared with the address alone, and asks for nothing else', async () => {
		await setup({}, { ...fixture, ...asSharedWith });

		await expect.element(row(`Email you sign in with ${session.signInAddress}`)).toBeVisible();
		expect(page.getByRole('main').getByRole('link').elements().length).toBeLessThanOrEqual(1);
		expect(row('Notifications').elements()).toHaveLength(0);
		expect(row('Share your care').elements()).toHaveLength(0);
		expect(apiFetchWithSession.mock.calls.map(([path]) => path)).toEqual(['/api/portal/session']);
	});

	it.each(['/session', '/notification-preference'])('says so when %s is refused', async (path) => {
		await setup({ [path]: () => jsonResponse({ code: 'INTERNAL', message: 'It broke.' }, 500) });

		await expect.element(page.getByRole('alert')).toBeVisible();
		expect(row('Notifications').elements()).toHaveLength(0);
	});
});
