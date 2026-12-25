import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import MoneyInput from './MoneyInput.svelte';

describe('MoneyInput', () => {
	it('is a text box with the decimal keyboard, so no arrow or scroll changes the amount', async () => {
		const onInput = vi.fn();
		await render(MoneyInput, { ariaLabel: 'Fee (USD)', value: '45.00', onInput });

		const field = page.getByRole('textbox', { name: 'Fee (USD)' });
		await expect.element(field).toHaveAttribute('type', 'text');
		await expect.element(field).toHaveAttribute('inputmode', 'decimal');
		await expect.element(page.getByText('$', { exact: true })).toHaveAttribute('aria-hidden', 'true');

		await field.fill('$1,250.50');
		expect(onInput).toHaveBeenCalledWith('$1,250.50');
	});

	it('passes a refusal to the box', async () => {
		await render(MoneyInput, { ariaLabel: 'Fee (USD)', value: '', onInput: vi.fn(), invalid: true, required: true });

		const field = page.getByRole('textbox', { name: 'Fee (USD)' });
		await expect.element(field).toHaveAttribute('aria-invalid', 'true');
		await expect.element(field).toBeRequired();
	});
});
