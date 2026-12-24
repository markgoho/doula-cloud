/*
 * A Staff member's own Offers inbox, by the state of its one read: a
 * failed first read is said on its own, not over an empty inbox, and a
 * failed re-read after an answer leaves the inbox drawn.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toApiResponder, toPageState } from '../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { apiFetchWithSession, pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const accept = () => testPage.getByRole('button', { name: 'Accept' }).first();

function alone() {
	const data = pageState.data as { session: Record<string, unknown> };
	pageState.data = { ...data, session: { ...data.session, hasOtherStaff: false } };
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe("a Staff member's own Offers inbox", () => {
	it('draws the inbox once its read lands', async () => {
		apiFetchWithSession.mockImplementation(toApiResponder(fixture));
		await render(Page, {});

		await expect.element(accept()).toBeVisible();
	});

	describe('where nobody else is on Staff (#3129)', () => {
		it('says so in one line and links to the Overview when she holds no Offer', async () => {
			const original = pageState.data;
			alone();
			apiFetchWithSession.mockResolvedValue(jsonResponse({ items: [] }));
			await render(Page, {});

			await expect.element(testPage.getByText('No one else is on Staff here, so there are no offers.')).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'Back to Overview' }))
				.toHaveAttribute('href', `/practices/${fixture.params.practiceId}`);
			pageState.data = original;
		});

		it('still draws the inbox when she holds an Offer', async () => {
			const original = pageState.data;
			alone();
			apiFetchWithSession.mockImplementation(toApiResponder(fixture));
			await render(Page, {});

			await expect.element(accept()).toBeVisible();
			pageState.data = original;
		});
	});

	it('says a failed first read on its own, with no inbox under it', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ message: 'The inbox is down' }, 503));
		await render(Page, {});

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('The inbox is down');
		expect(accept().query()).toBeNull();
	});

	it('keeps the inbox drawn when the re-read after an answer fails', async () => {
		let reads = 0;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (init?.method === 'POST') {
				return Promise.resolve(
					jsonResponse({ offerId: 'offer-1', state: 'accepted', engagementId: 'engagement-1', engagementKind: 'birth', clientName: 'P' })
				);
			}
			reads += 1;
			// The first load is one read for each of the three groups.
			return reads <= 3 ? toApiResponder(fixture)(path) : Promise.resolve(jsonResponse({ message: 'Down' }, 503));
		});
		await render(Page, {});

		await accept().click();

		await expect.element(testPage.getByText('Down')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Your offers' })).toBeVisible();
	});
});
