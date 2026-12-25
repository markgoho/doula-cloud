import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

describe('/compare (#3070)', () => {
	it('lists the comparisons only, is indexed, and names itself canonical', async () => {
		await render(PageInLayout, { page: Page });
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'DoulaCloud compared with other tools' }))
			.toBeVisible();
		const hrefs = testPage
			.getByRole('main')
			.getByRole('link')
			.elements()
			.map((link) => link.getAttribute('href'))
			.filter((href) => !href?.startsWith('/ask'));
		expect(hrefs.filter((href) => href !== '/').length).toBeGreaterThan(0);
		expect(hrefs.every((href) => href === '/' || href?.startsWith('/compare/'))).toBe(true);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/compare'
		);
		expect(document.title).toBe('DoulaCloud compared with other tools — DoulaCloud');
		await expectTheSiteFooter();
	});
});
