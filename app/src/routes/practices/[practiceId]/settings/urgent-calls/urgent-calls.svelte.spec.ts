import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
// jscpd:ignore-start -- the route spec header and setup every settings screen spec repeats over its own fixture
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asDoula, fixture, setting } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const path = '/api/practices/practice-1/urgent-calls';
// jscpd:ignore-end
const phoneField = () => testPage.getByRole('textbox', { name: 'Phone number for urgent calls' });
const lineField = () => testPage.getByRole('textbox', { name: 'When to call it' });
const save = () => testPage.getByRole('button', { name: 'Save' }).click();
const nothingSet = { phone: '', line: '' };

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

async function setup(loadResponse: Response = jsonResponse(setting)) {
	apiFetchWithSession.mockResolvedValueOnce(loadResponse);
	await render(Page, {});
}

describe('the Urgent calls screen', () => {
	it('opens on what the Practice set, and says who changed it and when', async () => {
		await setup();

		await expect.element(phoneField()).toHaveValue('(585) 555-0142');
		await expect.element(lineField()).toHaveValue(setting.line);
		await expect.element(testPage.getByText(/Last changed by Marguerite Ashworth-Delacroix-Whitfield/)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'See every change' }))
			.toHaveAttribute('href', '/practices/practice-1/activity');
		expect(apiFetchWithSession).toHaveBeenCalledWith(path);
	});

	it('offers no number where none is set: no value, no placeholder, no autofill', async () => {
		await setup(jsonResponse(nothingSet));

		await expect.element(phoneField()).toHaveValue('');
		await expect.element(phoneField()).toHaveAttribute('autocomplete', 'off');
		await expect.element(phoneField()).not.toHaveAttribute('placeholder');
		await expect.element(phoneField()).toHaveAccessibleDescription(/No Staff member's own number is filled in/);
		expect(testPage.getByText(/Last changed/).elements()).toHaveLength(0);
	});

	it('sends both together, says it saved, and drops that once a box is edited', async () => {
		await setup(jsonResponse(nothingSet));
		await phoneField().fill('585 555 0142');
		await lineField().fill('Labor');
		apiFetchWithSession.mockResolvedValue(jsonResponse({ ...setting, line: 'Labor' }));
		await save();

		await expect.element(testPage.getByText('Number saved.')).toBeVisible();
		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(path);
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual({ phone: '585 555 0142', line: 'Labor' });
		await expect.element(phoneField()).toHaveValue('(585) 555-0142');

		await lineField().fill('Labor, or bleeding');
		await expect.element(testPage.getByText('Number saved.')).not.toBeInTheDocument();
	});

	it('says the number is removed when both boxes are cleared', async () => {
		await setup();
		await phoneField().fill('');
		await lineField().fill('');
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(nothingSet));
		await save();

		await expect.element(testPage.getByText('Number removed.')).toBeVisible();
	});

	it('puts a refusal on the box it names and in the summary', async () => {
		await setup(jsonResponse(nothingSet));
		await phoneField().fill('585 555 0142');
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse(
				{ code: 'INVALID_ARGUMENT', message: 'refused', details: { line: 'Enter when to call this number' } },
				400
			)
		);
		await save();

		await expect.element(testPage.getByRole('link', { name: 'Enter when to call this number' })).toBeVisible();
		await expect.element(lineField()).toBeInvalid();
		await expect.element(phoneField()).toHaveValue('585 555 0142');
	});

	it('draws a notice and reads nothing for a Doula', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asDoula }));
		await render(Page, {});

		await expect
			.element(testPage.getByText('Only a Practice Owner or Admin can see or change the number for urgent calls.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
