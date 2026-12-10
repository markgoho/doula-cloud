import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

describe('/resources (#3082)', () => {
	it('is noindexed while no search page exists, and the footer does not link it', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Resources' })).toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
		expect(testPage.getByRole('contentinfo').getByRole('link', { name: 'Resources' }).elements()).toHaveLength(0);
		await expectTheSiteFooter();
	});
});
