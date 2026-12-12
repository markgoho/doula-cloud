import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

describe('/resources (#3082)', () => {
	it('is indexed once a search page exists, and groups its pages by section (#3255)', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Resources' })).toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Guides' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Tools' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Compare' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Doula software you pay for by the client' }))
			.toHaveAttribute('href', '/pay-per-client');
		await expect
			.element(testPage.getByRole('link', { name: 'Scheduling on-call and backup coverage for births' }))
			.toHaveAttribute('href', '/doula-on-call-schedule');
		await expectTheSiteFooter();
	});
});
