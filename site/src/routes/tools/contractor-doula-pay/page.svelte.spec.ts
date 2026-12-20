import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../../PageInLayout.svelte';
import { searchPages } from '#lib/searchPages.js';
import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
import Page from './+page.svelte';
import search from './search.js';

describe('/tools/contractor-doula-pay (#3091)', () => {
	it('is indexable and is one of the search pages', async () => {
		await render(PageInLayout, { page: Page });
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'Contractor doula pay calculator' }))
			.toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(searchPages.map((entry) => entry.path)).toContain(search.path);
	});

	it('says it only does the arithmetic and makes no tax or legal claim', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText(/This only does the arithmetic/)).toBeVisible();
	});

	it('prints the worked example from the typed module', async () => {
		await render(PageInLayout, { page: Page });
		const table = testPage.getByRole('table');
		await expect.element(table).toBeVisible();
		await expect.element(table.getByText('$720.00')).toBeVisible();
		await expect.element(table.getByText('$480.00')).toBeVisible();
		await expect.element(table.getByText('$3,600.00')).toBeVisible();
		await expect.element(table.getByText('$2,400.00')).toBeVisible();
	});

	it('asks for nothing before the result: the one form, the waitlist, comes after the calculator', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByLabelText('Package fee for one client')).toBeVisible();
		const forms = [...document.querySelectorAll('form')];
		expect(forms).toHaveLength(1);
		const calculator = document.querySelector('#fee');
		expect(calculator?.closest('form')).toBeNull();
		expect(calculator?.compareDocumentPosition(forms[0]!) === Node.DOCUMENT_POSITION_FOLLOWING).toBe(true);
		expect(forms[0]?.getAttribute('action')).toBe(WAITLIST_FORM_ACTION);
	});
});

describe('the calculator (#3091)', () => {
	it('hides the no-script line once the calculator has mounted', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByLabelText('Package fee for one client')).toBeVisible();
		expect(testPage.getByText(/needs scripts turned on/).elements()).toHaveLength(0);
	});

	it('asks for a fee before it shows a result', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText('Enter a package fee to see what you pay the contractor.')).toBeVisible();
	});

	it('splits by percentage for each client and each month', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Package fee for one client').fill('1200');
		await testPage.getByLabelText('Percentage to the contractor').fill('60');
		await testPage.getByLabelText('Clients in a month').fill('5');
		await expect.element(testPage.getByRole('status').getByText('For 5 clients in a month')).toBeVisible();
		await expect.element(testPage.getByText('You pay the contractor $720.00')).toBeVisible();
		await expect.element(testPage.getByText('You keep $480.00')).toBeVisible();
		await expect.element(testPage.getByText('You pay the contractor $3,600.00')).toBeVisible();
		await expect.element(testPage.getByText('You keep $2,400.00')).toBeVisible();
	});

	it('splits by a flat amount and says "1 client"', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Package fee for one client').fill('1200');
		await testPage.getByLabelText('A flat amount for each client').click();
		await testPage.getByLabelText('Flat amount to the contractor').fill('500');
		await expect.element(testPage.getByRole('status').getByText('For 1 client in a month')).toBeVisible();
		await expect.element(testPage.getByText('You pay the contractor $500.00').first()).toBeVisible();
		await expect.element(testPage.getByText('You keep $700.00').first()).toBeVisible();
	});

	it('says so when a flat amount is more than the fee', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Package fee for one client').fill('1000');
		await testPage.getByLabelText('A flat amount for each client').click();
		await testPage.getByLabelText('Flat amount to the contractor').fill('1200');
		await expect.element(testPage.getByText(/more than the fee/)).toBeVisible();
	});

	it('counts the most it can when more clients are typed, and says so', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Clients in a month').fill('5000');
		await expect.element(testPage.getByText(/The most you can enter is 1,000/)).toBeVisible();
	});
});
