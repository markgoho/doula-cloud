import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SiteHeader from './SiteHeader.svelte';

const page = (path: string) => ({ path, title: 'A title', description: 'A description.', updated: '2026-12-12' });

describe('SiteHeader', () => {
	it('links the mark and the name home, then Pricing, each section that has a page, Ask, Sign in and Start', async () => {
		await render(SiteHeader, { pages: [page('/compare/a'), page('/tools/b'), page('/a-guide')] });
		await expect.element(testPage.getByRole('link', { name: 'DoulaCloud' })).toHaveAttribute('href', '/');
		const nav = testPage.getByRole('navigation', { name: 'Main' });
		const names = nav.getByRole('link').elements().map((link) => link.textContent);
		expect(names).toEqual(['Pricing', 'Guides', 'Tools', 'Compare', 'Ask', 'Sign in', 'Start']);
		await expect.element(nav.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect.element(nav.getByRole('link', { name: 'Tools' })).toHaveAttribute('href', '/tools');
		await expect.element(nav.getByRole('link', { name: 'Ask' })).toHaveAttribute('href', '/ask');
	});

	it('names no section while there is no search page', async () => {
		await render(SiteHeader, { pages: [] });
		const nav = testPage.getByRole('navigation', { name: 'Main' });
		expect(nav.getByRole('link').elements().map((link) => link.textContent)).toEqual(['Pricing', 'Ask', 'Sign in', 'Start']);
	});

	it('sends Sign in to the app login and Start to the app signup', async () => {
		await render(SiteHeader, { pages: [] });
		await expect
			.element(testPage.getByRole('link', { name: 'Sign in' }))
			.toHaveAttribute('href', 'https://app.doula.cloud/login');
		await expect
			.element(testPage.getByRole('link', { name: 'Start' }))
			.toHaveAttribute('href', 'https://app.doula.cloud/signup');
	});

	it('defaults to the site as built, which has guides', async () => {
		await render(SiteHeader);
		await expect.element(testPage.getByRole('link', { name: 'Guides' })).toHaveAttribute('href', '/guides');
	});

	it('carries the name and no links on a Practice page', async () => {
		await render(SiteHeader, { hasSections: false });
		expect(testPage.getByRole('navigation').elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('link', { name: 'DoulaCloud' })).toBeVisible();
	});
});
