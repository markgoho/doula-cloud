import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { isPaying, stateName } from '#lib/medicaidFees.js';
import { STATE_FEES } from '#lib/medicaidFeeStates.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import Page from './+page.svelte';
import { INSURANCE_LAWS, MEDICAID_SINCE } from './payers.js';

describe('/doula-reimbursement', () => {
	it('answers first, with counts that match the states it lists', async () => {
		await render(PageInLayout, { page: Page });
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'Doula reimbursement by state: who pays for a doula' }))
			.toBeVisible();
		const states = STATE_FEES.filter((fees) => isPaying(fees.status) && fees.code !== 'DC').length;
		await expect
			.element(testPage.getByText(`Medicaid pays for a doula in ${states} states and Washington, DC.`, { exact: false }))
			.toBeVisible();
		// The opening writes this count as a word.
		expect(INSURANCE_LAWS).toHaveLength(6);
	});

	it('has a row for every state and DC, and links every state page there is', async () => {
		await render(PageInLayout, { page: Page });
		expect(document.querySelectorAll('tbody tr')).toHaveLength(STATE_FEES.length);
		const written = searchPages.filter((page) => page.path.startsWith('/doula-reimbursement/'));
		expect(written.length).toBeGreaterThan(0);
		const links = [...document.querySelectorAll('main a')].map((link) => link.getAttribute('href'));
		expect(links).toEqual(expect.arrayContaining(written.map((page) => page.path)));
		await expect.element(testPage.getByRole('row', { name: 'Rhode Island Yes, since 2021 $1,500 Yes, since 2022' })).toBeVisible();
		await expect.element(testPage.getByRole('row', { name: 'Alabama No No law found' })).toBeVisible();
		await expect.element(testPage.getByRole('row', { name: 'Maine Not yet, but a law says it will No law found' })).toBeVisible();
	});

	it('has a start year on file for each state that pays, and no other', () => {
		const paying = STATE_FEES.filter((fees) => isPaying(fees.status)).map((fees) => stateName(fees.code));
		expect(Object.keys(MEDICAID_SINCE).map((code) => stateName(code)).toSorted((a, b) => a.localeCompare(b))).toEqual(
			paying.toSorted((a, b) => a.localeCompare(b))
		);
	});
});
