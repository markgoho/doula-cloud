import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

describe('the 404 page (#3070)', () => {
	it('says the page is not here, links on, and is noindexed', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
		await expect
			.element(testPage.getByRole('main').getByRole('link', { name: 'home page' }))
			.toHaveAttribute('href', '/');
		await expect
			.element(testPage.getByRole('main').getByRole('link', { name: 'resources' }))
			.toHaveAttribute('href', '/resources');
		await expect
			.element(testPage.getByRole('main').getByRole('link', { name: 'hello@doula.cloud' }))
			.toHaveAttribute('href', 'mailto:hello@doula.cloud');
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
		expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
		await expectTheSiteFooter();
	});
});
