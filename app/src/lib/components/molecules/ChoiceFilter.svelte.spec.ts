import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ChoiceFilter from './ChoiceFilter.svelte';

const five = ['Ana', 'Bo', 'Cy', 'Dee', 'Eve'].map((label) => ({ value: label.toLowerCase(), label }));
const six = [...five, { value: 'flo', label: 'Flo' }];

async function setup(over: { choices?: typeof five; chosen?: string[]; isAwaited?: boolean } = {}) {
	const onChoose = vi.fn();
	await render(ChoiceFilter, {
		name: 'person',
		label: 'Done by',
		choices: five,
		chosen: [],
		everyLabel: 'Anyone',
		severalLabel: (count: number) => `${count} people`,
		hrefOf: (chosen: string[]) => `#${chosen.join('+')}`,
		onChoose,
		...over
	});
	return { onChoose, select: page.getByRole('combobox', { name: 'Done by' }) };
}

describe('ChoiceFilter', () => {
	it('shows up to five as boxes, and adds each press to the ones on', async () => {
		const { onChoose, select } = await setup({ chosen: ['bo'] });

		await expect.element(select).not.toBeInTheDocument();
		await expect.element(page.getByRole('checkbox')).toHaveLength(5);
		await expect.element(page.getByRole('checkbox', { name: 'Bo' })).toBeChecked();
		await expect.element(page.getByRole('checkbox', { name: 'Dee' })).toHaveAttribute('href', '#bo+dee');
		await page.getByRole('checkbox', { name: 'Dee' }).click();
		expect(onChoose).toHaveBeenLastCalledWith(['bo', 'dee']);
		await page.getByRole('checkbox', { name: 'Bo' }).click();
		expect(onChoose).toHaveBeenLastCalledWith([]);
	});

	it('leaves a press meant for a new tab to the browser', async () => {
		const { onChoose } = await setup();
		const box = page.getByRole('checkbox', { name: 'Ana' });
		box.element().addEventListener('click', (event) => event.preventDefault());

		await userEvent.keyboard('{Shift>}');
		await box.click({ modifiers: ['Shift'] });
		await userEvent.keyboard('{/Shift}');

		expect(onChoose).not.toHaveBeenCalled();
	});

	it('is one dropdown past five', async () => {
		const { onChoose, select } = await setup({ choices: six });

		await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();
		await expect.element(select).toHaveDisplayValue('Anyone');
		await select.selectOptions('Flo');
		expect(onChoose).toHaveBeenLastCalledWith(['flo']);
	});

	it('says how many an address names past five', async () => {
		const { onChoose, select } = await setup({ choices: six, chosen: ['ana', 'flo'] });

		await expect.element(select).toHaveDisplayValue('2 people');
		await select.selectOptions('Anyone');
		expect(onChoose).toHaveBeenLastCalledWith([]);
	});

	it('holds its place with one disabled dropdown until the choices are read', async () => {
		const { select } = await setup({ choices: [], isAwaited: true });

		await expect.element(select).toBeDisabled();
	});
});
