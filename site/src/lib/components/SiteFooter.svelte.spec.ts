import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SiteFooter from './SiteFooter.svelte';

const page = (path: string) => ({ path, title: 'A title', description: 'A description.', updated: '2026-12-12' });

describe('SiteFooter and the site sections (#3255)', () => {
	it('links each section that has a page, in the sections order', async () => {
		await render(SiteFooter, { pages: [page('/compare/a'), page('/tools/b'), page('/a-guide')] });
		const nav = testPage.getByRole('navigation', { name: 'Sections' });
		const names = nav.getByRole('link').elements().map((link) => link.textContent);
		expect(names).toEqual(['Guides', 'Tools', 'Compare']);
		await expect.element(nav.getByRole('link', { name: 'Tools' })).toHaveAttribute('href', '/tools');
	});

	it('names no section while there is no search page', async () => {
		await render(SiteFooter, { pages: [] });
		expect(testPage.getByRole('navigation', { name: 'Sections' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('link', { name: 'Support' })).toBeVisible();
	});

	it('links Pricing and the founder\'s address with the legal pages', async () => {
		await render(SiteFooter, { pages: [] });
		await expect.element(testPage.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect
			.element(testPage.getByRole('link', { name: 'hello@doula.cloud' }))
			.toHaveAttribute('href', 'mailto:hello@doula.cloud');
	});

	it('links the Q&A and Help just before Support (ADR-0085, ADR-0087)', async () => {
		await render(SiteFooter, { pages: [] });
		await expect.element(testPage.getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
		const names = testPage.getByRole('listitem').elements().map((item) => item.textContent);
		expect(names.slice(0, 4)).toEqual(['Pricing', 'Ask a question', 'Help', 'Support']);
	});

	it('defaults to the site as built, which has guides', async () => {
		await render(SiteFooter);
		await expect.element(testPage.getByRole('link', { name: 'Guides' })).toHaveAttribute('href', '/guides');
	});
});
