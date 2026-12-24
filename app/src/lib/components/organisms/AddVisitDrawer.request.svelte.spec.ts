import { sentJson } from '#testing/sentRequests.js';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { StaffVisitRequest } from '#lib/staffVisitRequest.js';
// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
import AddVisitDrawer from './AddVisitDrawer.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const request: StaffVisitRequest = {
	id: 'r1',
	engagementId: 'e1',
	clientId: 'c1',
	clientName: 'Quinn Bishop',
	days: ['2026-12-15', '2026-12-18', '2026-12-21'],
// jscpd:ignore-end
	timesOfDay: ['morning', 'evening'],
	note: 'Could we go over the birth plan again?',
	requestedAt: '2026-12-14T15:00:00Z',
	doulas: []
};

async function setup(asked: StaffVisitRequest = request) {
	const onAdded = vi.fn();
	const onRequestMovedOn = vi.fn();
	await render(AddVisitDrawer, {
		open: true,
		practiceId: 'p1',
		callerStaffId: 'staff-1',
		canName: false,
		doesCallerJoin: true,
		timeZone: 'America/New_York',
		now: new Date('2026-12-16T13:00:00Z'),
		day: '',
		request: asked,
		onRequestMovedOn,
		onAdded
	});
	return { onAdded, onRequestMovedOn };
}

const bodyOfFirstCall = () => sentJson(apiFetchWithSession.mock.calls[0]?.[1]) as Record<string, unknown>;

beforeEach(() => {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockResolvedValue(jsonResponse({ visitId: 'v', notifiedStaffIds: [] }));
});

describe('AddVisitDrawer answering a Visit request', () => {
	it('names the Client, shows the note, and offers the days still ahead with Another day', async () => {
		await setup();

		await expect.element(page.getByText('Quinn Bishop')).toBeVisible();
		await expect.element(page.getByText('Could we go over the birth plan again?')).toBeVisible();
		await expect.element(page.getByRole('radio', { name: 'Fri Dec 18' })).toBeChecked();
		await expect.element(page.getByRole('radio', { name: 'Mon Dec 21' })).toBeVisible();
		await expect.element(page.getByRole('radio', { name: 'Another day' })).toBeVisible();
		expect(page.getByRole('radio', { name: 'Tue Dec 15' }).elements()).toHaveLength(0);
		await expect.element(page.getByText('Morning or evening asked for')).toBeVisible();
	});

	it('saves the Visit with the request it answers', async () => {
// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
		const { onAdded } = await setup();

		await page.getByLabelText('Time', { exact: true }).fill('10:00');
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith({ visitId: 'v', scheduledAt: '2026-12-18T15:00:00.000Z', staffId: undefined, emailed: [] }));
// jscpd:ignore-end
		expect(bodyOfFirstCall()).toMatchObject({ visitRequestId: 'r1' });
	});

	it('takes another day by the date box', async () => {
		const { onAdded } = await setup();

		await page.getByRole('radio', { name: 'Another day' }).click();
		await page.getByLabelText('Day', { exact: true }).fill('2026-12-29');
		await page.getByLabelText('Time', { exact: true }).fill('09:00');
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith(expect.objectContaining({ scheduledAt: '2026-12-29T14:00:00.000Z' })));
	});

	it('goes back to a day asked after looking at Another day', async () => {
		const { onAdded } = await setup();

		await page.getByRole('radio', { name: 'Another day' }).click();
		await page.getByRole('radio', { name: 'Mon Dec 21' }).click();
		await page.getByLabelText('Time', { exact: true }).fill('09:00');
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith(expect.objectContaining({ scheduledAt: expect.stringContaining('2026-12-21') as string })));
	});

	it('opens on Another day when every day asked has passed', async () => {
		await setup({ ...request, days: ['2026-12-14'], timesOfDay: [] });

		await expect.element(page.getByRole('radio', { name: 'Another day' })).toBeChecked();
		expect(page.getByText('asked for').elements()).toHaveLength(0);
	});

	it('says so when someone answered first, keeps the form, and then adds the Visit on its own', async () => {
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ message: 'Someone already answered that request', code: 'VISIT_REQUEST_NOT_WAITING' }, 409)
		);
// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
		const { onAdded, onRequestMovedOn } = await setup();

		await page.getByLabelText('Time', { exact: true }).fill('10:00');
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(page.getByText('Someone already answered that request').first()).toBeVisible();
		expect(onRequestMovedOn).toHaveBeenCalledOnce();
		expect(onAdded).not.toHaveBeenCalled();
		await expect.element(page.getByLabelText('Time', { exact: true })).toHaveValue('10:00');

		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(onAdded).toHaveBeenCalledOnce());
		expect(sentJson(apiFetchWithSession.mock.calls[1]?.[1])).not.toHaveProperty('visitRequestId');
	});

	it.each([
		{ on: 'the birth already', doulas: [{ staffId: 'staff-1', name: 'Priya Raman' }], lines: 0 },
		{ on: 'no Doula yet', doulas: [], lines: 1 }
	])('reads who is on the birth off the request, with $on (#4502)', async ({ doulas, lines }) => {
		await setup({ ...request, doulas });

		await expect.element(page.getByLabelText('Time', { exact: true })).toBeVisible();
		await vi.waitFor(() => expect(page.getByText('Adds you to this birth').elements()).toHaveLength(lines));
	});

	it('shows any other refusal as it is', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'That Visit cannot be added.' }, 409));
		const { onRequestMovedOn } = await setup();

		await page.getByLabelText('Time', { exact: true }).fill('10:00');
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(page.getByRole('link', { name: 'That Visit cannot be added.' })).toBeVisible();
// jscpd:ignore-end
		expect(onRequestMovedOn).not.toHaveBeenCalled();
	});
});
