import { page as testPage } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { defineSearchPage } from '#lib/searchPage.js';
import SearchPageFrame from './SearchPageFrame.svelte';

const fixture = defineSearchPage({
	path: '/tools/fee-fixture',
	title: 'Fee fixture',
	description: 'A fixture, never published.',
	updated: '2026-12-09',
	sources: [
		{ url: 'https://example.com/pricing/doula', title: 'Doula fee schedule', checked: '2026-12-01' },
		{ url: 'https://example.org/', title: 'Birth worker registry', checked: '2026-11-15' }
	]
});

const snippet = (text: string) => createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));
const body = snippet('The body.');

describe('SearchPageFrame (#3082)', () => {
	it('is indexable, with a canonical to its own URL, a title and a description', async () => {
		await render(SearchPageFrame, { page: fixture, children: body });
		expect(document.title).toBe('Fee fixture | DoulaCloud');
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/tools/fee-fixture'
		);
		expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
			'A fixture, never published.'
		);
	});

	it('can be built and kept out of search (#3242)', async () => {
		await render(SearchPageFrame, { page: fixture, isIndexed: false, children: body });
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow');
	});

	it('carries its JSON-LD when it is indexed, and none when it is not (#4336)', async () => {
		const { rerender } = await render(SearchPageFrame, { page: fixture, children: body });
		const selector = 'script[type="application/ld+json"]';
		expect(document.head.querySelector(selector)?.textContent).toContain('https://doula.cloud/tools/fee-fixture');
		await rerender({ isIndexed: false });
		expect(document.head.querySelector(selector)).toBeNull();
	});

	it('carries no analytics tag (ADR-0016)', async () => {
		await render(SearchPageFrame, { page: fixture, children: body });
		expect(document.head.querySelector('script[src*="pirsch"]')).toBeNull();
		expect(document.querySelector('script[src*="pirsch"]')).toBeNull();
	});

	it('has the one h1, the body, and the last-updated line', async () => {
		await render(SearchPageFrame, { page: fixture, children: body });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Fee fixture' })).toBeVisible();
		await expect.element(testPage.getByText('The body.')).toBeVisible();
		await expect.element(testPage.getByText('Last updated')).toBeVisible();
	});

	it('draws a page with a pitch as cards, with the same title, body, sources and closing lines', async () => {
		const pages = [{ path: '/tools/b', title: 'A tool', description: 'What the tool does.', updated: '2026-12-12' }];
		await render(SearchPageFrame, {
			page: { ...fixture, related: ['/tools/b'] },
			pages,
			children: body,
			pitch: snippet('The pitch.'),
			aside: snippet('The aside.')
		});
		await expect.element(testPage.getByRole('main').getByRole('heading', { level: 1, name: 'Fee fixture' })).toBeVisible();
		for (const text of ['The pitch.', 'The aside.', 'The body.', 'Last updated December 9, 2026.']) {
			await expect.element(testPage.getByText(text)).toBeVisible();
		}
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Sources' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Tool A tool' })).toBeVisible();
	});

	it('needs nothing beside the pitch, no sources and no related page', async () => {
		await render(SearchPageFrame, { page: { ...fixture, sources: [] }, children: body, pitch: body });
		expect(testPage.getByRole('heading', { level: 2 }).elements()).toHaveLength(0);
	});

	it('names each source and the day it was checked', async () => {
		await render(SearchPageFrame, { page: fixture, children: body });
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Sources' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Doula fee schedule (example.com)' }))
			.toHaveAttribute('href', 'https://example.com/pricing/doula');
		await expect.element(testPage.getByRole('link', { name: 'Birth worker registry (example.org)' })).toHaveAttribute('href', 'https://example.org/');
		await expect.element(testPage.getByText('Checked on December 1, 2026.')).toBeVisible();
		await expect.element(testPage.getByText('Checked on November 15, 2026.')).toBeVisible();
	});

	it.each([
		['/tools/fee-fixture', false],
		['/compare/fee-fixture', true]
	])('on %s, has source links with noreferrer: %s (#4247)', async (path, isUnannounced) => {
		await render(SearchPageFrame, { page: { ...fixture, path }, children: body });
		const links = [...document.querySelectorAll('a[href^="https://example."]')];
		expect(links.map((link) => link.matches('[rel~="noreferrer"]'))).toEqual([isUnannounced, isUnannounced]);
	});

	it('has no sources block when the page states no outside fact', async () => {
		await render(SearchPageFrame, { page: { ...fixture, sources: undefined }, children: body });
		expect(testPage.getByRole('heading', { level: 2, name: 'Sources' }).elements()).toHaveLength(0);
		expect(testPage.getByText('Checked on', { exact: false }).elements()).toHaveLength(0);
	});

	it('has no sources block for an empty list', async () => {
		await render(SearchPageFrame, { page: { ...fixture, sources: [] }, children: body });
		expect(testPage.getByRole('heading', { level: 2, name: 'Sources' }).elements()).toHaveLength(0);
	});

	it('ends with the related pages it can find, as cards (#3255)', async () => {
		const pages = [{ path: '/tools/b', title: 'A tool', description: 'What the tool does.', updated: '2026-12-12' }];
		await render(SearchPageFrame, {
			page: { ...fixture, related: ['/tools/b', '/doula-legislation'] },
			pages,
			children: body
		});
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Read next' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Tool A tool' })).toHaveAttribute('href', '/tools/b');
		expect(testPage.getByRole('link', { name: 'Legislation' }).elements()).toHaveLength(0);
	});
});
