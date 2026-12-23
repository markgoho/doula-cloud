import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import { cheaperClients, dollars } from './comparison.js';
import Doulado from './doulado/+page.svelte';
import { comparison as douladoComparison } from './doulado/comparison.js';
import douladoDefinition from './doulado/search.js';
import Dubsado from './dubsado/+page.svelte';
import { comparison as dubsadoComparison } from './dubsado/comparison.js';
import dubsadoDefinition from './dubsado/search.js';
import HoneyBook from './honeybook/+page.svelte';
import { comparison as honeybookComparison } from './honeybook/comparison.js';
import honeybookDefinition from './honeybook/search.js';

const price = creditPriceForCopy(versionInForce(TERMS, new Date()));

const PAGES = [
	{ path: '/compare/honeybook', Page: HoneyBook, definition: honeybookDefinition, comparison: honeybookComparison },
	{ path: '/compare/dubsado', Page: Dubsado, definition: dubsadoDefinition, comparison: dubsadoComparison },
	{ path: '/compare/doulado', Page: Doulado, definition: douladoDefinition, comparison: douladoComparison }
];

describe.each(PAGES)('$path (#3085)', ({ path, Page, definition, comparison }) => {
	it('is registered as a search page, so the sitemap and the index list it', () => {
		expect(searchPages).toContainEqual(definition);
		expect(definition.path).toBe(path);
	});

	it('is indexable, with its own canonical', async () => {
		await render(Page);
		expect(document.title).toBe(`${definition.title} | DoulaCloud`);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			`https://doula.cloud${path}`
		);
	});

	it('says DoulaCloud opens in January 2027 and the other tool is open today', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.title })).toBeVisible();
		await expect.element(testPage.getByText(`${comparison.tool} is open today.`, { exact: false }).first()).toBeVisible();
		await expect.element(testPage.getByText('DoulaCloud opens in January 2027.', { exact: false }).first()).toBeVisible();
	});

	it('has a section on where the other tool is the better pick, and one on where DoulaCloud may fit', async () => {
		await render(Page);
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: `Where ${comparison.tool} is the better pick` }))
			.toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Where DoulaCloud may fit' })).toBeVisible();
	});

	it('gives each outside fact its source link and the day it was read', async () => {
		await render(Page);
		for (const fact of comparison.facts) {
			const link = [...document.querySelectorAll('a')].find(
				(anchor) => anchor.getAttribute('href') === comparison.sources[fact.source]?.url
			);
			expect(link, `a link for "${fact.text}"`).toBeDefined();
		}
		const text = document.body.textContent.replaceAll(/\s+/g, ' ');
		expect(text).toContain('checked on December 11, 2026');
		expect(text).toContain('Facts rechecked each quarter, next by March 11, 2027.');
	});

	it('links out with no utm_* value and no referrer (#4247)', async () => {
		await render(Page);
		const links = [...document.querySelectorAll('a')].filter(
			({ href, hostname }) => href.startsWith('http') && hostname !== location.hostname && hostname !== 'doula.cloud'
		);
		expect(links.length).toBeGreaterThan(comparison.facts.length);
		expect(
			links.filter((link) => link.search.includes('utm_') || !link.relList.contains('noreferrer')).map((link) => link.outerHTML)
		).toEqual([]);
	});

	it('prints the Credit price and the break-even from the Terms in force', async () => {
		await render(Page);
		await expect.element(testPage.getByText(`${price} for each birth you take on. That's one Credit`, { exact: false })).toBeVisible();
		for (const flat of comparison.flatPrices) {
			const cheaper = cheaperClients(flat.yearly, dollars(price));
			expect(document.body.textContent).toContain(`Up to ${cheaper} births a year cost less on DoulaCloud`);
		}
	});

	it('says what DoulaCloud does for a practice, with the pages that say more', async () => {
		await render(Page);
		for (const label of ['Birth plans.', "Your client's side.", 'On call.', 'Contractors.', 'Paying a contractor.']) {
			await expect.element(testPage.getByText(label, { exact: true })).toBeVisible();
		}
		await expect.element(testPage.getByRole('link', { name: 'More on the price' })).toHaveAttribute('href', '/pay-per-client');
		await expect
			.element(testPage.getByRole('link', { name: 'How on-call works' }))
			.toHaveAttribute('href', '/doula-on-call-schedule');
		await expect
			.element(testPage.getByRole('link', { name: 'More on working with contractor doulas' }))
			.toHaveAttribute('href', '/contractor-doulas');
	});

	it('sets what the other tool says about teams beside DoulaCloud on adding a doula', async () => {
		await render(Page);
		expect(document.body.textContent).toContain("adding another doula to your practice doesn't change what you pay");
	});

	it('uses none of the words ADR-0048 refuses', async () => {
		await render(Page);
		const text = document.body.textContent;
		expect(text).not.toMatch(/\b(the only|the first|unlike|all in one|one place)\b/i);
	});

	it('carries the site footer and no second contentinfo', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});
