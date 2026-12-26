import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FindField from './FindField.svelte';

async function setup(value: string, errorId?: string) {
	const onInput = vi.fn();
	await render(FindField, { label: 'Find a Doula', id: 'doula', value, onInput, errorId });
	return onInput;
}

const box = () => page.getByRole('searchbox', { name: 'Find a Doula' });

describe('FindField', () => {
	it('is a labeled box under the id given, with nothing to clear while empty', async () => {
		const onInput = await setup('');

		await expect.element(box()).toHaveAttribute('id', 'doula');
		await expect.element(page.getByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
		await box().fill('pri');
		expect(onInput).toHaveBeenCalledWith('pri');
	});

	it('clears, and keeps focus in the box', async () => {
		const onInput = await setup('pri');

		await page.getByRole('button', { name: 'Clear search' }).click();

		expect(onInput).toHaveBeenCalledWith('');
		await expect.element(box()).toHaveFocus();
	});

	it('is marked refused, and says why, with its question', async () => {
		const refusal = document.createElement('p');
		refusal.id = 'refusal';
		refusal.textContent = 'Select who is away';
		document.body.append(refusal);
		await setup('', 'refusal');

		await expect.element(box()).toBeInvalid();
		await expect.element(box()).toHaveAccessibleDescription('Select who is away');
		refusal.remove();
	});
});
