import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import PageInLayout from './PageInLayout.svelte';
import Page from './+page.svelte';
import { expectTheSiteFooter } from './siteFooter.expect.js';

const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
const headline = 'I built software for running a doula practice. You pay for each client, not each month.';

async function setup() {
	return render(Page);
}

describe('the home page at / (#284)', () => {
	it('opens on the headline and the price line, word for word from the copy document', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 1, name: headline })).toBeVisible();
		await expect
			.element(
				testPage.getByText(`${price} for each client you take on. Your first three are free, and I don't ask for a card until you buy.`)
			)
			.toBeVisible();
		await expect
			.element(testPage.getByText("It keeps each client's contract, birth plan, visits, messages and invoices."))
			.toBeVisible();
	});

	it('asks for one thing, Start, which goes to the app signup, and offers the email as the smaller step', async () => {
		await setup();
		const starts = testPage.getByRole('link', { name: 'Start', exact: true });
		expect(starts.elements().length).toBeGreaterThanOrEqual(3);
		await expect.element(starts.first()).toHaveAttribute('href', 'https://doula-cloud-app.web.app/signup');
		await expect.element(testPage.getByRole('link', { name: 'hello@doula.cloud' }).first()).toHaveAttribute(
			'href',
			'mailto:hello@doula.cloud'
		);
	});

	it('has the header: the name home, Pricing, Sign in and Start', async () => {
		await setup();
		const nav = testPage.getByRole('navigation', { name: 'Site' });
		await expect.element(nav.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect
			.element(nav.getByRole('link', { name: 'Sign in' }))
			.toHaveAttribute('href', 'https://doula-cloud-app.web.app/login');
		await expect.element(nav.getByRole('link', { name: 'Start' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'DoulaCloud' })).toHaveAttribute('href', '/');
	});

	it('lists what DoulaCloud does, each as a label and one sentence', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'What DoulaCloud does', exact: true })).toBeVisible();
		for (const label of [
			'Contracts',
			'Birth plans',
			'Visits',
			'On call',
			'Messages',
			'Invoices',
			"Your client's side",
			'Working with other doulas'
		]) {
			await expect.element(testPage.getByRole('term').getByText(label, { exact: true })).toBeVisible();
		}
	});

	it('prints the price from the Terms in force, in the bill and in the cost section', async () => {
		await setup();
		await expect.element(testPage.getByText(`A Credit is ${price}. One Credit covers`, { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('row', { name: `Each client after that ${price}` })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Pricing', exact: true }).last()).toHaveAttribute('href', '/pricing');
	});

	it('has each section the copy document names, in order', async () => {
		await setup();
		const headings = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		expect(headings).toEqual([
			'What DoulaCloud does',
			'What DoulaCloud costs',
			'Refunds',
			'How you start',
			"What DoulaCloud doesn't have",
			'Beta',
			'Who built DoulaCloud',
			'If you leave',
			'Set up your practice'
		]);
	});

	it('has no waitlist form and asks for no email address', async () => {
		const { container } = await setup();
		expect(container.querySelector('form')).toBeNull();
		expect(container.querySelector('input')).toBeNull();
		expect(document.body.textContent).not.toContain('waitlist');
	});

	it('shows the product on a computer and on a phone, with alt text', async () => {
		await setup();
		await expect
			.element(testPage.getByRole('img', { name: "One client's record in DoulaCloud, on a computer." }))
			.toBeVisible();
		await expect.element(testPage.getByRole('img', { name: 'What that client sees, on a phone.' })).toBeVisible();
	});

	it('is found and shared: a title, a description, a canonical and the social card (#368, #3066)', async () => {
		await setup();
		expect(document.title).toBe('DoulaCloud: software for running a doula practice');
		expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
			`DoulaCloud is software for running a doula practice. You pay ${price} for each client you take on, and nothing in a month when you take on none.`
		);
		expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(headline);
		expect(document.head.querySelector('meta[property="og:description"]')?.getAttribute('content')).toBe(
			`${price} for each client you take on. Your first three are free, and I don't ask for a card until you buy.`
		);
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/'
		);
		expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
			'https://doula.cloud/social-card.png'
		);
		expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
	});

	it('carries Organization and WebSite JSON-LD (#3066)', async () => {
		await setup();
		const script = document.head.querySelector('script[type="application/ld+json"]');
		const graph = JSON.parse(script?.textContent ?? '{}')['@graph'];
		expect(graph.map((node: { '@type': string }) => node['@type'])).toEqual(['Organization', 'WebSite']);
	});

	it('loads Pirsch, verbatim from #392 (#358)', async () => {
		await setup();
		const tag = document.head.querySelector('script#pianjs');
		expect(tag?.getAttribute('src')).toBe('https://api.pirsch.io/pa.js');
		expect((tag as HTMLElement | null)?.dataset.code).toBe('MbvnhdqLauluFOdAKiUtNuHisLThCYam');
		expect(tag?.hasAttribute('defer')).toBe(true);
	});

	it('carries the site footer, and one contentinfo landmark', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});
