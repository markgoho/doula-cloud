import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import payerRates from '#lib/payerRates.json';
import { formatPageTitle } from '#lib/product.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';
import definition from './search.js';

const services = payerRates.payers.find(({ id }) => id === 'medicaid-ny')?.services ?? [];

function paysAtMost(region: string): string {
	let cents = 0;
	for (const { limits, rates } of services) {
		const count = limits.find((limit) => limit.kind === 'count' && limit.per === 'pregnancy');
		cents += (count?.max ?? 0) * (rates.findLast((offered) => offered.region === region)?.cents ?? 0);
	}
	return `$${Math.round(cents / 100).toLocaleString('en-US')}`;
}

describe('/doula-medicaid-billing (ADR-0088)', () => {
	it('is a search page at its own address, indexed, titled for what a doula searches, with one h1', async () => {
		await render(PageInLayout, { page: Page });
		expect(searchPages).toContainEqual(definition);
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.headline })).toBeVisible();
		expect(document.title).toBe(formatPageTitle('Medicaid billing software for doulas in New York'));
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/doula-medicaid-billing'
		);
		await expectTheSiteFooter();
	});

	it('says that billing is not on yet before it lists what it does (R7)', async () => {
		await render(Page);
		const text = document.body.textContent;
		expect(text).toContain("it isn't on yet");
		expect(text.indexOf("it isn't on yet")).toBeLessThan(text.indexOf('Choose the visits'));
	});

	it('gives what New York Medicaid pays, as the rates file has it', async () => {
		await render(Page);
		const nyc = paysAtMost('nyc');
		const rest = paysAtMost('rest-of-state');
		await expect
			.element(testPage.getByText(`up to ${nyc} for one pregnancy in New York City, and up to ${rest} in the rest`, { exact: false }))
			.toBeVisible();
	});

	it('names each plan the rates file can send a claim to', async () => {
		await render(Page);
		const plans = payerRates.payers.filter(({ id }) => id.startsWith('mmc-ny-'));
		await expect.element(testPage.getByText(`these ${plans.length} plans:`, { exact: false })).toBeVisible();
	});

	it('says what it does not do (R7)', async () => {
		await render(Page);
		for (const line of [
			"DoulaCloud can't make Medicaid pay you sooner, and it doesn't enroll you.",
			"It doesn't send claims to private insurance."
		]) {
			await expect.element(testPage.getByText(line, { exact: false })).toBeVisible();
		}
	});

	it('prints the price from the Terms, and asks for one thing', async () => {
		await render(Page);
		const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
		await expect.element(testPage.getByText(`A Credit is ${price}.`, { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Join the waitlist', exact: true }))
			.toHaveAttribute('href', '#waitlist');
		await expect.element(testPage.getByRole('button', { name: 'Add me to the list' })).toBeVisible();
	});
});
