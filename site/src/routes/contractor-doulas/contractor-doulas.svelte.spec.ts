import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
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
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.title })).toBeVisible();
		expect(document.title).toBe(`${definition.title} | DoulaCloud`);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/contractor-doulas'
		);
		await expectTheSiteFooter();
	});

	it('says what is built, with a heading for each part', async () => {
		await render(Page);
		for (const name of [
			'Contractor or employee',
			'Offering a birth',
			'What a contractor can see',
			'The agreed fee',
			'Paying a contractor',
			'Set up your practice'
		]) {
			await expect.element(testPage.getByRole('heading', { level: 2, name })).toBeVisible();
		}
		await expect.element(testPage.getByText('The contractor has seven days to accept or decline.')).toBeVisible();
		await expect.element(testPage.getByText("A contractor can't see what you charge the client either.", { exact: false })).toBeVisible();
	});

	it('says plainly that DoulaCloud does not pay a doula, in the description and the body', async () => {
		await render(Page);
		expect(definition.description).toContain("DoulaCloud doesn't pay your doulas");
		await expect.element(testPage.getByText("DoulaCloud doesn't pay your doulas", { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByText('DoulaCloud sends no money to a doula.', { exact: false }))
			.toBeVisible();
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

	it('asks for one thing, Start, and takes no analytics tag', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Set up your practice' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start' })).toHaveAttribute('href', 'https://app.doula.cloud/signup');
		expect(document.querySelector('form')).toBeNull();
		expect(document.head.querySelector('script[src*="pirsch"]')).toBeNull();
	});
});
