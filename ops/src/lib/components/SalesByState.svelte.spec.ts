import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import SalesByState from './SalesByState.svelte';

function answering(status: number, body: unknown) {
	return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

const none = { lastYearSales: 0, lastYearAmountCents: 0, registered: false, nearTaxLine: false };

beforeEach(async () => {
	await page.viewport(1440, 900);
});

describe('SalesByState', () => {
	it('shows each state’s sales and amounts, and which one to look into', async () => {
		const fetcher = answering(200, {
			year: 2027,
			states: [
				{ ...none, state: 'NY', sales: 160, amountCents: 320_000, registered: true },
				{ ...none, state: 'OH', sales: 150, amountCents: 300_000, lastYearSales: 2, lastYearAmountCents: 4000, nearTaxLine: true },
				{ ...none, state: 'NJ', sales: 1, amountCents: 2000 },
				{ ...none, sales: 3, amountCents: 6000 }
			]
		});

		await render(SalesByState, { fetcher, onsignedout: vi.fn() });

		const table = page.getByRole('table', { name: 'Credit sales by state' });
		await expect.element(table.getByRole('row', { name: 'NY 160 $3,200.00 0 $0.00 Collected' })).toBeVisible();
		await expect
			.element(table.getByRole('row', { name: 'OH 150 $3,000.00 2 $40.00 Check the state’s rule' }))
			.toBeVisible();
		await expect.element(table.getByRole('row', { name: 'NJ 1 $20.00 0 $0.00', exact: true })).toBeVisible();
		await expect.element(table.getByRole('row', { name: 'No US state 3 $60.00' })).toBeVisible();
		await expect.element(table.getByRole('columnheader', { name: 'Sales in 2026' })).toBeVisible();
		expect(fetcher).toHaveBeenCalledWith('/api/credits/by-state', { credentials: 'include' });
	});

	it('says when nothing has been sold', async () => {
		await render(SalesByState, { fetcher: answering(200, { year: 2027, states: [] }), onsignedout: vi.fn() });

		await expect.element(page.getByText('No Credits sold in 2026 or 2027')).toBeVisible();
	});

	it('hands back to sign-in when the session has ended', async () => {
		const onsignedout = vi.fn();

		await render(SalesByState, { fetcher: answering(401, {}), onsignedout });

		await expect.poll(() => onsignedout).toHaveBeenCalled();
	});
});
