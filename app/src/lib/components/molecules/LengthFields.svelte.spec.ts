import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LengthFields from './LengthFields.svelte';

async function setup(properties: Partial<Parameters<typeof LengthFields>[1]> = {}) {
	const onChange = vi.fn();
	await render(LengthFields, { name: 'length', legend: 'How long it lasted', parts: { hours: '8', minutes: '20' }, onChange, ...properties });
	const group = page.getByRole('group', { name: 'How long it lasted' });
	return { onChange, group, hours: group.getByLabelText('Hours'), minutes: group.getByLabelText('Minutes') };
}

describe('LengthFields', () => {
	it('asks one length in hours and minutes, each kept when the other changes', async () => {
		const { onChange, hours, minutes } = await setup();

		await expect.element(hours).toHaveValue('8');
		await expect.element(minutes).toHaveValue('20');
		await hours.fill('10');
		await minutes.fill('5');

		expect(onChange).toHaveBeenCalledWith({ hours: '10', minutes: '20' });
		expect(onChange).toHaveBeenCalledWith({ hours: '8', minutes: '5' });
	});

	it('says one refusal for the group and marks both boxes', async () => {
		const { group, hours, minutes } = await setup({ error: 'Enter how long it lasted' });

		await expect.element(group).toHaveAccessibleDescription('Enter how long it lasted');
		await expect.element(hours).toHaveAttribute('aria-invalid', 'true');
		await expect.element(minutes).toHaveAttribute('aria-invalid', 'true');
	});

	it('keeps both boxes inside a 320px screen', async () => {
		await page.viewport(320, 640);
		const { minutes } = await setup();

		expect(minutes.element().getBoundingClientRect().right).toBeLessThanOrEqual(320);
	});
});
