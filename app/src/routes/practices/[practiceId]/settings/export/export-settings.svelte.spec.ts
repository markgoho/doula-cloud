import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';
import { billsMedicaid, practiceSession, toPageState } from '../../../../routeFixture.js';
import { asDoula, fixture, withoutSecondFactor } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

async function setup(variant: Partial<typeof fixture> = {}) {
	Object.assign(pageState, toPageState({ ...fixture, ...variant }));
	await render(Page, {});
}

describe('Download your data', () => {
	it('gives an Owner a download from the BFF', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Download' }))
			.toHaveAttribute('href', '/api/practices/practice-1/export');
	});

	it.each([
		{ who: 'an Owner', variant: {} },
		{ who: 'an Owner with no second factor', variant: withoutSecondFactor }
	])('names the Visits, Birth Plans and Care Plans the file carries to $who', async ({ variant }) => {
		await setup(variant);

		await expect.element(testPage.getByText(/Visits and visit notes.*Birth Plans, Care Plans/)).toBeVisible();
	});

	it('names Superbills and Payers, and no Claims, with Medicaid billing off', async () => {
		await setup();

		await expect.element(testPage.getByText('Superbills, Payers', { exact: true })).toBeVisible();
		expect(testPage.getByText(/Claim|Payer answers|Program enrollments/).elements()).toHaveLength(0);
	});

	it('names Claims where Medicaid billing is on', async () => {
		await setup({ pageData: practiceSession(['owner'], billsMedicaid) });
		await expect.element(testPage.getByText(/Claims, Payer answers/)).toBeVisible();
	});

	it('tells an Owner with no second factor what the download needs, in place of it', async () => {
		await setup(withoutSecondFactor);

		await expect.element(testPage.getByText(/You need two-factor authentication/)).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Download' }).query()).toBeNull();
	});

	it('tells anyone else only an Owner can', async () => {
		await setup(asDoula);

		await expect.element(testPage.getByText("Only a Practice Owner can download this Practice's data.")).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Download' }).query()).toBeNull();
	});
});
