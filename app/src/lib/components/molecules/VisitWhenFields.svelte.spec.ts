import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import VisitWhenFields from './VisitWhenFields.svelte';

const TOGETHER = 'Enter a day and a time, or leave both empty.';

async function setup(options: { isOptional?: boolean; dayError?: string; timeError?: string; zoneHint?: string } = {}) {
	await render(VisitWhenFields, { dayId: 'day', timeId: 'time', day: '2026-12-17', time: '14:30', ...options });
}

describe('VisitWhenFields', () => {
	it('asks for a day and a time, filled with what it was given', async () => {
		await setup();

		await expect.element(page.getByLabelText('Day', { exact: true })).toHaveValue('2026-12-17');
		await expect.element(page.getByLabelText('Time', { exact: true })).toHaveValue('14:30');
	});

	it('says the two go together, on both fields, when a Visit can have no day yet', async () => {
		await setup({ isOptional: true, zoneHint: 'Eastern Time', timeError: 'Enter the time of the Visit' });

		await expect.element(page.getByText(TOGETHER)).toBeVisible();
		await expect.element(page.getByLabelText('Day', { exact: true })).toHaveAccessibleDescription(TOGETHER);
		await expect
			.element(page.getByLabelText('Time', { exact: true }))
			.toHaveAccessibleDescription(`${TOGETHER} Eastern Time Enter the time of the Visit`);
	});

	it('says nothing about leaving them empty where both are asked for', async () => {
		await setup();

		await expect.element(page.getByLabelText('Day', { exact: true })).toBeVisible();
		expect(page.getByText(TOGETHER).elements()).toHaveLength(0);
	});

	it("names the Practice's zone and what is wrong with each answer", async () => {
		await setup({ zoneHint: 'Eastern Time', dayError: 'Enter the day of the Visit', timeError: 'Enter the time of the Visit' });

		await expect.element(page.getByText('Eastern Time')).toBeVisible();
		await expect.element(page.getByText('Enter the day of the Visit')).toBeVisible();
		await expect.element(page.getByText('Enter the time of the Visit')).toBeVisible();
	});
});
