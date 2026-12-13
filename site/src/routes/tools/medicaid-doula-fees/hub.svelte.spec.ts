import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../../PageInLayout.svelte';
import { STATE_FEES } from '#lib/medicaidFeeStates.js';
import Page from './+page.svelte';

describe('/tools/medicaid-doula-fees (#3326)', () => {
	it('links every state and DC, grouped by whether Medicaid pays', async () => {
		await render(PageInLayout, { page: Page });
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'What Medicaid pays a doula, state by state' }))
			.toBeVisible();
		const links = [...document.querySelectorAll('main a[href^="/tools/medicaid-doula-fees/"]')];
		expect(links).toHaveLength(STATE_FEES.length);
		await expect.element(testPage.getByRole('heading', { name: 'Medicaid pays doulas, and the rate is here' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'New York' })).toHaveAttribute('href', '/tools/medicaid-doula-fees/new-york');
		await expect
			.element(testPage.getByRole('link', { name: 'District of Columbia' }))
			.toHaveAttribute('href', '/tools/medicaid-doula-fees/district-of-columbia');
		expect(document.querySelectorAll('form')).toHaveLength(0);
	});
});
