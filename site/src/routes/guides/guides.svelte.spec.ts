import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

describe('/guides (#3255)', () => {
	it('lists the guides only, is indexed, and names itself canonical', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Guides for doulas' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Software for agencies with contractor doulas' }))
			.toHaveAttribute('href', '/contractor-doulas');
		expect(
			testPage
				.getByRole('main')
				.getByRole('link')
				.elements()
				.filter((link) => link.getAttribute('href')?.startsWith('/tools/'))
		).toHaveLength(0);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/guides'
		);
		expect(document.title).toBe('Guides for doulas — DoulaCloud');
		await expectTheSiteFooter();
	});
});
