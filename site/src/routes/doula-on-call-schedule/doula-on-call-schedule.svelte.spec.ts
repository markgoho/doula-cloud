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
			.element(testPage.getByRole('heading', { level: 1, name: 'Schedule on-call and backup coverage for births' }))
			.toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/doula-on-call-schedule'
		);
		await expectTheSiteFooter();
	});

	it('says what the roster shows, with a heading for each part', async () => {
		await render(Page);
		for (const name of [
			'Who is on call',
			'Make one doula the backup',
			"When a doula can't be reached",
			"What it doesn't do",
			'Hear when DoulaCloud opens'
		]) {
			await expect.element(testPage.getByRole('heading', { level: 2, name })).toBeVisible();
		}
		await expect.element(testPage.getByText('lists the days nobody is on call', { exact: false })).toBeVisible();
	});

	it('puts plain words beside the on-call window and the coverage gap (R14)', async () => {
		await render(Page);
		await expect
			.element(testPage.getByText('the stretch of days when a doula can be reached', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('a stretch of hours inside the window when one doula can\'t be reached', { exact: false }))
			.toBeVisible();
	});

	it('says plainly that it does not find or tell a backup, and covers births only (R7)', async () => {
		await render(Page);
		await expect.element(testPage.getByText("It doesn't find a backup or send one to a birth", { exact: false })).toBeVisible();
		await expect.element(testPage.getByText("doesn't message the backup doula", { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('sends no email', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Postpartum care has no on-call days.')).toBeVisible();
	});

	it('does not say anyone can sign up today, and offers the waitlist', async () => {
		await render(Page);
		await expect.element(testPage.getByText("so you can't use it yet", { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add me to the list' })).toBeVisible();
	});
});
