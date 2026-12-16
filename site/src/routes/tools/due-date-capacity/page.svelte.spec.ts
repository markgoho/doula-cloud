import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../../PageInLayout.svelte';
import { searchPages } from '#lib/searchPages.js';
import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
import Page from './+page.svelte';
import search from './search.js';

describe('/tools/due-date-capacity (#3092)', () => {
	it('is registered, indexable, and its sources carry a check date and the utm pair', async () => {
		expect(searchPages.map((entry) => entry.path)).toContain('/tools/due-date-capacity');
		await render(PageInLayout, { page: Page });
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: search.title }))
			.toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(search.sources).toHaveLength(3);
		const sources = search.sources ?? [];
		for (const source of sources) {
			expect(source.checked).toBe('2026-12-11');
			expect(source.url).toContain('utm_source=doula.cloud&utm_medium=referral');
			expect(source.url).toMatch(/^https:\/\/(pubmed\.ncbi\.nlm\.nih\.gov|publications\.smfm\.org|www\.cdc\.gov)\//);
		}
	});

	it('says nothing leaves the browser and that it plans a calendar', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText('Nothing you type in the planner leaves your browser.')).toBeVisible();
		await expect.element(testPage.getByText(/The planner can't say when any one baby will come/)).toBeVisible();
	});

	it('prints the worked example from the typed module', async () => {
		await render(PageInLayout, { page: Page });
		const table = testPage.getByRole('table').first();
		await expect.element(table).toBeVisible();
		await expect.element(table.getByRole('row', { name: /March 2027 3 Full/ })).toBeVisible();
		await expect.element(table.getByRole('row', { name: /February 2027 1 Room left/ })).toBeVisible();
		await expect.element(testPage.getByText('Due March 4, 2027, window February 11 to March 17')).toBeVisible();
	});

	it('states the counting rule and where the window comes from', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText(/counts in every month the window touches/)).toBeVisible();
		await expect.element(testPage.getByText(/That is 37 weeks 0 days through 41 weeks 6 days of pregnancy/)).toBeVisible();
		await expect.element(testPage.getByText(/About 1 in 10 births in the United States in 2023/)).toBeVisible();
	});

	it('asks for nothing before the result: the one form, the waitlist, comes after the planner', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByLabelText('Due date 1', { exact: true })).toBeVisible();
		const forms = [...document.querySelectorAll('form')];
		expect(forms).toHaveLength(1);
		expect(forms[0]?.getAttribute('action')).toBe(WAITLIST_FORM_ACTION);
		const planner = document.querySelector('#births');
		expect(planner?.closest('form')).toBeNull();
		expect(planner?.compareDocumentPosition(forms[0]!) === Node.DOCUMENT_POSITION_FOLLOWING).toBe(true);
	});
});

describe('the planner (#3092)', () => {
	it('hides the no-script line once the planner has mounted', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByLabelText('Due date 1', { exact: true })).toBeVisible();
		expect(testPage.getByText(/needs scripts turned on/).elements()).toHaveLength(0);
	});

	it('asks for a due date before it shows a table', async () => {
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText('Enter a due date to see your months.')).toBeVisible();
	});

	it('shows the window and the months for a due date', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Due date 1', { exact: true }).fill('2027-09-10');
		await expect.element(testPage.getByText('Window: August 20, 2027 to September 23, 2027')).toBeVisible();
		const table = testPage.getByRole('table').nth(1);
		await expect.element(table.getByRole('row', { name: /August 2027 1 Room left/ })).toBeVisible();
		await expect.element(table.getByRole('row', { name: /September 2027 1 Room left/ })).toBeVisible();
	});

	it('keeps the fields where they are when the first result appears', async () => {
		await testPage.viewport(1440, 900);
		await render(PageInLayout, { page: Page });
		const field = testPage.getByLabelText('Due date 1', { exact: true });
		await expect.element(field).toBeVisible();
		const before = field.element().getBoundingClientRect().left;
		await field.fill('2027-09-10');
		await expect.element(testPage.getByRole('table').nth(1)).toBeVisible();
		expect(field.element().getBoundingClientRect().left).toBeCloseTo(before, 0);
	});

	it('adds a row, labels it, and marks a month full at the limit', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Due date 1', { exact: true }).fill('2027-09-10');
		await testPage.getByRole('button', { name: 'Add another due date' }).click();
		await testPage.getByLabelText('Due date 2', { exact: true }).fill('2027-09-12');
		await testPage.getByLabelText('Births you take a month').fill('2');
		await expect.element(testPage.getByRole('table').nth(1).getByRole('row', { name: /September 2027 2 Full/ })).toBeVisible();
		await testPage.getByLabelText('Births you take a month').fill('1');
		await expect.element(testPage.getByRole('table').nth(1).getByRole('row', { name: /September 2027 2 Over by 1/ })).toBeVisible();
	});

	it('removes a row', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByRole('button', { name: 'Add another due date' }).click();
		await expect.element(testPage.getByLabelText('Due date 2', { exact: true })).toBeVisible();
		await testPage.getByRole('button', { name: 'Remove due date 2' }).click();
		expect(testPage.getByLabelText('Due date 2', { exact: true }).elements()).toHaveLength(0);
	});

	it('follows the weeks the visitor changes', async () => {
		await render(PageInLayout, { page: Page });
		await testPage.getByLabelText('Due date 1', { exact: true }).fill('2027-09-10');
		await testPage.getByLabelText('Weeks before').fill('0');
		await testPage.getByLabelText('Weeks after').fill('1');
		await expect.element(testPage.getByText('Window: September 10, 2027 to September 16, 2027')).toBeVisible();
		expect(testPage.getByRole('table').nth(1).getByRole('row', { name: /August 2027/ }).elements()).toHaveLength(0);
	});

	it('sends nothing: no request, no storage', async () => {
		const storedBefore = localStorage.length;
		const sessionBefore = sessionStorage.length;
		const fetchSpy = vi.fn();
		vi.stubGlobal('fetch', fetchSpy);
		try {
			await render(PageInLayout, { page: Page });
			await testPage.getByLabelText('Due date 1', { exact: true }).fill('2027-09-10');
			expect(fetchSpy).not.toHaveBeenCalled();
			expect(localStorage.length).toBe(storedBefore);
			expect(sessionStorage.length).toBe(sessionBefore);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
