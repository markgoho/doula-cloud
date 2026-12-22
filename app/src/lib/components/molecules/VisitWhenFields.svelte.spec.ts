import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import VisitWhenFields from './VisitWhenFields.svelte';

const TOGETHER = 'Enter a day and a time, or leave both empty.';

async function setup(options: { isOptional?: boolean; dayError?: string; timeError?: string; zoneHint?: string; endTime?: string; endError?: string; dayInWords?: string; askedDays?: string[] } = {}) {
	await render(VisitWhenFields, { dayId: 'day', timeId: 'time', endId: 'end', endTime: '', day: '2026-12-17', time: '14:30', ...options });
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

	it('asks for an end that may be left empty, and says what is wrong with one', async () => {
		await setup({ endError: 'Enter an end time after the Visit starts' });

		await expect.element(page.getByLabelText('End time (optional)')).toHaveValue('');
		await expect.element(page.getByLabelText('End time (optional)')).toHaveAccessibleDescription('Enter an end time after the Visit starts');
	});

	it('moves the end with the start, so the Visit keeps its length', async () => {
		await setup({ endTime: '16:00' });
		const time = page.getByLabelText('Time', { exact: true });
		const end = page.getByLabelText('End time (optional)');

		await time.fill('22:30');
		await expect.element(end).toHaveValue('00:00');
		await time.fill('');
		await expect.element(end).toHaveValue('00:00');
		await time.fill('21:30');
		await expect.element(end).toHaveValue('23:00');
		await end.fill('');
		await time.fill('09:00');
		await expect.element(end).toHaveValue('');
	});

	it('says the day beside the days asked for only when the Visit ends on the next one', async () => {
		await setup({ askedDays: ['2026-12-17'], dayInWords: 'Thursday, December 17 to Friday', endTime: '16:00' });
		await expect.element(page.getByRole('status')).toHaveTextContent('');

		await page.getByLabelText('End time (optional)').fill('06:00');

		await expect.element(page.getByRole('status')).toHaveTextContent('Thursday, December 17 to Friday');
	});
});
