import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { TERMS_FIELD_IDS, type TermsDraft, type TermsOffer } from '#lib/contractTerms.js';
import type { FormError } from '#lib/formErrors.js';
import ContractTermsFields from './ContractTermsFields.svelte';

const filled: TermsDraft = { soldBy: 'hour', price: '1800.00', hours: '24', overnightHours: '8', hourlyRate: '45.00', overnightRate: '55.00' };
const both: TermsOffer = { soldBy: ['price', 'hour'], hasOvernight: true };

interface SetupOptions {
	terms?: Partial<TermsDraft>;
	offer?: Partial<TermsOffer>;
	errors?: FormError[];
	canPrice?: boolean;
	canReadMoney?: boolean;
}

async function setup({ terms, offer, errors = [], canPrice = true, canReadMoney = true }: SetupOptions = {}) {
	const onChange = vi.fn();
	await render(ContractTermsFields, {
		terms: { ...filled, ...terms },
		offer: { ...both, ...offer },
		errors,
		canPrice,
		canReadMoney,
		onChange
	});
	return { onChange };
}

const field = (name: string) => page.getByLabelText(name, { exact: true });
const question = () => page.getByRole('group', { name: 'How is this care sold?' });

describe('ContractTermsFields', () => {
	it('asks how the care is sold where there are two ways, and shows the refusal with it', async () => {
		const { onChange } = await setup({
			terms: { soldBy: undefined },
			errors: [{ message: 'Select how this care is sold', targetId: TERMS_FIELD_IDS.soldBy }]
		});

		await expect.element(question()).toBeVisible();
		await expect.element(page.getByText('Select how this care is sold')).toBeVisible();
		expect(document.querySelector(`#${TERMS_FIELD_IDS.soldBy}`)).not.toBeNull();
		expect(page.getByRole('spinbutton').elements()).toHaveLength(0);
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
		await page.getByRole('radio', { name: 'By the hour' }).click();

		expect(onChange).toHaveBeenCalledWith({ soldBy: 'hour' });
	});

	it('takes hours and a rate for daytime and for overnight, and prices them', async () => {
		const { onChange } = await setup();

		await expect.element(page.getByText('$1,520.00')).toBeVisible();
		await field('Hours, daytime').fill('30');
		await field('Daytime rate, per hour, in dollars').fill('50');
		await field('Hours, overnight').fill('10');
		await field('Overnight rate, per hour, in dollars').fill('60');

		expect(onChange.mock.calls.map(([change]) => change as Partial<TermsDraft>)).toEqual([
			{ hours: '30' },
			{ hourlyRate: '50' },
			{ overnightHours: '10' },
			{ overnightRate: '60' }
		]);
	});

	it('says neither daytime nor overnight at one hourly rate', async () => {
		await setup({ offer: { soldBy: ['hour'], hasOvernight: false } });

		await expect.element(field('Hours')).toHaveValue(24);
		await expect.element(field('Hourly rate, in dollars')).toHaveValue('45.00');
		await expect.element(page.getByText('$1,080.00')).toBeVisible();
		expect(page.getByText(/daytime|overnight/i).elements()).toHaveLength(0);
		expect(question().elements()).toHaveLength(0);
	});

	it('takes one price', async () => {
		const { onChange } = await setup({ terms: { soldBy: 'price' }, offer: { soldBy: ['price'] } });

		await field('Price, in dollars').fill('2000');

		expect(onChange).toHaveBeenCalledWith({ price: '2000' });
		expect(question().elements()).toHaveLength(0);
	});

	it('shows an employed Doula the price with nothing to change it by', async () => {
		await setup({ canPrice: false });

		await expect.element(page.getByText('$1,520.00')).toBeVisible();
		expect(page.getByLabelText(/rate/).elements()).toHaveLength(0);
	});

	it('shows an employed Doula one price as a fact', async () => {
		await setup({ canPrice: false, terms: { soldBy: 'price' } });

		await expect.element(page.getByText('$1,800.00')).toBeVisible();
		expect(page.getByRole('spinbutton').elements()).toHaveLength(0);
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
	});

	it.each(['hour', 'price'] as const)('shows a contractor no money, sold by %s (ADR-0008)', async (soldBy) => {
		await setup({ canPrice: false, canReadMoney: false, terms: { soldBy } });

		await expect.element(question()).toBeVisible();
		expect(page.getByLabelText(/^Hours/).elements()).toHaveLength(soldBy === 'hour' ? 2 : 0);
		expect(page.getByText(/\$|Price/).elements()).toHaveLength(0);
	});

	it('asks for the hours included with one birth', async () => {
		const { onChange } = await setup({ terms: { includedHours: '12' }, offer: { soldBy: [], hasOvernight: false, hasIncluded: true } });

		await field('Postpartum hours included').fill('20');

		expect(onChange).toHaveBeenCalledWith({ includedHours: '20' });
		expect(page.getByRole('spinbutton').elements()).toHaveLength(1);
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
	});

	it('adds an overnight rate to a Draft at one rate', async () => {
		const { onChange } = await setup({ offer: { soldBy: ['hour'], hasOvernight: false, canAddOvernight: true } });

		await page.getByRole('button', { name: 'Add an overnight rate' }).click();

		expect(onChange).toHaveBeenCalledWith({ isOvernightAdded: true });
	});

	it('puts the cursor in the overnight hours once they are asked for', async () => {
		await setup({ terms: { isOvernightAdded: true }, offer: { soldBy: ['hour'], hasOvernight: true } });

		await expect.element(field('Hours, overnight')).toHaveFocus();
	});
});
