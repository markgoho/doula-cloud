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
		expect(document.title).toBe(`${definition.title} — DoulaCloud`);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			`https://doula.cloud${path}`
		);
	});

	it('says when DoulaCloud opens, and that the other tool can be started today', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.headline })).toBeVisible();
		await expect
			.element(testPage.getByText('You want to start today. DoulaCloud opens in January 2027.'))
			.toBeVisible();
	});

	it('says who should pick the other tool first, and then who should pick DoulaCloud (ADR-0088)', async () => {
		await render(Page);
		const headings = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		expect(headings.slice(0, 7)).toEqual([
			`Pick ${comparison.tool} if`,
			'Pick DoulaCloud if',
			'What a year costs',
			`What ${comparison.tool} says about itself`,
			'What DoulaCloud does',
			"What DoulaCloud doesn't do",
			'If you change your mind'
		]);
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
		expect(text).toContain('checked on December 25, 2026');
		expect(text).toContain('I check these facts again every three months, next by March 25, 2027.');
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
		await expect.element(testPage.getByText(`DoulaCloud is ${price} for each birth you take on.`, { exact: false })).toBeVisible();
		for (const flat of comparison.flatPrices) {
			const cheaper = cheaperClients(flat.yearly, dollars(price));
			expect(document.body.textContent).toContain(`Up to ${cheaper} births a year cost less on DoulaCloud`);
		}
		const lowest = cheaperClients(Math.min(...comparison.flatPrices.map(({ yearly }) => yearly)), dollars(price));
		expect(document.body.textContent).toContain(`You take on ${lowest + 1} births a year or more`);
	});

	it('leads on to the page for each reason to pick DoulaCloud', async () => {
		await render(Page);
		for (const [name, href] of [
			['On call and backups', '/doula-on-call-schedule'],
			['Getting paid', '/doula-payment-schedule'],
			['Working with contractors', '/contractor-doulas'],
			['How paying by the birth works', '/pay-per-birth']
		] as const) {
			await expect.element(testPage.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
		}
		await expect
			.element(testPage.getByRole('link', { name: 'Join the waitlist', exact: true }))
			.toHaveAttribute('href', '#waitlist');
	});

	it('sets what the other tool says about teams beside DoulaCloud on adding a doula', async () => {
		await render(Page);
		expect(document.body.textContent).toContain("adding another doula to your practice doesn't change what you pay");
	});

	it('uses none of the words ADR-0088 keeps barred', async () => {
		await render(Page);
		const text = document.body.textContent;
		expect(text).not.toMatch(/\b(the only|the first|unlike|all in one|one place)\b/i);
	});

	it('carries the site footer and no second contentinfo', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});
