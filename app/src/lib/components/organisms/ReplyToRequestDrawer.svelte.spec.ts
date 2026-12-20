// jscpd:ignore-start -- the import and mock preamble that specs of this kind share
import { defined } from '#testing/defined.js';
import type { ApiFetchWithSession } from '#testing/routePage.js';
import { sentJson } from '#testing/sentRequests.js';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { StaffVisitRequest } from '#lib/staffVisitRequest.js';
// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
import ReplyToRequestDrawer from './ReplyToRequestDrawer.svelte';

const apiFetchWithSession = vi.hoisted(() => vi.fn<ApiFetchWithSession>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession, apiBaseURL: () => '' }));

const request: StaffVisitRequest = {
	id: 'r1',
	engagementId: 'e1',
	clientId: 'c1',
	clientName: 'Quinn Bishop',
	days: ['2026-12-18'],
// jscpd:ignore-end
	timesOfDay: [],
// jscpd:ignore-end
	note: '',
	requestedAt: '2026-12-14T15:00:00Z',
	doulas: []
};

async function setup() {
	const onSent = vi.fn();
	const onMovedOn = vi.fn();
	await render(ReplyToRequestDrawer, { open: true, practiceId: 'p1', request, onSent, onMovedOn });
	return { onSent, onMovedOn };
}

const sentBody = (call: number) => sentJson(defined(apiFetchWithSession.mock.calls[call])[1]) as Record<string, unknown>;

beforeEach(() => {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockResolvedValue(jsonResponse({ messageId: 'm1' }));
});

describe('ReplyToRequestDrawer', () => {
	it('sends the reply and leaves the request waiting', async () => {
		const { onSent } = await setup();

		await expect.element(page.getByRole('heading', { name: 'Reply to Quinn Bishop' })).toBeVisible();
		await page.getByLabelText('Message').fill('Thursday works.');
		await page.getByRole('button', { name: 'Send the reply' }).click();

		await vi.waitFor(() => expect(onSent).toHaveBeenCalledWith({ message: { messageId: 'm1' }, closed: false }));
		expect(sentBody(0)).toEqual({ body: 'Thursday works.' });
	});

	it('closes without sending on Cancel', async () => {
		await setup();

		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(page.getByRole('heading', { name: 'Reply to Quinn Bishop' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('closes the request with the reply when asked', async () => {
		const { onSent } = await setup();

		await page.getByLabelText('Message').fill('Done.');
		await page.getByRole('checkbox', { name: 'Close the request' }).click();
		await page.getByRole('button', { name: 'Send the reply' }).click();

		await vi.waitFor(() => expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ closed: true })));
		expect(sentBody(0)).toEqual({ body: 'Done.', closesVisitRequestId: 'r1' });
	});

	it('keeps what was typed when someone answered first, and sends it as a plain Message', async () => {
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ message: 'Someone already answered that request', code: 'VISIT_REQUEST_NOT_WAITING' }, 409)
		);
		const { onSent, onMovedOn } = await setup();

		await page.getByLabelText('Message').fill('Thursday works.');
		await page.getByRole('checkbox', { name: 'Close the request' }).click();
		await page.getByRole('button', { name: 'Send the reply' }).click();

		await expect.element(page.getByText('Someone already answered that request')).toBeVisible();
		expect(onMovedOn).toHaveBeenCalledOnce();
		expect(onSent).not.toHaveBeenCalled();
		await expect.element(page.getByLabelText('Message')).toHaveValue('Thursday works.');
		expect(page.getByRole('checkbox', { name: 'Close the request' }).elements()).toHaveLength(0);

		await page.getByRole('button', { name: 'Send as a Message' }).click();

		await vi.waitFor(() => expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ closed: false })));
		expect(sentBody(1)).toEqual({ body: 'Thursday works.' });
	});

	it('shows another refusal against the message', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'Invalid', details: { body: 'Enter a message' } }, 400));
		await setup();

		await page.getByRole('button', { name: 'Send the reply' }).click();

		await expect.element(page.getByText('Enter a message').first()).toBeVisible();
	});
});
