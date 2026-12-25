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

	it('opens on the headline and says when DoulaCloud opens', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.headline })).toBeVisible();
		await expect.element(testPage.getByText('it opens in January 2027.', { exact: false }).first()).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Join the waitlist', exact: true }))
			.toHaveAttribute('href', '#waitlist');
	});

	it('makes its own case first, and then says when to pick the other tool (ADR-0069)', async () => {
		await render(Page);
		const headings = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		const costs = 'You pay for births, not months';
		const first = comparison.isPriceFirst ? [costs, comparison.needs.heading] : [comparison.needs.heading, costs];
		expect(headings.slice(0, 4)).toEqual([
			...first,
			'Try it on your next client',
			`When to pick ${comparison.tool} instead`
		]);
	});

	it('links to no site but this one (ADR-0069)', async () => {
		await render(Page);
		const outside = [...document.querySelectorAll('a')].filter(
			({ href, hostname }) => href.startsWith('http') && hostname !== location.hostname && hostname !== 'doula.cloud'
		);
		expect(outside.map((link) => link.outerHTML)).toEqual([]);
	});

	it('says where its facts are from and the day they were checked', async () => {
		await render(Page);
		expect(document.body.textContent.replaceAll(/\s+/g, ' ')).toContain(
			`What this page says about ${comparison.tool} is from its own website, checked on December 25, 2026.`
		);
	});

	it('prints the Credit price and the break-even from the Terms in force', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText(`DoulaCloud is ${price} for each birth you take on.`, { exact: false }))
			.toBeVisible();
		const breakEven = cheaperClients(comparison.yearly, dollars(price)) + 1;
		const text = document.body.textContent.replaceAll(/\s+/g, ' ');
		expect(text).toContain(`If you take on ${breakEven} births a year or more`);
		expect(text).toContain(`In your first year it costs less from ${breakEven + 3}, because`);
	});

	it('says what the other tool charges, and that a second doula costs no more here', async () => {
		await render(Page);
		expect(comparison.charges).toContain(`$${comparison.yearly}`);
		await expect.element(testPage.getByText(comparison.charges)).toBeVisible();
		expect(document.body.textContent).toContain("adding another doula to your practice doesn't change what you pay");
	});

	it('leads on to the page that says more about each reason', async () => {
		await render(Page);
		const more = comparison.needs.points.flatMap((point) => point.more ?? []);
		expect(more.length).toBeGreaterThan(0);
		for (const { href, text } of [...more, { href: '/pay-per-birth', text: 'How paying by the birth works' }]) {
			await expect.element(testPage.getByRole('link', { name: text, exact: true })).toHaveAttribute('href', href);
		}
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
