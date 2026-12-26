import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { sinceLaunch } from '#lib/searchPage.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';
import { counts, formatCount, newest, otherAddresses, stateRows, type RegisterCounts } from './registers.js';
import definition from './search.js';

describe('/how-many-doulas (#3093)', () => {
	it('is registered as a search page, so the sitemap and the index list it', () => {
		expect(searchPages).toContainEqual(definition);
		expect(definition.path).toBe('/how-many-doulas');
		expect(definition.updated).toBe(sinceLaunch(counts.ranOn));
	});

	it('is indexable, with its own canonical', async () => {
		await render(Page);
		expect(document.title).toBe(`${definition.title} — DoulaCloud`);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/how-many-doulas'
		);
	});

	it('prints the national counts from the data file', async () => {
		await render(Page);
		const table = testPage.getByRole('table').first();
		await expect.element(table).toBeVisible();
		const text = table.element().textContent;
		expect(text).toContain(formatCount(counts.totals.individuals.any));
		expect(text).toContain(formatCount(counts.totals.organizations.primary));
	});

	it('has a table of each state with column and row headers, and a total that matches the data', async () => {
		await render(Page);
		const table = testPage.getByRole('table', { name: /by state or territory/ });
		await expect.element(table).toBeVisible();
		const element = table.element();
		expect(element.querySelectorAll(':scope thead th[scope="col"]').length).toBe(5);
		expect(element.querySelectorAll(':scope tbody th[scope="row"]').length).toBeGreaterThan(40);
		expect(element.querySelector(':scope tfoot')?.textContent).toContain(formatCount(counts.totals.individuals.any));
	});

	it('states the method, the exact query, each caveat and how often it is rerun', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'How I counted' })).toBeVisible();
		expect(document.body.textContent).toContain('taxonomy_description=Doula');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'What this count leaves out' })).toBeVisible();
		await expect.element(testPage.getByText('active NPIs only', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('practicing today', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('I run the count once a year.', { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'email me' }))
			.toHaveAttribute('href', 'mailto:hello@doula.cloud');
		await expect.element(testPage.getByText("If you'd like the script", { exact: false })).toBeVisible();
		expect(document.body.textContent).not.toContain('github.com/markgoho');
	});

	it('says the Medicaid directory reading was in a browser, self-reported and fee-for-service only', async () => {
		await render(Page);
		await expect.element(testPage.getByText('459 rows and 458 different NPIs', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('self-reported', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('these counts come from the page opened in my browser', { exact: false })).toBeVisible();
	});

	it('links each source with the date it was read', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Sources' })).toBeVisible();
		const hrefs = new Set([...document.querySelectorAll('a')].map((a) => a.getAttribute('href')));
		const sources = definition.sources ?? [];
		expect(sources.length).toBeGreaterThan(0);
		for (const source of sources) {
			expect(hrefs.has(source.url)).toBe(true);
		}
	});

	it('never counts DoulaCloud users and makes no comparison claim', async () => {
		await render(Page);
		const text = document.body.textContent;
		expect(text).not.toMatch(/\b(the only|unlike|all in one|one place)\b/i);
		expect(text).not.toMatch(/\d[\d,]* (doulas|practices|users|clients) (use|are using|have joined|signed up)/i);
		expect(text).not.toMatch(/waitlist/i);
	});

	it('carries the site footer and no second contentinfo', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});

const tally = (any: number, primary: number) => ({ any, primary });
const entry = (a: number): RegisterCounts['totals'] => ({ organizations: tally(a, a), individuals: tally(a, a) });

describe('the data helpers', () => {
	it('newest picks the latest dated file', () => {
		const older = { ...counts, ranOn: '2026-01-01' };
		expect(
			newest({ '../x/doula-registers-2026-01-01.json': older, '../x/doula-registers-2026-12-11.json': counts }).ranOn
		).toBe(counts.ranOn);
		expect(() => newest({})).toThrow('No doula-registers-');
	});

	it('names states, drops codes with no name, and sums them as other addresses', () => {
		const byState = { NY: entry(2), AE: entry(1), SEOUL: entry(3) };
		expect(stateRows(byState).map((r) => r.name)).toEqual(['New York']);
		expect(otherAddresses(byState).individuals.any).toBe(4);
	});

	it('formats a count with thousands separators', () => {
		expect(formatCount(22_183)).toBe('22,183');
	});
});
