import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { toPageState } from '../../../routeFixture.js';
import { fixture, requests } from './page.fixture.js';
import { defined } from '#testing/defined.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-start -- vi.mock is hoisted per file, so each spec of a route restates the same module mocks
vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
const takeOutcome = vi.hoisted(() => vi.fn<() => string | undefined>(() => {}));
vi.mock('#lib/outcome.js', () => ({ takeOutcome }));

// jscpd:ignore-end

const { practiceId } = fixture.params;
const first = defined(requests[0]);
const second = defined(requests[1]);

beforeEach(async () => {
	apiFetchWithSession.mockReset();
	await testPage.viewport(1440, 900);
});

async function setup(...pages: object[]) {
	for (const body of pages) apiFetchWithSession.mockResolvedValueOnce(jsonResponse(body));
	await render(Page);
}

describe('the Consultation Requests inbox', () => {
	it('names each waiting request, with the day it arrived, and links it to its own page', async () => {
		await setup({ items: requests, hasMore: false });

		const row = testPage.getByRole('link', { name: second.name });
		await expect.element(row).toBeVisible();
		await expect
			.element(row)
			.toHaveAttribute('href', `/practices/${practiceId}/consultation-requests/${second.requestId}`);
		await expect.element(row).toHaveTextContent(/Dec 2/);
		expect(testPage.getByRole('table').elements()).toHaveLength(0);
		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/consultation-requests`);
	});

	it('keeps a replied request in the list, saying so, with the day of the reply', async () => {
		await setup({
			items: [first, { ...second, repliedAt: '2026-12-03T15:00:00Z', repliedByName: 'Renata Alvarez' }],
			hasMore: false
		});

		await expect.element(testPage.getByRole('link', { name: second.name })).toHaveTextContent(/Replied by Renata Alvarez, Dec 3/);
		await expect.element(testPage.getByRole('link', { name: first.name })).toBeVisible();
	});

	it('says what the act that sent the reader here did', async () => {
		takeOutcome.mockReturnValueOnce('Request dismissed');
		await setup({ items: [], hasMore: false });

		await expect.element(testPage.getByText('Request dismissed')).toBeVisible();
	});

	it('says so when nobody is waiting', async () => {
		await setup({ items: [], hasMore: false });

		await expect.element(testPage.getByText('No requests waiting')).toBeVisible();
	});

	it('loads the next page on request', async () => {
		await setup({ items: [first], hasMore: true, nextCursor: 'next' }, { items: [second], hasMore: false });

		await testPage.getByRole('button', { name: 'Show more' }).click();

		await expect.element(testPage.getByRole('link', { name: second.name })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenLastCalledWith(
			`/api/practices/${practiceId}/consultation-requests?cursor=next`
		);
	});
});
