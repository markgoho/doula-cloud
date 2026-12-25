import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../routeFixture.js';
import { fixture, items } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

async function setup(
	respond: (path: string) => Response | Promise<Response> = toApiResponder(fixture),
	url = fixture.url,
	session: Record<string, unknown> = {}
) {
	const state = toPageState(fixture);
	Object.assign(pageState, state, {
		url: new URL(url),
		data: { ...state.data, session: { ...(state.data as { session: object }).session, ...session } }
	});
	apiFetchWithSession.mockImplementation(respond);
	await render(Page, {});
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
});

describe("The Practice's whole activity (#2006, #3624)", () => {
	it('draws each entry as a title, whom it concerns, its value, then who and when, under its day', async () => {
		await testPage.viewport(1440, 900);
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Activity' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: /^Aug 1(, 2026)?$/ })).toBeVisible();
		const moved = testPage.getByRole('listitem').filter({ hasText: 'Visit moved' });
		await expect.element(moved.getByText('Persephone Adeyemi-Wollstonecraft')).toBeVisible();
		await expect.element(moved.getByText(/Aug 3(, 2026)?, 1:00pm$/)).toBeVisible();
		await expect.element(moved.getByText(/Aug 4(, 2026)?, 10:00am$/)).toBeVisible();
		await expect.element(testPage.getByText('Care Plan changed 4 times')).toBeVisible();
		await expect.element(testPage.getByText('16 Clients: who owe money')).toBeVisible();
		await expect.element(testPage.getByText('$1,250.00, by card')).toBeVisible();
		await expect.element(testPage.getByText('DoulaCloud, 9:00am')).toBeVisible();
	});

	it('makes a title that opens something a link to it, and leaves one that only happened plain', async () => {
		await testPage.viewport(1440, 900);
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Visit moved' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#visit-visit-1');
		await expect.element(testPage.getByRole('link', { name: 'Payment failed' })).toBeVisible();
		await expect.element(testPage.getByText('Two-factor authentication optional')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Two-factor authentication optional' })).not.toBeInTheDocument();
	});

	it('narrows by kind and by person in the address', async () => {
		await testPage.viewport(1440, 900);
		await setup();

		const money = testPage.getByRole('link', { name: 'Money', exact: true });
		await expect.element(money).toHaveAttribute('href', '/practices/practice-1/activity?kind=money');
		await money.click();
		expect(goto).toHaveBeenCalledWith('/practices/practice-1/activity?kind=money', { reset: false });

		await testPage.getByRole('combobox', { name: 'Done by' }).selectOptions('Marguerite Vandenberg-Whitfield');
		await expect.poll(() => goto.mock.lastCall).toEqual(['/practices/practice-1/activity?person=staff-2', { reset: false }]);
	});

	it('reads the narrowing from the address and offers a pill that lifts the Client', async () => {
		await testPage.viewport(1440, 900);
		await setup(toApiResponder(fixture), 'https://example.test/practices/practice-1/activity?kind=care&client=client-1');

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/activity?kind=care&client=client-1');
		await expect.element(testPage.getByRole('link', { name: 'Care', exact: true })).toHaveAttribute('aria-current', 'true');
		await expect
			.element(testPage.getByRole('checkbox', { name: 'Persephone Adeyemi-Wollstonecraft' }))
			.toHaveAttribute('href', '/practices/practice-1/activity?kind=care');
	});

	it('offers no Doulas and no Done by to a Practice of one', async () => {
		await testPage.viewport(1440, 900);
		await setup(toApiResponder(fixture), fixture.url, { hasOtherStaff: false });

		await expect.element(testPage.getByRole('link', { name: 'Care', exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Doulas', exact: true })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('combobox', { name: 'Done by' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(expect.stringContaining('/staff'));
	});

	// Only an Owner and an Admin may read an entry this pill keeps.
	it.each([
		{ who: 'an Owner', roles: ['owner'], pills: 1 },
		{ who: 'an Admin', roles: ['admin'], pills: 1 },
		{ who: 'a Doula', roles: ['doula'], pills: 0 }
	])('draws $pills Practice pill for $who', async ({ roles, pills }) => {
		await testPage.viewport(1440, 900);
		await setup(toApiResponder(fixture), fixture.url, { roles });

		await expect.element(testPage.getByRole('link', { name: 'Care', exact: true })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Practice', exact: true }).elements()).toHaveLength(pills);
	});

	it('loads the next page when asked, and says so when it cannot', async () => {
		await testPage.viewport(1440, 900);
		const next = { ...items[0], id: 'activity-9', subjectName: 'Camille Boyd', createdAt: '2026-07-20T14:00:00Z' };
		let isRefused = true;
		await setup((path) => {
			if (path.includes('/staff')) return jsonResponse({ members: [], invitations: { items: [], hasMore: false } });
			if (!path.includes('cursor=')) return jsonResponse({ items, hasMore: true, nextCursor: 'cursor-1' });
			return isRefused ? jsonResponse('no', 500) : jsonResponse({ items: [next], hasMore: false });
		});

		await testPage.getByRole('button', { name: 'Load more' }).click();
		await expect.element(testPage.getByText('We could not load more activity.')).toBeVisible();

		isRefused = false;
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByText('Camille Boyd')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/activity?cursor=cursor-1');
		await expect.element(testPage.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('names a Platform operator as the person with DoulaCloud (#2480)', async () => {
		await testPage.viewport(1440, 900);
		const operatorRow = { ...items[4], actorKind: 'operator', actorName: 'Mark Goho at DoulaCloud' };
		await setup(() => jsonResponse({ items: [operatorRow], hasMore: false }));

		await expect.element(testPage.getByText('Mark Goho at DoulaCloud, 10:00am')).toBeVisible();
	});

	it('says nothing has happened, or that nothing matches a narrowing', async () => {
		await setup(() => jsonResponse({ items: [], hasMore: false }));
		await expect.element(testPage.getByText('Nothing has happened yet.')).toBeVisible();
	});

	it('says no matches when a narrowing holds nothing', async () => {
		await setup(() => jsonResponse({ items: [], hasMore: false }), 'https://example.test/practices/practice-1/activity?kind=money');
		await expect.element(testPage.getByText('No matches')).toBeVisible();
	});

	it('says so when the activity cannot be read', async () => {
		await setup(() => jsonResponse('not permitted to read this', 403));

		await expect.element(testPage.getByText('not permitted to read this')).toBeVisible();
	});
});
