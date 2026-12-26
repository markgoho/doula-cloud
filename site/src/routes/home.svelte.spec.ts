import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { SIGNUP_URL } from '#lib/product.js';
import PageInLayout from './PageInLayout.svelte';
import Page from './+page.svelte';
import { expectTheSiteFooter } from './siteFooter.expect.js';

const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
const priceLine = `The contract, the birth plan, your visit notes, the messages and the invoices. ${price} for each birth you take on. Your first three are free.`;
const headline = 'One place for every birth you take on';

async function setup() {
	return render(Page);
}

describe('the home page at / (#284)', () => {
	it('opens on the headline and the price line, word for word from the copy document', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 1, name: headline })).toBeVisible();
		await expect
			.element(
				testPage.getByText(priceLine)
			)
			.toBeVisible();
		await expect
			.element(testPage.getByText('DoulaCloud is software for running a birth or postpartum doula practice, on your phone or your computer.'))
			.toBeVisible();
	});

	it('asks for one thing, signup, and has no form', async () => {
		await setup();
		const starts = testPage.getByRole('link', { name: 'Take my first three births free' });
		expect(starts.elements()).toHaveLength(3);
		for (const start of starts.elements()) {
			expect(start.getAttribute('href')).toBe(SIGNUP_URL);
		}
		expect(document.querySelector('form')).toBeNull();
		await expect.element(testPage.getByRole('link', { name: 'hello@doula.cloud' }).first()).toHaveAttribute(
			'href',
			'mailto:hello@doula.cloud'
		);
	});

	it("shows a client's record as a picture with its size set, a modern format first, and a PNG to fall back on", async () => {
		const { container } = await setup();
		const picture = container.querySelector('picture');
		expect(picture).not.toBeNull();
		const image = picture?.querySelector('img');
		expect(image?.getAttribute('alt')).toBe(
			"A client's record in DoulaCloud: Millie Boyd, 37 weeks, due Jan 4, with the phone number, next visit, invoice, contract and birth plan together."
		);
		expect(image?.getAttribute('src')).toMatch(/^\/record\/.*\.png$/);
		expect(image?.getAttribute('width')).toMatch(/^\d+$/);
		expect(image?.getAttribute('height')).toMatch(/^\d+$/);
		const sources = [...(picture?.querySelectorAll('source') ?? [])];
		for (const source of sources) {
			expect(source.getAttribute('width')).toMatch(/^\d+$/);
			expect(source.getAttribute('height')).toMatch(/^\d+$/);
		}
		const types = sources.map((source) => source.getAttribute('type'));
		expect(types).toContain('image/avif');
		expect(types).toContain('image/webp');
		expect(sources.some((source) => source.getAttribute('media')?.includes('prefers-color-scheme: dark'))).toBe(true);
	});

	it('draws the price as a receipt, in the bill', async () => {
		await setup();
		await expect.element(testPage.getByRole('table', { name: 'What you pay' })).toBeVisible();
		await expect.element(testPage.getByRole('row', { name: `Each birth after that ${price}` })).toBeVisible();
	});

	it('sends each reader on to the page that starts with what that reader came to fix (ADR-0088)', async () => {
		await setup();
		for (const [name, href] of [
			['I hate asking clients for money', '/doula-payment-schedule'],
			['I need to know who covers me', '/doula-on-call-schedule'],
			["I'm tired of monthly fees", '/pay-per-birth'],
			['I bill Medicaid', '/doula-medicaid-billing'],
			['I send births to contractors', '/contractor-doulas'],
			['I sell postpartum care by the hour', '/postpartum-doula-hours'],
			['I run everything on a spreadsheet', '/compare/spreadsheets']
		]) {
			await expect.element(testPage.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
		}
	});

	it('lists what DoulaCloud does, each as a label and one sentence', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'What DoulaCloud does', exact: true })).toBeVisible();
		for (const label of [
			'A link for your website',
			'Contracts',
			'Getting paid',
			'Birth plans',
			'Visits',
			'On call',
			'Messages',
			'Handing over a birth',
			'Postpartum care by the hour',
			"Your client's side",
			'Working with other doulas'
		]) {
			await expect.element(testPage.getByRole('term').getByText(label, { exact: true })).toBeVisible();
		}
	});

	it('prints the price from the Terms in force, in the bill and in the cost section', async () => {
		await setup();
		await expect.element(testPage.getByText(`A Credit is ${price}. One Credit covers`, { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Pricing', exact: true })).toHaveAttribute('href', '/pricing');
	});

	it('has each section the copy document names, in order', async () => {
		await setup();
		const headings = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		expect(headings).toEqual([
			"It's 3 a.m. and your client is in labor",
			'What do you want to fix first?',
			'What DoulaCloud does',
			'What DoulaCloud costs',
			'Refunds',
			"What DoulaCloud doesn't have",
			'Beta',
			'Who built DoulaCloud',
			'If you leave',
			'How you start',
			'Questions about DoulaCloud',
			'Set up your practice'
		]);
	});

	it('says DoulaCloud has opened, and that it is a beta', async () => {
		await setup();
		expect(document.body.textContent).toContain('DoulaCloud opened in January 2027.');
		expect(document.body.textContent).toContain('DoulaCloud is a beta.');
	});

	it('shows exactly one picture of the product, and the picture needs no script', async () => {
		const { container } = await setup();
		expect(container.querySelectorAll('img')).toHaveLength(1);
		expect(container.querySelectorAll(':scope picture script, :scope picture [onload]')).toHaveLength(0);
	});

	it('is found and shared: a title, a description, a canonical and the social card (#368, #3066)', async () => {
		await setup();
		expect(document.title).toBe('Software for running a doula practice — DoulaCloud');
		expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
			`DoulaCloud is software for running a doula practice. ${price} for each birth you take on. If you don't take on anyone in a month, you won't be charged.`
		);
		expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(headline);
		expect(document.head.querySelector('meta[property="og:description"]')?.getAttribute('content')).toBe(
			priceLine
		);
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://doula.cloud/');
		expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
			'https://doula.cloud/social-card.png'
		);
		expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
	});

	it('carries Organization and WebSite JSON-LD (#3066)', async () => {
		await setup();
		const script = document.head.querySelector('script[type="application/ld+json"]');
		const { '@graph': graph } = JSON.parse(script?.textContent ?? '{}') as { '@graph': { '@type': string }[] }; // JSON.parse returns any
		expect(graph.map((node) => node['@type'])).toEqual(['Organization', 'WebSite']);
	});

	it('carries the site footer, and one contentinfo landmark', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});
