import '#lib/styles/app.css';
import type { ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ChosenPerson from './ChosenPerson.svelte';

async function setup(overrides: Partial<ComponentProps<typeof ChosenPerson>> = {}) {
	const onChange = vi.fn();
	await render(ChosenPerson, { name: 'Millie Boyd', line: 'Birth, due Jan 4', personId: 'e1', changeLabel: 'Change whose care', onChange, ...overrides });
	return { onChange };
}

describe('ChosenPerson.svelte', () => {
	it('says who it is and what of them, and asks for another when Change is pressed', async () => {
		const { onChange } = await setup();

		await expect.element(page.getByText('Millie Boyd')).toBeVisible();
		await expect.element(page.getByText('Birth, due Jan 4')).toBeVisible();
		await page.getByRole('button', { name: 'Change whose care' }).click();
		expect(onChange).toHaveBeenCalledOnce();
	});

	it('is the name alone, with no Change, where the person is fixed', async () => {
		await setup({ line: '', onChange: undefined });

		await expect.element(page.getByText('Millie Boyd')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});
});
