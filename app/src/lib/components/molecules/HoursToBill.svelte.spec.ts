import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { InvoiceHours } from '#lib/invoiceHours.js';
import HoursToBill from './HoursToBill.svelte';

const hours: InvoiceHours = {
	visits: [
		{ visitId: 'a', kind: 'daytime', minutes: 240, day: '2025-12-03', doulaName: 'Priya Raman' },
		{ visitId: 'b', kind: 'overnight', minutes: 600, doulaName: 'Lena Vasquez' }
	],
	missing: [{ visitId: 'c', day: '2025-12-05', doulaName: 'Priya Raman' }],
	totals: [
		{ kind: 'daytime', minutes: 240, overMinutes: 0, amountCents: 16_000 },
		{ kind: 'overnight', minutes: 600, overMinutes: 120, amountCents: 50_000 }
	],
	hoursCents: 66_000,
	amountCents: 60_000,
	unbilledCents: 60_000
};

async function setup(overrides: Partial<InvoiceHours> = {}) {
	await render(HoursToBill, { hours: { ...hours, ...overrides }, timeZone: 'America/New_York' });
}

describe('HoursToBill', () => {
	it('names each Visit with its hours, day and Doula', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { name: '2 Visits, 14 hours' })).toBeVisible();
		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
		await expect.element(page.getByText('10 hours overnight')).toBeVisible();
		await expect.element(page.getByText('No date')).toBeVisible();
		await expect.element(page.getByText('Lena Vasquez')).toBeVisible();
	});

	it('names a Visit with no length recorded and leads to where it is recorded', async () => {
		await setup();

		await expect.element(page.getByText('No length recorded')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Record the length' })).toHaveAttribute('href', '#hours');
	});

	it('says what each kind comes to, the hours over the Contract, and what the amount was held to', async () => {
		await setup();

		await expect.element(page.getByText('4 hours, $160.00')).toBeVisible();
		await expect.element(page.getByText('10 hours, $500.00')).toBeVisible();
		await expect.element(page.getByText('Overnight over the Contract, not billed')).toBeVisible();
		await expect.element(page.getByText('$660.00')).toBeVisible();
		await expect.element(page.getByText('Left to bill')).toBeVisible();
	});

	it('leaves out the hold where the hours fit what is left', async () => {
		await setup({ amountCents: 66_000, unbilledCents: 90_000 });

		expect(page.getByText('Left to bill').elements()).toHaveLength(0);
	});

	it('gives a contractor the hours and no money', async () => {
		await setup({
			totals: [{ kind: 'any', minutes: 840, overMinutes: 60 }],
			hoursCents: undefined,
			amountCents: undefined,
			unbilledCents: undefined
		});

		await expect.element(page.getByText('Over the Contract, not billed')).toBeVisible();
		expect(document.body.textContent).not.toContain('$');
	});

	it('says there is nothing to bill', async () => {
		await setup({ visits: [], missing: [], totals: [], hoursCents: 0, amountCents: 0 });

		await expect.element(page.getByRole('heading', { name: 'No hours to bill' })).toBeVisible();
		expect(page.getByRole('list').elements()).toHaveLength(0);
	});
});
