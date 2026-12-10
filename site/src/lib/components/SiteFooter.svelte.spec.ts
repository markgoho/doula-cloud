import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SiteFooter from './SiteFooter.svelte';

describe('SiteFooter and the pricing page (#284)', () => {
	it('lists its links in the order docs/copy/home-page.md gives', async () => {
		await render(SiteFooter, { hasResources: false });
		const names = testPage
			.getByRole('link')
			.elements()
			.map((link) => link.textContent);
		expect(names).toEqual(['Pricing', 'Support', 'Terms of Service', 'Privacy Policy', 'hello@doula.cloud']);
		await expect.element(testPage.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect
			.element(testPage.getByRole('link', { name: 'hello@doula.cloud' }))
			.toHaveAttribute('href', 'mailto:hello@doula.cloud');
	});
});

describe('SiteFooter and the search page index (#3082)', () => {
	it('links the index once there is a search page', async () => {
		await render(SiteFooter, { hasResources: true });
		await expect.element(testPage.getByRole('link', { name: 'Resources' })).toHaveAttribute('href', '/resources');
	});

	it('does not link the index while there is none', async () => {
		await render(SiteFooter, { hasResources: false });
		expect(testPage.getByRole('link', { name: 'Resources' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('link', { name: 'Support' })).toBeVisible();
	});

	it('defaults to the site as built, which has a search page', async () => {
		await render(SiteFooter);
		await expect.element(testPage.getByRole('link', { name: 'Resources' })).toHaveAttribute('href', '/resources');
	});
});
