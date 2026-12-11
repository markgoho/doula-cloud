import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { toPageState } from '../../../routeFixture.js';
import { fixture, requests } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

// jscpd:ignore-start -- vi.mock is hoisted per file, so each spec of a route restates the same module mocks
vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
const takeOutcome = vi.hoisted(() => vi.fn<() => string | undefined>(() => {}));
vi.mock('#lib/outcome.js', () => ({ takeOutcome }));

// jscpd:ignore-end

const { practiceId } = fixture.params;
const [first, second] = requests;

beforeEach(async () => {
	apiFetchWithSession.mockReset();
	await testPage.viewport(1440, 900);
});

async function setup(...pages: object[]) {
	for (const body of pages) apiFetchWithSession.mockResolvedValueOnce(jsonResponse(body));
	await render(Page);
}

describe('the Consultation Requests inbox', () => {
	it('names each waiting request and links it to its own page', async () => {
		await setup({ items: requests, hasMore: false });

		const row = testPage.getByRole('link', { name: second!.name });
		await expect.element(row).toBeVisible();
		await expect
			.element(row)
			.toHaveAttribute('href', `/practices/${practiceId}/consultation-requests/${second!.requestId}`);
		await expect.element(testPage.getByRole('cell', { name: second!.email })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/consultation-requests`);
	});

	it('shows the day each request will be deleted', async () => {
		await setup({ items: [first], hasMore: false });

		await expect.element(testPage.getByRole('columnheader', { name: 'Deleted on' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: /Mar 1, 2027/ })).toBeVisible();
	});

	it('says what the act that sent the reader here did', async () => {
		takeOutcome.mockReturnValueOnce('Request dismissed. Its details are deleted.');
		await setup({ items: [], hasMore: false });

		await expect.element(testPage.getByText('Request dismissed. Its details are deleted.')).toBeVisible();
	});

	it('says so when nobody is waiting', async () => {
		await setup({ items: [], hasMore: false });

		await expect.element(testPage.getByText('No consultation requests are waiting.')).toBeVisible();
	});

	it('loads the next page on request', async () => {
		await setup({ items: [first], hasMore: true, nextCursor: 'next' }, { items: [second], hasMore: false });

		await testPage.getByRole('button', { name: /load more/i }).click();

		await expect.element(testPage.getByRole('link', { name: second!.name })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenLastCalledWith(
			`/api/practices/${practiceId}/consultation-requests?cursor=next`
		);
	});
});
