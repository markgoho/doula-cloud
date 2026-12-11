import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

describe('/tools (#3070)', () => {
	it('lists the tools only, is indexed, and names itself canonical', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Free tools for doulas' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'A due date planner that shows which months are full' }))
			.toHaveAttribute('href', '/tools/due-date-capacity');
		expect(
			testPage
				.getByRole('main')
				.getByRole('link')
				.elements()
				.filter((link) => link.getAttribute('href')?.startsWith('/compare'))
		).toHaveLength(0);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/tools'
		);
		expect(document.title).toBe('Free tools for doulas | DoulaCloud');
		await expectTheSiteFooter();
	});
});
