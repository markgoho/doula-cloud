import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PriceBill from './PriceBill.svelte';

async function setup({ price = '$20', nothing = '$0' } = {}) {
	await render(PriceBill, { price, nothing });
}

describe('PriceBill (#284)', () => {
	it('is a table with a caption, one row for each line of the bill', async () => {
		await setup();
		await expect.element(testPage.getByRole('table', { name: 'What you pay' })).toBeVisible();
		for (const row of [
			'Your first client $0',
			'Your second client $0',
			'Your third client $0',
			'Each client after that $20',
			'A month when you take on no new client $0',
			'Every feature Included'
		]) {
			await expect.element(testPage.getByRole('row', { name: row })).toBeVisible();
		}
	});

	it('prints the amounts it is given and types none of its own', async () => {
		await setup({ price: '$25', nothing: '$0.00' });
		await expect.element(testPage.getByRole('row', { name: 'Each client after that $25' })).toBeVisible();
		await expect.element(testPage.getByRole('row', { name: 'Your first client $0.00' })).toBeVisible();
	});

	it('says sales tax is added, in the foot', async () => {
		await setup();
		await expect.element(testPage.getByText('Sales tax is added where it applies.')).toBeVisible();
	});
});
