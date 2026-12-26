import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { SIGNUP_URL } from '#lib/product.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

const terms = versionInForce(TERMS, new Date());
const price = creditPriceForCopy(terms);

async function setup() {
	return render(Page);
}

describe('/pricing (#284)', () => {
	it('puts the price first, under the heading, from the Terms in force', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 1, name: `${price} a birth, and your first three are free` })).toBeVisible();
		await expect
			.element(testPage.getByText(`A Credit is ${price}. One Credit covers one birth, with the visits before and after it.`, { exact: false }))
			.toBeVisible();
		await expect.element(testPage.getByText('Sales tax is added where it applies.', { exact: false }).first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'What it does' })).toHaveAttribute('href', '/');
	});

	it('works out a year from the price', async () => {
		await setup();
		await expect
			.element(
				testPage.getByText(
					`Six births is ${creditPriceForCopy(terms, 6)}. Twelve is ${creditPriceForCopy(terms, 12)}. In your first year, take ${creditPriceForCopy(terms, 3)} off, because three are free.`
				)
			)
			.toBeVisible();
	});

	it('says another doula and the fee do not change the price (#3766, #3945), and what a card payment costs', async () => {
		await setup();
		await expect
			.element(
				testPage.getByText(
					`It's ${price} however many doulas you have and whatever you charge.`,
					{ exact: false }
				)
			)
			.toBeVisible();
		await expect
			.element(testPage.getByText('Stripe charges you its fee on each payment.', { exact: false }))
			.toBeVisible();
	});

	it('has each section the copy document names, in order', async () => {
		await setup();
		const headings = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		expect(headings).toEqual([
			`What ${price} covers`,
			`When it's another ${price}`,
			'Your first three births are free',
			'What a year costs',
			'Medicaid billing for New York doulas, included in the price',
			'What your clients pay goes to you',
			'If the price goes up',
			'If you change your mind',
			'Questions about DoulaCloud',
			'Try it on your next three births'
		]);
	});

	it('links Stripe\'s fee, the support page for the refund rule, and signup', async () => {
		await setup();
		await expect.element(testPage.getByRole('link', { name: 'its fee' })).toHaveAttribute(
			'href',
			'https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral'
		);
		await expect.element(testPage.getByRole('link', { name: 'the support page' })).toHaveAttribute('href', '/support');
		await expect
			.element(testPage.getByRole('link', { name: 'Take my first three births free' }).first())
			.toHaveAttribute('href', SIGNUP_URL);
		await expect.element(testPage.getByRole('link', { name: 'hello@doula.cloud' }).last()).toHaveAttribute(
			'href',
			'mailto:hello@doula.cloud'
		);
	});

	it('is found and shared with the meta description the copy document gives', async () => {
		await setup();
		const description = `${price} for each birth you take on. Your first three are free. There's no monthly fee.`;
		expect(document.title).toBe('What DoulaCloud costs — DoulaCloud');
		expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(description);
		expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
			'What DoulaCloud costs'
		);
		expect(document.head.querySelector('meta[property="og:description"]')?.getAttribute('content')).toBe(description);
		expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
			'https://doula.cloud/pricing'
		);
		expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
			'https://doula.cloud/social-card.png'
		);
		expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://doula.cloud/pricing');
		expect(document.head.querySelector('script[type="application/ld+json"]')?.textContent).toContain('https://doula.cloud/pricing');
	});

	it('carries the site footer, and one contentinfo landmark', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});
