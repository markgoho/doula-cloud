import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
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
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'What DoulaCloud costs' })).toBeVisible();
		await expect
			.element(testPage.getByText(`A Credit is ${price}. One Credit covers your work with one client for one baby.`))
			.toBeVisible();
		await expect.element(testPage.getByText('Sales tax is added where it applies.').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'What it does' })).toHaveAttribute('href', '/');
	});

	it('prints the cost of two clients as twice the price', async () => {
		await setup();
		await expect
			.element(
				testPage.getByText(
					`a month when you take on two clients costs ${creditPriceForCopy(terms, 2)}. A month when you take on none costs nothing.`,
					{ exact: false }
				)
			)
			.toBeVisible();
	});

	it('says the price is the same whatever the doula charges, and what a card payment costs (#3945)', async () => {
		await setup();
		await expect
			.element(
				testPage.getByText(
					`A Credit is ${price} whatever you charge your client. The price isn't a percentage of your fee.`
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
			'When you use a Credit',
			'A new practice gets three free Credits',
			"There's no subscription",
			'Every feature is included',
			'The price is flat',
			'What your clients pay goes to you',
			'If the price goes up',
			'Refunds',
			'Where DoulaCloud is offered',
			'Join the waitlist'
		]);
	});

	it('links Stripe\'s fee, the support page for the refund rule, and the waitlist form', async () => {
		await setup();
		await expect.element(testPage.getByRole('link', { name: 'its fee' })).toHaveAttribute('href', 'https://stripe.com/pricing');
		await expect.element(testPage.getByRole('link', { name: 'the support page' })).toHaveAttribute('href', '/support');
		await expect
			.element(testPage.getByRole('link', { name: 'Join the waitlist', exact: true }))
			.toHaveAttribute('href', '/#waitlist');
		await expect.element(testPage.getByRole('link', { name: 'hello@doula.cloud' })).toHaveAttribute(
			'href',
			'mailto:hello@doula.cloud'
		);
	});

	it('is found and shared with the meta description the copy document gives', async () => {
		await setup();
		const description = `A DoulaCloud Credit is ${price} and covers your work with one client for one baby. There's no subscription, and a new practice starts with three free Credits.`;
		expect(document.title).toBe('What DoulaCloud costs');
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
	});

	it('carries the site footer, and one contentinfo landmark', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});
