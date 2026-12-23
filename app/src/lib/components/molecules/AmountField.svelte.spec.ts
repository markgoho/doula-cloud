import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import AmountField from './AmountField.svelte';

async function setup(properties: Partial<Parameters<typeof AmountField>[1]> = {}) {
	const onInput = vi.fn();
	await render(AmountField, { id: 'rate', label: 'Hourly rate', unit: 'dollars', value: '45.00', onInput, ...properties });
	return { onInput };
}

describe('AmountField', () => {
	it('takes dollars and cents, and says so to a reader who cannot see the "$"', async () => {
		const { onInput } = await setup();

		const field = page.getByLabelText('Hourly rate');
		await expect.element(field).toHaveValue(45);
		await expect.element(field).toHaveAccessibleDescription('In dollars');
		await field.fill('50.5');

		expect(onInput).toHaveBeenCalledWith('50.5');
	});

	it('says "in dollars" to a screen reader alone, beside a field with no hint', async () => {
		await setup({ isHintHidden: true });

		await expect.element(page.getByRole('spinbutton', { name: 'Hourly rate, in dollars' })).toBeVisible();
		expect(page.getByText('In dollars').elements()).toHaveLength(0);
	});

	it('takes hours to the quarter, and shows a refusal', async () => {
		const { onInput } = await setup({ label: 'Hours', unit: 'hours', value: '', error: 'Enter the hours' });

		const field = page.getByLabelText('Hours');
		await expect.element(field).toHaveAccessibleDescription('Enter the hours');
		await expect.element(page.getByText('hours', { exact: true })).toBeVisible();
		await field.fill('9.25');

		expect(onInput).toHaveBeenCalledWith('9.25');
		expect((field.element() as HTMLInputElement).validity.valid).toBe(true);
	});
});
