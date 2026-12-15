// jscpd:ignore-start -- the route spec preamble every screen spec declares for itself: imports, the $app/state mock and the fixture's page
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './ClaimPaymentsScreen.svelte';
import { toPageState } from '../../../routeFixture.js';
import { data, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

// jscpd:ignore-end

describe('the insurance payments screen', () => {
	it('shows each deposit under its payer, day and trace number with the Claims it paid', async () => {
		render(Page, { data });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Insurance payments' })).toBeVisible();
		await expect.element(testPage.getByText('2 deposits from 2 payers')).toBeVisible();
		await expect.element(testPage.getByText('Trace number TRN-2', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Paid in part')).toBeVisible();
		await expect.element(testPage.getByText('Taken back')).toBeVisible();
		await expect.element(testPage.getByText('−$43.75').first()).toBeVisible();
		const link = testPage.getByRole('link', { name: /Nadia Haddad/ });
		await expect.element(link).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-2/claims/claim-2');
	});

	it('says so when no payer has paid yet', async () => {
		render(Page, { data: { ...data, items: [], depositCount: 0, payers: [], totalCents: 0 } });

		await expect.element(testPage.getByText(/No payer has paid a Claim yet/)).toBeVisible();
	});

	it('waits with a labeled placeholder while the read runs', async () => {
		render(Page, { isReading: true });

		await expect.element(testPage.getByLabelText('Loading your insurance payments')).toBeVisible();
	});

	it('offers to try a failed read again', async () => {
		const onRetry = vi.fn(async () => {});
		render(Page, { hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText('Your insurance payments did not load.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it('shows more deposits on request, and says when they did not load', async () => {
		render(Page, { data: { ...data, hasMore: true, nextCursor: 'c1' } });
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...data, items: [{ ...data.items[1]!, traceNumber: 'TRN-9' }], hasMore: false })
		);
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		await expect.element(testPage.getByText('Trace number TRN-9')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/claim-payments?cursor=c1');

		render(Page, { data: { ...data, hasMore: true, nextCursor: 'c2' } });
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse('bad', 500));
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		await expect.element(testPage.getByText('More deposits did not load. Try again.')).toBeVisible();
	});
});
