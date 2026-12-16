import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import MonthPicker from './MonthPicker.svelte';

describe('MonthPicker', () => {
	it('offers each month by name, the one shown chosen, and submits it as a GET', async () => {
		await render(MonthPicker, { action: '/costs', months: ['2026-10', '2026-09'], month: '2026-09' });

		const select = page.getByRole('combobox', { name: 'Month' });
		await expect.element(select).toHaveValue('2026-09');
		await expect.element(select.getByRole('option', { name: 'October 2026' })).toHaveAttribute('value', '2026-10');
		await expect.element(select).toHaveAttribute('name', 'month');
		const form = select.element().closest('form');
		expect(form?.getAttribute('method')).toBe('get');
		expect(form?.getAttribute('action')).toBe('/costs');
	});

	it('shows the month with a secondary button', async () => {
		await render(MonthPicker, { action: '/credits', months: ['2026-10'], month: '2026-10' });

		const button = page.getByRole('button', { name: 'Show month' });
		await expect.element(button).toBeVisible();
		await expect.element(button).toHaveAttribute('type', 'submit');
	});
});
