import '#lib/styles/app.css';
import type { ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ChosenCare from './ChosenCare.svelte';

const care = { engagementId: 'engagement-1', clientName: 'Millie Boyd', line: 'Birth, due Jan 4' };

async function setup(overrides: Partial<ComponentProps<typeof ChosenCare>> = {}) {
	const onChange = vi.fn();
	await render(ChosenCare, { care, onChange, ...overrides });
	return { onChange };
}

describe('ChosenCare.svelte', () => {
	it('says whose care it is and which, and asks for another when Change is pressed', async () => {
		const { onChange } = await setup();

		await expect.element(page.getByText('Millie Boyd')).toBeVisible();
		await expect.element(page.getByText('Birth, due Jan 4')).toBeVisible();
		await page.getByRole('button', { name: 'Change whose care' }).click();
		expect(onChange).toHaveBeenCalledOnce();
	});

	it('is the name alone, with no Change, where the care is fixed and its kind unsaid', async () => {
		await setup({ care: { ...care, line: '' }, onChange: undefined });

		await expect.element(page.getByText('Millie Boyd')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});
});
