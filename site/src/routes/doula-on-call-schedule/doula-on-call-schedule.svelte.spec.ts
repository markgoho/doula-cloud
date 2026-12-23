import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Page from './+page.svelte';
import searchPage from './search.js';

describe('/doula-on-call-schedule (#3089)', () => {
	it('is a search page at its own address, indexed, with one h1', async () => {
		await render(PageInLayout, { page: Page });
		expect(searchPage.path).toBe('/doula-on-call-schedule');
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'Scheduling on-call and backup coverage for births' }))
			.toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/doula-on-call-schedule'
		);
		await expectTheSiteFooter();
	});

	it('says what the screen shows, with a heading for each part', async () => {
		await render(Page);
		for (const name of [
			'Seeing who is on call',
			'Setting a primary and a backup',
			"When a doula can't be reached",
			'When two doulas share clients',
			"What's still up to you",
			'Get an email when DoulaCloud opens'
		]) {
			await expect.element(testPage.getByRole('heading', { level: 2, name })).toBeVisible();
		}
		await expect.element(testPage.getByText('On days nobody is on call', { exact: false })).toBeVisible();
	});

	it('puts plain words beside the on-call window and time away (R14)', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText('meaning the days a doula can be reached for that birth', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText("the stretch of hours inside the window when that doula can't be reached", { exact: false }))
			.toBeVisible();
	});

	it('says two doulas can alternate and both see their days, and says nothing of telling the family (#3944, #4242, #4294)', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText("you can each see who's on call tonight", { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('The two of you can also alternate nights or weeks.', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('whoever has Monday night is on call from 8am Monday to 8am Tuesday', { exact: false }))
			.toBeVisible();
		expect(document.body.textContent).not.toMatch(/family|families|portal/i);
	});

	it('says plainly that it does not pick a backup or email a covering doula, and covers births only (R7)', async () => {
		await render(Page);
		await expect.element(testPage.getByText('Finding a backup is up to you.', { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByText("won't pick one, and naming a covering doula sends that doula no email", { exact: false }))
			.toBeVisible();
		await expect.element(testPage.getByText('no email goes out', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Postpartum care has no on-call days.')).toBeVisible();
	});

	it('says the opening date once, says nobody can use it yet, and offers the waitlist', async () => {
		await render(Page);
		await expect.element(testPage.getByText("so you can't try this yet", { exact: false })).toBeVisible();
		const readNext = testPage.getByRole('heading', { level: 2, name: 'Read next' }).element().closest('section');
		readNext?.remove();
		expect(document.body.textContent.match(/January 2027/g)).toHaveLength(1);
		await expect.element(testPage.getByRole('button', { name: 'Add me to the list' })).toBeVisible();
	});
});
