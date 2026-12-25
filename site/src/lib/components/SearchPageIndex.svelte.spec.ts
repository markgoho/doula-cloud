import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { defineSearchPage } from '#lib/searchPage.js';
import SearchPageIndex from './SearchPageIndex.svelte';

const pages = [
	defineSearchPage({ path: '/tools/a-fixture', title: 'A fixture', description: 'First.', updated: '2026-12-01' }),
	defineSearchPage({ path: '/compare/b-fixture', title: 'B fixture', description: 'Second.', updated: '2026-12-09' })
];

describe('SearchPageIndex (#3082)', () => {
	it('lists each page with its description, and is indexable', async () => {
		await render(SearchPageIndex, { pages });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Resources' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'A fixture' })).toHaveAttribute('href', '/tools/a-fixture');
		await expect.element(testPage.getByRole('link', { name: 'B fixture' })).toHaveAttribute('href', '/compare/b-fixture');
		await expect.element(testPage.getByText('Second.')).toBeVisible();
		await expect.element(testPage.getByText('Last updated')).toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/resources'
		);
	});

	it('takes its own title and canonical path (#3070)', async () => {
		await render(SearchPageIndex, { pages, title: 'Another index', path: '/tools' });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Another index' })).toBeVisible();
		expect(document.title).toBe('Another index — DoulaCloud');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://doula.cloud/tools');
	});

	it('is noindexed, with nothing to list but the way to /ask, and no closing line, when there is no page', async () => {
		await render(SearchPageIndex, { pages: [] });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Resources' })).toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
		expect(testPage.getByRole('link').elements().filter((link) => !/^\/(?:ask.*)?$/.test(String(link.getAttribute('href'))))).toHaveLength(0);
		expect(testPage.getByText('Last updated').elements()).toHaveLength(0);
	});
});
