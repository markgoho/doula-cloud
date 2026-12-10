import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

describe('/resources (#3082)', () => {
	it('is indexable and lists the search pages the site has, and the footer links it', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Resources' })).toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		await expect
			.element(
				testPage.getByRole('main').getByRole('link', { name: 'Paying for doula software by the client, not by the month' })
			)
			.toHaveAttribute('href', '/pay-per-client');
		await expect
			.element(testPage.getByRole('contentinfo').getByRole('link', { name: 'Resources' }))
			.toHaveAttribute('href', '/resources');
		await expectTheSiteFooter();
	});
});
