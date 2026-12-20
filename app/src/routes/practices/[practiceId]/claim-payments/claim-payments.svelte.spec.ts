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
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

// jscpd:ignore-end

describe('the payer payments screen', () => {
	it('shows each deposit under its payer, day and trace number with the Claims it paid', async () => {
		await render(Page, { data });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Payer payments' })).toBeVisible();
		await expect.element(testPage.getByText('2 deposits from 2 payers')).toBeVisible();
		await expect.element(testPage.getByText('Trace number TRN-2', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Paid in part')).toBeVisible();
		await expect.element(testPage.getByText('Taken back')).toBeVisible();
		await expect.element(testPage.getByText('−$43.75').first()).toBeVisible();
		const link = testPage.getByRole('link', { name: /Nadia Haddad/ });
		await expect.element(link).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-2/claims/claim-2');
	});

	it('says so when no payer has paid yet', async () => {
		await render(Page, { data: { ...data, items: [], depositCount: 0, payers: [], totalCents: 0 } });

		await expect.element(testPage.getByText(/No payer has paid a Claim yet/)).toBeVisible();
	});

	it('waits with a labeled placeholder while the read runs', async () => {
		await render(Page, { isReading: true });

		await expect.element(testPage.getByLabelText('Loading your payer payments')).toBeVisible();
	});

	it('offers to try a failed read again', async () => {
		const onRetry = vi.fn(async () => {});
		await render(Page, { hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText('Your payer payments did not load.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it('narrows to the days the address names, and keeps them when it shows more', async () => {
		pageState.url = new URL('https://example.test/practices/practice-1/claim-payments?from=2027-03-01&to=2027-03-31');
		await render(Page, { data: { ...data, hasMore: true, nextCursor: 'c1' } });

		await expect.element(testPage.getByText('Payments made in March 2027.')).toBeVisible();
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2027-03-01');
		await expect.element(testPage.getByRole('link', { name: 'Clear days' })).toHaveAttribute('href', '/practices/practice-1/claim-payments');
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ ...data, items: [], hasMore: false }));
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/claim-payments?paidFrom=2027-03-01&paidTo=2027-03-31&cursor=c1'
		);
	});

	it('says no payer paid in the days chosen', async () => {
		pageState.url = new URL('https://example.test/practices/practice-1/claim-payments?from=2027-03-01&to=2027-03-31');
		await render(Page, { data: { ...data, items: [], depositCount: 0, payers: [], totalCents: 0 } });

		await expect.element(testPage.getByText('No payer paid a Claim in March 2027.')).toBeVisible();
	});

	it('shows more deposits on request, and says when they did not load', async () => {
		await render(Page, { data: { ...data, hasMore: true, nextCursor: 'c1' } });
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...data, items: [{ ...data.items[1], traceNumber: 'TRN-9' }], hasMore: false })
		);
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		await expect.element(testPage.getByText('Trace number TRN-9')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/claim-payments?cursor=c1');

		await render(Page, { data: { ...data, hasMore: true, nextCursor: 'c2' } });
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse('bad', 500));
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		await expect.element(testPage.getByText('More deposits did not load. Try again.')).toBeVisible();
	});
});
