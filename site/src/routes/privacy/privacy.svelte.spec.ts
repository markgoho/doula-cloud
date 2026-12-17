import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';

/*
 * What a reader of /privacy sees, and what a crawler is given (#1556).
 * docs/copy/privacy-policy-page.md names the code or record each claim
 * was checked against; this spec holds the sentences that do legal work
 * by their words.
 */
describe('the Privacy Policy at /privacy (#1556)', () => {
	it('is indexed, with its canonical address', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/privacy'
		);
	});

	it('says when this version takes effect, and shows the version history', async () => {
		await render(Page);
		await expect.element(testPage.getByText('Last updated December 17, 2026.')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Version history' })).toBeVisible();
		await expect
			.element(testPage.getByRole('listitem').filter({ hasText: 'Not a material change. First version.' }))
			.toBeVisible();
		await expect
			.element(
				testPage.getByRole('listitem').filter({
					hasText:
						'Not a material change. Says how long Feedback is kept, what erases it, and that GitHub keeps a note of each piece.'
				})
			)
			.toBeVisible();
		await expect
			.element(
				testPage.getByRole('listitem').filter({
					hasText:
						'Not a material change. Says a person who works at a practice can add a picture of themselves, who sees it, and how it is deleted.'
				})
			)
			.toBeVisible();
	});

	it('says how long Feedback is kept, what erases it, and that GitHub never receives the words typed', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText('Feedback is deleted 24 months after it was sent', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('erase it when your practice erases your record or is deleted', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('Once your login is deleted, your Feedback no longer names you.', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('It never holds the words a person typed', { exact: false }))
			.toBeVisible();
	});

	it.each(['If you own a practice', 'If you work at a practice', 'If you are a client of a practice', 'If you visit this site'])(
		'has a section for each person it holds data about: %s',
		async (heading) => {
			await render(Page);
			await expect.element(testPage.getByRole('heading', { level: 2, name: heading })).toBeVisible();
		}
	);

	it('tells a client to ask their practice, and gives our address if it does not answer', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText('To see, correct or erase your record, ask your practice.'))
			.toBeVisible();
		await expect
			.element(testPage.getByText('If your practice does not answer you, write to us at', { exact: false }))
			.toBeVisible();
	});

	it('names each company that receives data', async () => {
		await render(Page);
		for (const company of [
			'Google Cloud',
			'Google Identity Platform',
			'Firebase Hosting',
			'Mailgun',
			'Stripe',
			"Your browser's push service",
			'GitHub'
		]) {
			await expect.element(testPage.getByText(company, { exact: true })).toBeVisible();
		}
	});

	it('names Buttondown for the waitlist and Pirsch for counting visits, with its counts in Germany (#358)', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText('are kept by Buttondown, the service that runs the list', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('Pirsch, a German company, counts how many people visit', { exact: false }))
			.toBeVisible();
		await expect.element(testPage.getByText('holds its counts in Germany. It works out', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Buttondown', { exact: true })).toBeVisible();
	});

	it('does not say pilot, which the waitlist no longer asks about (#3138)', async () => {
		const { container } = await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
		const text = container.textContent ?? '';
		// The history lists the earlier versions' own lines, which keep the
		// word they were written with; the text above it is this version's.
		expect(text.slice(0, text.indexOf('Version history'))).not.toMatch(/pilot/i);
	});

	it('says what happens to a request sent to a practice (#3178)', async () => {
		await render(Page);
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: 'If you send a request to a practice' }))
			.toBeVisible();
		for (const sentence of [
			'Only the owners and admins of that practice can read your request.',
			'The practice decides what to do with it, and we store it for the practice.',
			'It carries none of what you typed, and the practice gets at most one an hour. We send you no email.',
			'only your message stays with the request',
			'What you typed is deleted at once when the practice dismisses your request.',
			'it is deleted 90 days after the practice received it',
			'It is deleted when the practice is deleted.',
			'To ask for your request to be deleted, write to the practice.'
		]) {
			await expect.element(testPage.getByText(sentence, { exact: false })).toBeVisible();
		}
	});

	it('says the practice decides about a request, and we decide about a visitor who sends none (#3178)', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText('belongs to the practice as well. The practice decides what to do with it.', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('and for a visitor to this site who sends no request, we decide', { exact: false }))
			.toBeVisible();
	});

	it('names the pages that run a script, and keeps an IP address for up to a day (#3178)', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText("A practice's request page runs a script of ours", { exact: false }))
			.toBeVisible();
		await expect.element(testPage.getByText('No other page runs a script.', { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByText('We keep that address for up to a day', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('The IP address of a request is kept for up to a day', { exact: false }))
			.toBeVisible();
	});

	it("links Stripe's Privacy Policy", async () => {
		await render(Page);
		await expect
			.element(testPage.getByRole('link', { name: "Stripe's Privacy Policy" }))
			.toHaveAttribute('href', 'https://stripe.com/privacy');
	});

	it('names the one cookie, and says the site sets none', async () => {
		await render(Page);
		await expect.element(testPage.getByText('__session')).toBeVisible();
		await expect.element(testPage.getByText('This site sets no cookies.', { exact: true })).toBeVisible();
	});

	it('refuses to sell data, to advertise, or to track email', async () => {
		await render(Page);
		await expect.element(testPage.getByText("We do not sell anyone's data.")).toBeVisible();
		await expect
			.element(testPage.getByText('No email we send is tracked for opens or clicks.', { exact: false }))
			.toBeVisible();
	});

	it('applies a material change to data already held only after an Owner agrees', async () => {
		await render(Page);
		await expect
			.element(
				testPage.getByText(
					'A material change to how we use data we already hold applies to that data only after an Owner of the practice has agreed to it.',
					{ exact: false }
				)
			)
			.toBeVisible();
	});

	it('carries the site footer, and one contentinfo landmark', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});
