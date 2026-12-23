import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import InPlaceDate from './InPlaceDate.svelte';
import { RefusalError } from '#lib/formErrors.js';

async function setup(properties: { value?: string; blankError?: string; onSave?: (day: string) => Promise<void> } = {}) {
	const onSave = vi.fn(properties.onSave ?? (async () => {}));
	const onCancel = vi.fn();
	await render(InPlaceDate, { label: 'Family decides by', ...properties, onSave, onCancel });
	return { onSave, onCancel };
}

describe('InPlaceDate', () => {
	it('takes focus, and saves the day from the keyboard', async () => {
		const { onSave } = await setup();
		const field = page.getByLabelText('Family decides by');
		await expect.element(field).toHaveFocus();
		await field.fill('2027-01-08');
		await userEvent.keyboard('{Enter}');
		await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith('2027-01-08'));
	});

	it('refuses a blank field where a date is needed', async () => {
		const { onSave } = await setup({ blankError: 'Enter the day the family decides by' });
		await page.getByRole('button', { name: 'Save' }).click();
		await expect.element(page.getByText('Enter the day the family decides by')).toBeVisible();
		expect(onSave).not.toHaveBeenCalled();
	});

	it('saves a blank field where the date can be cleared', async () => {
		const { onSave } = await setup({ value: '2027-01-04' });
		await page.getByLabelText('Family decides by').fill('');
		await page.getByRole('button', { name: 'Save' }).click();
		await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith(''));
	});

	it.each([
		[400, 'The day the family decides by must be today or later'],
		[403, 'Refused']
	])('says a refusal beside the field (%i)', async (status, message) => {
		await setup({
			value: '2020-01-01',
			onSave: () => Promise.reject(new RefusalError('Refused', status === 400 ? { familyDecidesBy: message } : undefined, status))
		});
		await page.getByRole('button', { name: 'Save' }).click();
		await expect.element(page.getByText(message)).toBeVisible();
	});

	it('hands Cancel to the caller', async () => {
		const { onCancel } = await setup();
		await page.getByRole('button', { name: 'Cancel' }).click();
		expect(onCancel).toHaveBeenCalled();
	});
});
