import { jsonResponse } from '#lib/testResponse.js';
import { defined } from '#testing/defined.js';
import { sentJson } from '#testing/sentRequests.js';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import VisitRequestDrawer from './VisitRequestDrawer.svelte';
import type { NonEmpty } from '#lib/nonEmpty.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const askableDays: NonEmpty<string> = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
const who = { name: 'Marguerite Ashworth-Delacroix-Whitfield', firstName: 'Marguerite', isPerson: true };

async function setup() {
	const onSaved = vi.fn();
	const onMovedOn = vi.fn();
	await render(VisitRequestDrawer, { open: true, engagementId: 'e1', request: undefined, askableDays, who, onSaved, onMovedOn });
	return { onSaved, onMovedOn };
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('VisitRequestDrawer', () => {
	it('says each box as the whole day, across the turn of a month', async () => {
		await setup();
		await expect.element(page.getByRole('checkbox', { name: 'Wed Dec 30' })).toBeVisible();
		await expect.element(page.getByRole('checkbox', { name: 'Fri Jan 1' })).toBeVisible();
		await expect.element(page.getByText('Marguerite picks the day and time.')).toBeVisible();
	});

	it('says an untargeted refusal in an alert and leaves the form as it was', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ code: 'RESOURCE_EXHAUSTED', message: 'Too many requests' }, 429));
		const { onSaved } = await setup();
		await page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').first().click();
		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();
		await expect.element(page.getByRole('alert').getByText('Too many requests')).toBeVisible();
		expect(onSaved).not.toHaveBeenCalled();
	});

	it('sends the days, the time and the note, then reports the request', async () => {
		const saved = { id: 'r1', days: ['2026-12-30'], timesOfDay: ['evening'], note: 'Hi', requestedAt: '2026-12-17T15:00:00Z' };
		apiFetchWithSession.mockResolvedValue(jsonResponse(saved, 201));
		const { onSaved } = await setup();
		await page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').first().click();
		await page.getByRole('checkbox', { name: 'Evening' }).click();
		await page.getByLabelText('Note (optional)').fill(' Hi ');
		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();
		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
		const body = sentJson(defined(apiFetchWithSession.mock.calls[0])[1]);
		expect(body).toEqual({ days: ['2026-12-30'], timesOfDay: ['evening'], note: 'Hi' });
	});

	it('hands a request answered meanwhile to the screen', async () => {
		apiFetchWithSession.mockResolvedValue(Response.json({ code: 'CONFLICT', message: 'One already waits' }, { status: 409 }));
		const { onMovedOn } = await setup();
		await page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').first().click();
		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();
		await vi.waitFor(() => expect(onMovedOn).toHaveBeenCalledWith('One already waits'));
	});

	it('stays open with what was picked while the first press is still being saved', async () => {
		apiFetchWithSession.mockImplementation(() =>
			Promise.resolve(
				Response.json({ code: 'IDEMPOTENCY_KEY_IN_FLIGHT', message: 'That is still being saved' }, { status: 409, headers: { 'Retry-After': '2' } })
			)
		);
		const { onMovedOn } = await setup();
		const day = page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').first();
		await day.click();
		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();
		await expect.element(page.getByText('That is still being saved')).toBeVisible();
		await expect.element(day).toBeChecked();
		await expect.element(page.getByRole('button', { name: 'Ask for a visit' }).last()).toBeEnabled();
		expect(onMovedOn).not.toHaveBeenCalled();
	});

	it('closes on Cancel', async () => {
		await setup();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(page.getByRole('group', { name: 'Which days work?' })).not.toBeInTheDocument();
	});
});
