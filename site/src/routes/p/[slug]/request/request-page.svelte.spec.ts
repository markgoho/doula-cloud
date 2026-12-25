import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { RequestLink } from '#lib/requestLink.js';
import PageInLayout from '../../../PageInLayout.svelte';
import { expectTheSiteFooter } from '../../../siteFooter.expect.js';
import Page from './+page.svelte';
import SentPage from './sent/+page.svelte';

const link: RequestLink = { slug: 'river-birth', name: 'River Birth <b>& Co</b>', hostedPage: false };

function renderPage(data: RequestLink = link) {
	return render(Page, { data: { link: data }, params: { slug: data.slug } } as never);
}

describe('a Practice request page at /p/<slug>/request (#3178)', () => {
	it('is headed with the Practice, printed as text and never as markup', async () => {
		const { container } = await renderPage();
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'Request a consultation with River Birth <b>& Co</b>' }))
			.toBeVisible();
		expect(container.querySelector(':scope main :is(b, script)')).toBeNull();
	});

	it('carries the marker the app probe reads, on its main landmark', async () => {
		await renderPage();
		await expect.element(testPage.getByRole('main')).toHaveAttribute('data-request-link-page', '');
	});

	it('puts the marker inside the first 64 KB of the document', async () => {
		const { container } = await renderPage();
		expect(container.getHTML().indexOf('data-request-link-page')).toBeLessThan(64 * 1024);
	});

	it('is indexable, with its own canonical address, a title and a description', async () => {
		await renderPage();
		expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/p/river-birth/request'
		);
		expect(document.title).toBe('Request a consultation with River Birth <b>& Co</b>');
		expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toContain(
			'River Birth <b>& Co</b>'
		);
	});

	it('ends with the DoulaCloud credit link, tagged with where it was clicked', async () => {
		await renderPage();
		await expect
			.element(testPage.getByRole('link', { name: 'DoulaCloud', exact: true }))
			.toHaveAttribute('href', 'https://doula.cloud/?utm_source=request-page&utm_medium=credit');
	});

	it('holds a form to post the request with', async () => {
		await renderPage();
		await expect.element(testPage.getByRole('button', { name: 'Send request' })).toBeVisible();
	});

	it('carries the site footer, and no second contentinfo of its own', async () => {
		await render(PageInLayout, { page: Page, pageProperties: { data: { link }, params: { slug: link.slug } } } as never);
		await expectTheSiteFooter();
	});
});

function renderSent() {
	return render(SentPage, { data: { link }, params: { slug: link.slug } } as never);
}

describe('the page after a request is sent, at /p/<slug>/request/sent (#3178)', () => {
	it('says the four things, and no more', async () => {
		await renderSent();
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Request sent' })).toBeVisible();
		// The Practice's name stands where the service's does (docs/design/govuk-alignment.md, "Page titles").
		expect(document.title).toBe('Request sent — River Birth <b>& Co</b>');
		await expect.element(testPage.getByText('River Birth <b>& Co</b> has your request.')).toBeVisible();
		await expect
			.element(testPage.getByText('A person at the practice will reply by email, or by phone if you gave a number.'))
			.toBeVisible();
		await expect.element(testPage.getByText("DoulaCloud hasn't sent you an email.")).toBeVisible();
		await expect
			.element(
				testPage.getByText(
					"If River Birth <b>& Co</b> doesn't add you as a client, your request is deleted 90 days from today."
				)
			)
			.toBeVisible();
	});

	it('promises no response time', async () => {
		const { container } = await renderSent();
		expect(container.textContent).not.toMatch(/within|hours|days? of|soon|quickly|right away/i);
	});

	it('is not indexed', async () => {
		await renderSent();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
	});
});
