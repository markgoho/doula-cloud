import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import MoveVisitDrawer from './MoveVisitDrawer.svelte';

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession, apiBaseURL: () => '' }));

const scheduled = { visitId: 'v1', engagementId: 'e1', scheduledAt: '2026-12-17T19:30:00Z' };
const unscheduled = { visitId: 'v2', engagementId: 'e1' };

async function setup(options: { visit?: typeof scheduled | typeof unscheduled; canClear?: boolean } = {}) {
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
	apiFetchWithSession.mockResolvedValue(jsonResponse({}));
});

describe('MoveVisitDrawer', () => {
	it('opens on the Visit’s day and time and moves it', async () => {
		const { onMoved } = await setup();

		await expect.element(page.getByRole('heading', { name: 'Move the Visit' })).toBeVisible();
		await expect.element(page.getByLabelText('Day', { exact: true })).toHaveValue('2026-12-17');
		await expect.element(page.getByLabelText('Time', { exact: true })).toHaveValue('14:30');
		await page.getByLabelText('Time', { exact: true }).fill('16:00');
		await page.getByRole('button', { name: 'Move the Visit' }).click();

		await vi.waitFor(() => expect(onMoved).toHaveBeenCalledWith({ scheduledAt: '2026-12-17T21:00:00.000Z' }));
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

		await vi.waitFor(() => expect(onMoved).toHaveBeenCalledWith({ scheduledAt: undefined }));
	});

	it('asks for what is missing and sends nothing', async () => {
		await setup({ visit: unscheduled });

		await page.getByRole('button', { name: 'Schedule the Visit' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the day of the Visit' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
