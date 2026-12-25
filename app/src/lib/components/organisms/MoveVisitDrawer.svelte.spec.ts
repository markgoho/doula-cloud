import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import MoveVisitDrawer from './MoveVisitDrawer.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { sentJson } from '#testing/sentRequests.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const scheduled = { visitId: 'v1', engagementId: 'e1', scheduledAt: '2026-12-17T19:30:00Z' };
const overnight = { visitId: 'v3', engagementId: 'e1', scheduledAt: '2026-12-18T03:00:00Z', scheduledEndAt: '2026-12-18T11:00:00Z' };
const unscheduled = { visitId: 'v2', engagementId: 'e1' };

async function setup(options: { visit?: typeof scheduled | typeof overnight | typeof unscheduled; canClear?: boolean } = {}) {
	const onMoved = vi.fn();
	await render(MoveVisitDrawer, {
		open: true,
		practiceId: 'p1',
		visit: options.visit ?? scheduled,
		description: 'Thu Dec 17, 2:30pm, Priya Raman',
		timeZone: 'America/New_York',
		canClear: options.canClear,
		onMoved
	});
	return { onMoved };
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(async () => jsonResponse({ clientEmailed: true }));
});

describe('MoveVisitDrawer', () => {
	it('opens on the Visit’s day and time and moves it', async () => {
		const { onMoved } = await setup();

		await expect.element(page.getByRole('heading', { name: 'Move the Visit' })).toBeVisible();
		await expect.element(page.getByLabelText('Day', { exact: true })).toHaveValue('2026-12-17');
		await expect.element(page.getByLabelText('Time', { exact: true })).toHaveValue('14:30');
		await page.getByLabelText('Time', { exact: true }).fill('16:00');
		await page.getByRole('button', { name: 'Move the Visit' }).click();

		await vi.waitFor(() => expect(onMoved).toHaveBeenCalledWith({ scheduledAt: '2026-12-17T21:00:00.000Z', isKept: false, isClientEmailed: true }));
		expect(apiFetchWithSession.mock.calls[0]?.[0]).toBe('/api/practices/p1/engagements/e1/visits/v1/schedule');
	});

	it('gives a Visit with no day its first, from empty fields', async () => {
		await setup({ visit: unscheduled });

		await expect.element(page.getByRole('heading', { name: 'Schedule the Visit' })).toBeVisible();
		await expect.element(page.getByLabelText('Day', { exact: true })).toHaveValue('');
		expect(page.getByRole('button', { name: 'Clear the day' }).elements()).toHaveLength(0);
	});

	it('offers to clear the day only where it is asked for', async () => {
		await setup();
		expect(page.getByRole('button', { name: 'Clear the day' }).elements()).toHaveLength(0);
	});

	it('clears the day', async () => {
		const { onMoved } = await setup({ canClear: true });

		await page.getByRole('button', { name: 'Clear the day' }).click();

		await vi.waitFor(() => expect(onMoved).toHaveBeenCalledWith({ scheduledAt: undefined, isKept: false, isClientEmailed: true }));
	});

	it('asks for what is missing and sends nothing', async () => {
		await setup({ visit: unscheduled });

		await page.getByRole('button', { name: 'Schedule the Visit' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the day of the Visit' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('carries the planned end to the new day, and says the day it ends (#3935)', async () => {
		const { onMoved } = await setup({ visit: overnight });

		await expect.element(page.getByLabelText('End time (optional)')).toHaveValue('06:00');
		await page.getByLabelText('Day', { exact: true }).fill('2026-12-20');
		await expect.element(page.getByText('Sunday, December 20 to Monday')).toBeVisible();
		await page.getByRole('button', { name: 'Move the Visit' }).click();

		await vi.waitFor(() =>
			expect(onMoved).toHaveBeenCalledWith({ scheduledAt: '2026-12-21T03:00:00.000Z', scheduledEndAt: '2026-12-21T11:00:00.000Z', isKept: false, isClientEmailed: true })
		);
	});

	it('takes the end off when it is emptied', async () => {
		const { onMoved } = await setup({ visit: overnight });

		await page.getByLabelText('End time (optional)').fill('');
		await page.getByRole('button', { name: 'Move the Visit' }).click();

		await vi.waitFor(() => expect(onMoved).toHaveBeenCalled());
		expect(sentJson(apiFetchWithSession.mock.calls[0]?.[1])).toEqual({
			scheduledAt: '2026-12-18T03:00:00.000Z',
			was: { scheduledAt: overnight.scheduledAt, scheduledEndAt: overnight.scheduledEndAt }
		});
	});

	it('says what the BFF refused beside the end time', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'No', details: { scheduledEndAt: 'Enter an end time after the Visit starts' } }, 400)
		);

		await page.getByRole('button', { name: 'Move the Visit' }).click();

		await expect.element(page.getByLabelText('End time (optional)')).toHaveAttribute('aria-invalid', 'true');
	});

	it.each([
		{ visit: scheduled, press: 'Move the Visit', again: 'Move anyway' },
		{ visit: unscheduled, press: 'Schedule the Visit', again: 'Schedule anyway' }
	])('names every Visit it overlaps, then saves on $again', async ({ visit, press, again }) => {
		const other = { staffId: 's1', staffName: 'Priya Raman' };
		const { onMoved } = await setup({ visit });
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse(
				{
					code: 'VISIT_OVERLAP',
					message: 'Priya Raman already has a Visit then',
					overlaps: [
						{ ...other, scheduledAt: '2026-12-17T15:00:00Z', scheduledEndAt: '2026-12-17T17:00:00Z' },
						{ ...other, scheduledAt: '2026-12-17T16:00:00Z' }
					]
				},
				409
			)
		);
		await page.getByLabelText('Day', { exact: true }).fill('2026-12-17');
		await page.getByLabelText('Time', { exact: true }).fill('11:00');
		await page.getByRole('button', { name: press }).click();

		await expect
			.element(page.getByText('Overlaps 2 Visits: Priya Raman, Thu Dec 17, 10:00am to 12:00pm; Priya Raman, Thu Dec 17, 11:00am'))
			.toBeVisible();
		await page.getByRole('button', { name: again }).click();

		await vi.waitFor(() => expect(onMoved).toHaveBeenCalled());
		expect(sentJson(apiFetchWithSession.mock.calls[1]?.[1])).toMatchObject({ allowOverlap: true });
	});
});
