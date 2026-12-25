// jscpd:ignore-start -- the module mocks every route spec of this kind opens with
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import type { PortalVisitList } from '#lib/visitList.js';
import Hub from './+page.svelte';
import '#lib/styles/app.css';
import { toPageState } from '../../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', () => ({ invalidate: vi.fn(() => Promise.resolve()) }));
// jscpd:ignore-end

const mine = { itemId: 'mine', text: 'Car seat', isYours: true, isDone: false };
const open: PortalVisitList = { items: [mine], canAdd: true, hasEnded: false };

/**
The hub over a list that keeps what is written to it, as the BFF does.
*/
async function setup({ list = open, visits, readStatus = 200 }: { list?: PortalVisitList; visits?: unknown[]; readStatus?: number } = {}) {
	Object.assign(pageState, toPageState(fixture));
	let held = list;
	const sent: string[] = [];
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const method = init?.method ?? 'GET';
		if (path.includes('/visit-list')) {
			if (method === 'GET') return Promise.resolve(jsonResponse(readStatus === 200 ? held : { message: 'The service is busy' }, readStatus));
			sent.push(method);
			held = { ...held, items: method === 'DELETE' ? [] : [{ ...mine, text: (JSON.parse(bodyText(init)) as { text: string }).text }] };
			return Promise.resolve(jsonResponse(mine));
		}
		if (visits && path.includes('/visits')) return Promise.resolve(jsonResponse({ items: visits, hasMore: false }));
		return Promise.resolve(fixture.respond!(path));
	});
	await render(Hub);
	return { sent };
}

const list = () => page.getByRole('group', { name: 'To go over' });
const button = (name: string) => list().getByRole('button', { name, exact: true });

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('the list for the next visit, on "Your care"', () => {
	it('adds, changes and removes an item under the next visit', async () => {
		const { sent } = await setup();
		await expect.element(list().getByText('Questions and topics for this visit')).toBeVisible();
		await expect.element(list().getByText('Added by you')).toBeVisible();

		await button('Change: Car seat').click();
		await list().getByLabelText('Change the item').fill('Stroller');
		await button('Save').click();
		await expect.element(list().getByText('Stroller')).toBeVisible();

		await button('Remove: Stroller').click();
		await button('Remove').click();
		await expect.element(list().getByText('Stroller')).not.toBeInTheDocument();

		await button('Add to the list').click();
		await list().getByLabelText('Add to the list').fill('Night feeds');
		await button('Add').click();
		await expect.element(list().getByText('Night feeds')).toBeVisible();
		expect(sent).toEqual(['PUT', 'DELETE', 'POST']);
	});

	it('keeps an item on screen while no visit is planned', async () => {
		await setup({ list: { ...open, canAdd: false }, visits: [] });
		await expect.element(list().getByText('Kept for your next visit')).toBeVisible();
		await expect.element(list().getByText('Car seat')).toBeVisible();
		await expect.element(button('Add to the list')).not.toBeInTheDocument();
	});

	it('draws nothing for an empty list that takes nothing', async () => {
		await setup({ list: { items: [], canAdd: false, hasEnded: true } });
		await expect.element(page.getByRole('heading', { name: 'Your care' })).toBeVisible();
		await expect.element(list()).not.toBeInTheDocument();
	});

	it('says so when the list cannot be read, and draws the rest', async () => {
		await setup({ readStatus: 500 });
		await expect.element(page.getByRole('alert').getByText(SERVICE_PROBLEM)).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Your care' })).toBeVisible();
	});
});
