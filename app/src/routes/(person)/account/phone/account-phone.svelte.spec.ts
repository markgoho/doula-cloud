import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { PHONE_REFUSAL } from '#lib/contactDetails.js';
import { jsonResponse } from '#lib/testResponse.js';
import { loadAccountSession, resetAccountSession } from '../../session.svelte.js';
import { session } from '../page.fixture.js';
import Page from './+page.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome, takeOutcome: vi.fn() }));

async function setup({
	stored = '+15855550142',
	saveResponse = jsonResponse({ phone: '+15855550199' })
}: { stored?: string; saveResponse?: Response } = {}) {
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(path === '/api/staff/session' ? jsonResponse({ ...session, phone: stored }) : saveResponse)
	);
	await render(Page, {});
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	gotoWithOutcome.mockReset();
	resetAccountSession();
});

const field = () => testPage.getByLabelText('Phone number');
const save = () => testPage.getByRole('button', { name: 'Save' }).click();
const sent = (phone: string) => ({
	method: 'PUT',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify({ phone })
});

describe('the phone number question', () => {
	it('shows the stored number the way the app shows one', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'What is your phone number?' })).toBeVisible();
		await expect.element(field()).toHaveValue('(585) 555-0142');
	});

	it('sends what was typed and goes back to the account', async () => {
		await setup({ stored: '' });

		await field().fill('585 555 0199');
		await save();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/phone', sent('585 555 0199'));
		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith('/account', 'Phone number saved.'));
	});

	it('clears the number with an empty field', async () => {
		await setup({ saveResponse: jsonResponse({ phone: '' }) });
		await expect.element(field()).toHaveValue('(585) 555-0142');

		await field().fill('');
		await save();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/phone', sent(''));
		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith('/account', 'Phone number removed.'));
	});

	it('refuses a number it cannot read without sending it', async () => {
		await setup({ stored: '' });

		await field().fill('call me');
		await save();

		await expect.element(testPage.getByRole('link', { name: PHONE_REFUSAL })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith('/api/staff/phone', expect.anything());
	});

	it('puts a refusal from the server on the field', async () => {
		await setup({
			saveResponse: jsonResponse({ code: 'invalid_argument', message: 'no', details: { phone: PHONE_REFUSAL } }, 400)
		});
		await expect.element(field()).toHaveValue('(585) 555-0142');

		await save();

		await expect.element(testPage.getByRole('link', { name: PHONE_REFUSAL })).toBeVisible();
		expect(gotoWithOutcome).not.toHaveBeenCalled();
	});

	it('keeps typing that a slow read lands after', async () => {
		const read = Promise.withResolvers<Response>();
		apiFetchWithSession.mockReturnValue(read.promise);
		await render(Page, {});

		await field().fill('585');
		read.resolve(jsonResponse({ ...session, phone: '+15855550142' }));
		await loadAccountSession();

		await expect.element(field()).toHaveValue('585');
	});
});
