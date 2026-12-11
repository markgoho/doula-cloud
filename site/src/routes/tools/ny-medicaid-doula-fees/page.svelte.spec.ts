import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../../PageInLayout.svelte';
import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
import Page from './+page.svelte';
import search from './search.js';

describe('/tools/ny-medicaid-doula-fees (#3086)', () => {
	it('is indexable, and its sources carry a check date and the utm pair', async () => {
		await render(PageInLayout, { page: Page });
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'How much New York Medicaid pays a doula' }))
			.toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(search.sources).toHaveLength(5);
		const sources = search.sources ?? [];
		for (const source of sources) {
			expect(source.checked).toBe('2026-12-10');
			expect(source.url).toContain('utm_source=doula.cloud&utm_medium=referral');
			expect(source.url).toMatch(/^https:\/\/(www\.emedny\.org|healthweb-back\.health\.ny\.gov|nyc-laws\.readthedocs\.io)\//);
		}
		await expect.element(testPage.getByRole('link', { name: /Doula fee schedule/ })).toBeVisible();
	});

	it('prints the rate table from the typed module', async () => {
		await render(PageInLayout, { page: Page });
		const table = testPage.getByRole('table');
		await expect.element(table).toBeVisible();
		await expect.element(table.getByText('$93.75')).toBeVisible();
		await expect.element(table.getByText('$84.37')).toBeVisible();
		await expect.element(table.getByText('$750.00')).toBeVisible();
		await expect.element(table.getByText('$675.00')).toBeVisible();
		await expect.element(table.getByText('$1,500.00')).toBeVisible();
		await expect.element(table.getByText('$1,349.96')).toBeVisible();
	});

	it('says the figures are the fee-for-service schedule and a plan may differ', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText(/the fee-for-service rates/).first()).toBeVisible();
		await expect.element(testPage.getByText(/Since April 1, 2025/)).toBeVisible();
		await expect.element(testPage.getByText(/so that rate may be different/)).toBeVisible();
	});

	it('names the five boroughs and says what the documents do not settle', async () => {
		await render(PageInLayout, { page: Page });
		const text = document.body.textContent.replaceAll(/\s+/g, ' ');
		expect(text).toContain('New York City means the five boroughs, which are the Bronx, Brooklyn (Kings County), Manhattan (New York County), Queens and Staten Island (Richmond County).');
		expect(text).toContain("The claim form for doulas has no place for the address where you saw a client, so the rate doesn't depend on where the visit happens.");
		expect(text).toContain("That leaves your address on file with Medicaid or the client's county, and nothing the state publishes says which one.");
	});

	it('asks for nothing before the result: the one form, the waitlist, comes after the calculator', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByLabelText('Perinatal visits')).toBeVisible();
		const forms = [...document.querySelectorAll('form')];
		expect(forms).toHaveLength(1);
		const calculator = document.querySelector('#visits');
		expect(calculator?.closest('form')).toBeNull();
		expect(
			calculator?.compareDocumentPosition(forms[0]) === Node.DOCUMENT_POSITION_FOLLOWING
		).toBe(true);
	});

	it('leads into the waitlist card, which posts to the list', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText(/put your name down below/)).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Join the waitlist' })).toBeVisible();
		expect(document.querySelector('form')?.getAttribute('action')).toBe(WAITLIST_FORM_ACTION);
		expect(document.querySelector('form')?.getAttribute('method')).toBe('post');
	});
});

describe('the calculator (#3086)', () => {
	it('hides the no-script line once the calculator has mounted', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByLabelText('Perinatal visits')).toBeVisible();
		expect(testPage.getByText(/needs scripts turned on/).elements()).toHaveLength(0);
	});

	it('asks for a region before it shows a total', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText('Pick a region to see your total.')).toBeVisible();
	});

	it('totals visits and the birth for New York City', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Perinatal visits').fill('3');
		await testPage.getByLabelText('Include the birth').click();
		await testPage.getByLabelText('New York City').click();
		await expect.element(testPage.getByText('3 visits × $93.75 = $281.25')).toBeVisible();
		await expect.element(testPage.getByText('The birth is $750.00')).toBeVisible();
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $1,031.25')).toBeVisible();
	});

	it('totals for Rest of State without the birth, and says "1 visit"', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Perinatal visits').fill('1');
		await testPage.getByLabelText('Rest of State').click();
		await expect.element(testPage.getByText('1 visit × $84.37 = $84.37')).toBeVisible();
		expect(testPage.getByText(/^The birth is/).elements()).toHaveLength(0);
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $84.37')).toBeVisible();
	});

	it('counts 8 when more are typed, and says so', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Perinatal visits').fill('12');
		await testPage.getByLabelText('Include the birth').click();
		await testPage.getByLabelText('New York City').click();
		await expect.element(testPage.getByText(/so I've counted 8/)).toBeVisible();
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $1,500.00')).toBeVisible();
	});

	it('counts 0 for a cleared field', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Perinatal visits').fill('');
		await testPage.getByLabelText('Rest of State').click();
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $0.00')).toBeVisible();
	});
});
