import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { formatPageTitle } from '#lib/product.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';
import definition from './search.js';

describe('/postpartum-doula-hours (ADR-0088)', () => {
	it('is a search page at its own address, indexed, with a plain title and one h1', async () => {
		await render(PageInLayout, { page: Page });
		expect(searchPages).toContainEqual(definition);
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.headline })).toBeVisible();
		expect(document.title).toBe(formatPageTitle(definition.title));
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/postpartum-doula-hours'
		);
		await expectTheSiteFooter();
	});

	it('has a heading for each part', async () => {
		await render(Page);
		for (const name of [
			'Agree on the hours first',
			'Before you drive home',
			'When the hours run low',
			'Bill for the nights you worked',
			'Your house notes',
			"What it doesn't do",
			'What it costs',
			'Join the waitlist'
		]) {
			await expect.element(testPage.getByRole('heading', { level: 2, name })).toBeVisible();
		}
	});

	it('says what it does not do (R7)', async () => {
		await render(Page);
		for (const line of [
			"DoulaCloud doesn't refund hours nobody used.",
			"DoulaCloud also doesn't send texts or track who's on call for postpartum care"
		]) {
			await expect.element(testPage.getByText(line, { exact: false })).toBeVisible();
		}
	});

	it('prints the price from the Terms, and asks for one thing', async () => {
		await render(Page);
		const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
		await expect.element(testPage.getByText(`Postpartum care you sell on its own is ${price}, however many weeks or hours it runs.`, { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Join the waitlist', exact: true }))
			.toHaveAttribute('href', '#waitlist');
		await expect.element(testPage.getByRole('button', { name: 'Add me to the list' })).toBeVisible();
	});
});
