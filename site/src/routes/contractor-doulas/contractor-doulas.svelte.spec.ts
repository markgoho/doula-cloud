import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';
import definition from './search.js';

describe('/contractor-doulas (#3090)', () => {
	it('is registered as a search page, so the sitemap and the index list it', () => {
		expect(searchPages).toContainEqual(definition);
		expect(definition.path).toBe('/contractor-doulas');
	});

	it('is indexable at its own address, with one h1 and the site footer', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.headline })).toBeVisible();
		expect(document.title).toBe(`${definition.title} — DoulaCloud`);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/contractor-doulas'
		);
		await expectTheSiteFooter();
	});

	it('says what is built, with a heading for each part', async () => {
		await render(Page);
		for (const name of [
			'When a birth has nobody on call',
			'Every client your agency has',
			'Put the fee in writing before the yes',
			'When two doulas share a birth',
			'What a contractor can see',
			'Paying a contractor',
			'What each doula has to do',
			'What it costs',
			'If you have births under way now',
			"What it doesn't do",
			'Who built DoulaCloud',
			'Join the waitlist'
		]) {
			await expect.element(testPage.getByRole('heading', { level: 2, name })).toBeVisible();
		}
	});

	it('says what it cannot do beside what it can', async () => {
		await render(Page);
		for (const line of [
			"It can't tell you who's already at a birth",
			"DoulaCloud doesn't pay the doulas you work with.",
			"You can't import clients from a spreadsheet or another tool."
		]) {
			await expect.element(testPage.getByText(line, { exact: false })).toBeVisible();
		}
	});

	it('prints the price from the Terms', async () => {
		await render(Page);
		const version = versionInForce(TERMS, new Date());
		await expect.element(testPage.getByText(`A Credit is ${creditPriceForCopy(version)}, and`, { exact: false })).toBeVisible();
		await expect.element(testPage.getByText(`five births is ${creditPriceForCopy(version, 5)}`, { exact: false })).toBeVisible();
	});

	it('links the contractor pay calculator', async () => {
		await render(Page);
		await expect
			.element(testPage.getByRole('link', { name: 'contractor doula pay calculator', exact: true }))
			.toHaveAttribute('href', '/tools/contractor-doula-pay');
	});

	it('gives no tax, legal or classification advice and makes no comparison claim', async () => {
		await render(Page);
		const text = document.body.textContent.replaceAll(/\s+/g, ' ');
		expect(text).toContain("I can't tell you whether a doula is a contractor");
		expect(text).not.toMatch(/\b(the only|unlike|all in one|one place)\b/i);
		expect(text).not.toMatch(/\b(IRS|W-?9|1099|misclassif\w*|payroll)\b/i);
	});

	it('asks for one thing, a name on the waitlist', async () => {
		await render(Page);
		await expect
			.element(testPage.getByRole('link', { name: 'Join the waitlist', exact: true }))
			.toHaveAttribute('href', '#waitlist');
		await expect.element(testPage.getByText("Put your name down and I'll write to you when it opens.", { exact: false })).toBeVisible();
	});
});
