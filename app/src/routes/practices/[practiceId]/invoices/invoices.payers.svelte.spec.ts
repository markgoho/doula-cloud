/*
 * #3477: what payers paid, beside what Clients paid, for the same period.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './InvoicesScreen.svelte';
import type { ClaimPaymentsPage } from '#lib/claimPayments.js';
import { toPageState } from '../../../routeFixture.js';
// jscpd:ignore-start -- vi.mock is hoisted per file, so each spec of this screen restates the same module mocks
import { data, fixture, inPeriod } from './page.fixture.js';
import { apiFetchWithSession, goto, pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	invalidate: vi.fn(),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	replaceState: vi.fn(),
	snapshot: vi.fn()
}));
if (!customElements.get('center-l')) registerLayoutPrimitives();
// jscpd:ignore-end

const payments: ClaimPaymentsPage = {
	items: [],
	hasMore: false,
	totalCents: 14_375,
	depositCount: 2,
	payers: [
		{ payerName: 'New York Medicaid', totalCents: 9375, claimCount: 1 },
		{ payerName: 'Excellus', totalCents: 5000, claimCount: 2 }
	]
};

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	pageState.url = new URL(fixture.url!);
	pageState.state = {};
	Object.assign(pageState, toPageState(fixture));
});

const withPayers = (extra: Record<string, unknown> = {}, read: ClaimPaymentsPage | undefined = payments) => ({
	data: { ...data, payerPayments: Promise.resolve(read), ...extra }
});

describe('payer payments beside the Invoice totals (#3477)', () => {
	it('shows what payers paid to a Practice no Client has been billed by', async () => {
		render(Page, withPayers({ items: [], totals: undefined }));

		await expect.element(testPage.getByText('Paid by payers so far: $143.75')).toBeVisible();
	});

	it('shows one line per payer, labeled by its name, with a way to the deposits', async () => {
		render(Page, withPayers());

		await expect.element(testPage.getByText('New York Medicaid')).toBeVisible();
		await expect.element(testPage.getByText('Excellus')).toBeVisible();
		await expect.element(testPage.getByText('Paid by payers so far: $143.75')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'See each deposit' })).toHaveAttribute('href', '/practices/practice-1/claim-payments');
	});

	it('words the days the totals are narrowed to and links to the deposits of those days', async () => {
		pageState.url = new URL(inPeriod.url!);

		render(Page, { data: { ...(inPeriod.props!.data as typeof data), payerPayments: Promise.resolve(payments) } });

		await expect.element(testPage.getByText(/Paid by payers Aug 1 to Nov 30, 2026: \$143\.75/)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'See each deposit' }))
			.toHaveAttribute('href', '/practices/practice-1/claim-payments?from=2026-08-01&to=2026-11-30');
	});

	it('draws nothing when no payer has paid, or the read failed', async () => {
		render(Page, withPayers({}, { ...payments, payers: [], totalCents: 0, depositCount: 0 }));
		await expect.element(testPage.getByText('Clients owe').first()).toBeVisible();
		await expect.element(testPage.getByText(/Paid by payers/)).not.toBeInTheDocument();
	});

	it('draws nothing when the read resolved to nothing', async () => {
		render(Page, { data: { ...data, payerPayments: Promise.resolve(undefined) } });
		await expect.element(testPage.getByText('Clients owe').first()).toBeVisible();
		await expect.element(testPage.getByText(/Paid by payers/)).not.toBeInTheDocument();
	});

	it('draws nothing for a Doula, whose read carries no payer payments', async () => {
		render(Page, { data });
		await expect.element(testPage.getByText('Clients owe').first()).toBeVisible();
		await expect.element(testPage.getByText(/Paid by payers/)).not.toBeInTheDocument();
	});
});
