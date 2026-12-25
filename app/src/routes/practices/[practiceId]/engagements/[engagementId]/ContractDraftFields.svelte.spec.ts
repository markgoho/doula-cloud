import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { contractPaneSection, draftOf } from '#testing/contractSection.js';
import ContractDraftFields from './ContractDraftFields.svelte';
import type { Properties } from './ContractPane.types.js';

const names = { practice_name: 'Riverside Doulas', client_name: 'Imani Brooks' };
const everyField = ['practice_name', 'client_name', 'engagement_start_date', 'engagement_end_date'];
const byTheHour = {
	terms: { soldBy: 'hour', price: '', hours: '24', overnightHours: '40', hourlyRate: '45.00', overnightRate: '55.00' },
	termsOffer: { soldBy: ['hour'], hasOvernight: true }
} as const;

async function setup(section: Partial<Properties['section']> = {}) {
	const values = section.draft ?? names;
	const changeTerms = vi.fn();
	const drawn = (more: Partial<Properties['section']> = {}) =>
		contractPaneSection({ contract: draftOf({ values }), draft: values, editableFields: everyField, changeTerms, ...section, ...more });
	const screen = await render(ContractDraftFields, { section: drawn() });
	return { changeTerms, redraw: (more: Partial<Properties['section']>) => screen.rerender({ section: drawn(more) }) };
}

const button = (name: string) => page.getByRole('button', { name, exact: true });
const field = (name: string) => page.getByLabelText(name, { exact: true });
const buttons = () => page.getByRole('button').elements().map((element) => element.textContent.trim());
const fields = () => [...document.querySelectorAll('input')].map((element) => element.labels?.[0]?.textContent.trim());

describe('ContractDraftFields (#4759)', () => {
	it('asks only for what a new Contract by the hour still needs', async () => {
		await setup(byTheHour);

		await expect.element(page.getByText('24 hours at $45.00 an hour')).toBeVisible();
		await expect.element(page.getByText('Imani Brooks')).toBeVisible();
		expect(fields()).toEqual(['Care start date', 'Care end date']);
		expect(buttons()).toEqual(['Change hours and rates', 'Change names']);
	});

	it('opens the hours and rates in place of the rest, and goes back', async () => {
		await setup({ ...byTheHour, draft: { ...names, engagement_start_date: '2027-01-12' } });

		await button('Change hours and rates').click();

		await expect.element(field('Hours, daytime')).toHaveFocus();
		expect(fields()).toHaveLength(4);
		await expect.element(page.getByText('Jan 12, 2027')).toBeVisible();
		await expect.element(page.getByText('None yet')).toBeVisible();
		expect(buttons()).toEqual(['Change the other details']);

		await button('Change the other details').click();

		await expect.element(field('Care start date')).toHaveFocus();
		expect(fields()).toHaveLength(2);
	});

	it('opens a held name to change', async () => {
		await setup();

		await button('Change names').click();

		await expect.element(field('Practice name')).toHaveFocus();
		await expect.element(field('Client name')).toHaveValue('Imani Brooks');
		expect(buttons()).toEqual([]);
	});

	it('asks for a name nobody holds', async () => {
		await setup({ editableFields: ['practice_name', 'client_name'], draft: { practice_name: 'Riverside Doulas', client_name: ' ' } });

		expect(fields()).toEqual(['Client name']);
		await expect.element(page.getByText('Riverside Doulas')).toBeVisible();
	});

	it('asks nothing where both names are held and nothing else is on the Contract', async () => {
		await setup({ editableFields: ['practice_name', 'client_name'] });

		await expect.element(button('Change names')).toBeVisible();
		expect(fields()).toEqual([]);
	});

	it('keeps care sold at one price on one form', async () => {
		await setup({ termsOffer: { soldBy: ['price'], hasOvernight: false } });

		expect(fields()).toEqual(['Price', 'Care start date', 'Care end date']);
	});

	it.each([
		['Change price', { canDecide: true, terms: { ...byTheHour.terms, soldBy: 'price', price: '1800' } }],
		['Change hours', { canDecide: false, canReadMoney: false }]
	] as const)('offers "%s"', async (name, section) => {
		await setup({ ...byTheHour, ...section });

		await expect.element(button(name)).toBeVisible();
	});

	it('opens the terms at a refusal, and keeps them open once it is answered', async () => {
		const { changeTerms, redraw } = await setup({
			...byTheHour,
			formErrors: [{ message: 'Enter the daytime hours', targetId: 'contract-hours' }]
		});

		await expect.element(field('Hours, daytime')).toHaveAccessibleDescription(/Enter the daytime hours/);
		expect(buttons()).toEqual([]);
		await field('Hours, daytime').fill('30');
		await redraw({ formErrors: [] });

		expect(changeTerms).toHaveBeenCalledWith({ hours: '30' });
		await expect.element(field('Hours, daytime')).toBeVisible();
		await expect.element(button('Change the other details')).toBeVisible();
	});
});
