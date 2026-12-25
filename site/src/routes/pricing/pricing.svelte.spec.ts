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
			.element(testPage.getByText(`A Credit is ${price}. One Credit covers one birth, with the visits before and after it.`))
			.toBeVisible();
		await expect.element(testPage.getByText('Sales tax is added where it applies.').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'What it does' })).toHaveAttribute('href', '/');
	});

	it('prints the cost of two clients as twice the price', async () => {
		await setup();
		await expect
			.element(
				testPage.getByText(
					`Say you take on two births in a month once your first three are used. That's two Credits, ${creditPriceForCopy(terms, 2)}.`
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

	it('says another doula in the practice does not change the price (#3766)', async () => {
		await setup();
		await expect
			.element(
				testPage.getByText(
					"The price is for each birth, so adding another doula to your practice doesn't change what you pay."
				)
			)
			.toBeVisible();
	});

	it('has each section the copy document names, in order', async () => {
		await setup();
		const headings = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		expect(headings).toEqual([
			'When you use a Credit',
			'A new practice gets three free Credits',
			'Buying Credits',
			'Adding doulas to your practice',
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
		await expect.element(testPage.getByRole('link', { name: 'its fee' })).toHaveAttribute(
			'href',
			'https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral'
		);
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
