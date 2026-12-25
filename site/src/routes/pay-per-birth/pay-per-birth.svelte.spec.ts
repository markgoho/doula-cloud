import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';
import definition from './search.js';

const version = versionInForce(TERMS, new Date());
const price = creditPriceForCopy(version);

describe('/pay-per-birth (#3088)', () => {
	it('is registered as a search page, so the sitemap and the index list it', () => {
		expect(searchPages).toContainEqual(definition);
		expect(definition.path).toBe('/pay-per-birth');
	});

	it('is indexable, with its own canonical and a description that prints the price', async () => {
		await render(Page);
		expect(document.title).toBe(`${definition.title} — DoulaCloud`);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/pay-per-birth'
		);
		expect(definition.description).toContain(`${price} for each birth you take on.`);
	});

	it('opens on the reader, and keeps the plain title for search (ADR-0088)', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 1, name: definition.headline })).toBeVisible();
		expect(definition.title).toBe('Doula software you pay for by the birth');
		await expect.element(testPage.getByText("you're looking for the birth plan", { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('DoulaCloud opens in January 2027.', { exact: true })).toBeVisible();
	});

	// The price is the one the Terms in force state, so a rise changes this
	// page with no edit to it (#1841).
	it('prints every amount from the Terms in force', async () => {
		await render(Page);
		await expect.element(testPage.getByText(`A Credit is ${price}. One Credit covers one birth`, { exact: false })).toBeVisible();
		await expect.element(testPage.getByText(`${price} for each birth you take on.`, { exact: false })).toBeVisible();
		await expect
			.element(
				testPage.getByText(
					`Six births is ${creditPriceForCopy(version, 6)}. Twelve is ${creditPriceForCopy(version, 12)}.`,
					{ exact: false }
				)
			)
			.toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: `What ${price} buys` })).toBeVisible();
	});

	it('says the price is the same whatever the doula charges, and what a card payment costs (#3945)', async () => {
		await render(Page);
		await expect.element(testPage.getByText(`It's ${price} a birth whatever you charge.`, { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByText('When a client pays you by card, the card processor charges you its fee.', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'its fee' }))
			.toHaveAttribute('href', 'https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral');
	});

	it('says who a monthly plan suits better, and what is missing', async () => {
		await render(Page);
		await expect.element(testPage.getByText('a monthly plan might cost you less', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('remind a client about a late invoice', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText("You can't import clients", { exact: false })).toBeVisible();
	});

	it('states the refund and links the support page for the whole rule', async () => {
		await render(Page);
		await expect.element(testPage.getByText("I'll refund any Credit you've bought and haven't used", { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'the support page' })).toHaveAttribute('href', '/support');
		await expect.element(testPage.getByRole('heading', { level: 2, name: "I'm Mark" })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'hello@doula.cloud' }))
			.toHaveAttribute('href', 'mailto:hello@doula.cloud');
		await expect.element(testPage.getByText('the three years only applies to refunds', { exact: false })).toBeVisible();
	});

	it('asks for one thing, a name on the waitlist', async () => {
		await render(Page);
		await expect.element(testPage.getByText("Put your name down and I'll write to you when it opens.", { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Join the waitlist' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Join the waitlist' })).toHaveAttribute('href', '#waitlist');
		expect(document.querySelectorAll('#waitlist form')).toHaveLength(1);
	});

	it('says nothing about free Credits for each further doula, or a limit', async () => {
		await render(Page);
		const text = document.body.textContent;
		expect(text).not.toMatch(/\b(the first|unlike|all in one)\b/i);
		expect(text).not.toMatch(/each further doula|each additional doula/i);
		expect(text).not.toMatch(/costs nothing|charged nothing|adds no charge|nothing in a month|I don't (need|ask)/i);
	});

	it('carries the site footer and no second contentinfo', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
		await expect.element(testPage.getByRole('contentinfo').getByRole('link', { name: 'Guides' })).toBeVisible();
	});
});
