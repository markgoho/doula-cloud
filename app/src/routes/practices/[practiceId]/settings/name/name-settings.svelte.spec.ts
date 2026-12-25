/*
 * #1540's setting: an Owner or an Admin states the Practice's name again. The screen
 * opens on the name the session already holds, says where Clients see it
 * and what does not move before the press, and sends the new one.
 */
import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { practiceSession, toPageState } from '../../../../routeFixture.js';
import { asDoula, fixture } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const invalidateAll = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ invalidateAll }));

const control = () => testPage.getByRole('textbox', { name: 'Practice name' });
const save = () => testPage.getByRole('button', { name: 'Save' }).click();

beforeEach(() => {
	apiFetchWithSession.mockReset();
	invalidateAll.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

async function setup() {
	await render(Page, {});
}

describe('the Practice name screen', () => {
	it('opens on the name the Practice holds', async () => {
		await setup();

		await expect
			.element(control())
			.toHaveValue(
				'Riverside Birth, Postpartum and Lactation Support Collective of the Finger Lakes Region'
			);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says where Clients see the name, and what keeps the old one, before the press', async () => {
		await setup();

		await expect.element(control()).toHaveAccessibleDescription('Clients see this on the portal, your page and new Contracts');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'These keep the old name' })).toBeVisible();
		await expect.element(testPage.getByText('Contracts already sent or signed')).toBeVisible();
		await expect.element(testPage.getByText('Your name on card statements. You change that in Stripe')).toBeVisible();
	});


	it('sends the new name, confirms it, and refreshes the Practice session', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ name: 'Willow Birth Services' }));

		await control().fill('Willow Birth Services');
		await save();

		await expect
			.element(
				testPage.getByText('Practice name changed to Willow Birth Services. Your Clients see it from now on.')
			)
			.toBeVisible();
		// Editing again withdraws a confirmation that no longer holds.
		await control().fill('Willow Birth Services LLC');
		await expect
			.element(testPage.getByText(/Practice name changed to/))
			.not.toBeInTheDocument();
		const [path, init] = defined(apiFetchWithSession.mock.calls[0]);
		expect(path).toBe('/api/practices/practice-1/name');
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual({ name: 'Willow Birth Services' });
		expect(invalidateAll).toHaveBeenCalledOnce();
	});

	it("shows the BFF's sentence for an empty name, linked to the control", async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse(
				{
					code: 'INVALID_ARGUMENT',
					message: 'Enter the name of your Practice',
					details: { name: 'Enter the name of your Practice' }
				},
				400
			)
		);

		await control().fill('');
		await save();

		await expect
			.element(testPage.getByRole('link', { name: 'Enter the name of your Practice' }))
			.toBeVisible();
		await expect.element(testPage.getByText(/Practice name changed to/)).not.toBeInTheDocument();
		expect(invalidateAll).not.toHaveBeenCalled();
	});

	it('gives an Admin the field and the Save button (#4435)', async () => {
		Object.assign(pageState, toPageState({ ...fixture, pageData: practiceSession(['admin'], { practiceName: 'Willow Birth' }) }));
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ name: 'Willow Birth Services' }));

		await control().fill('Willow Birth Services');
		await save();

		await expect.element(testPage.getByText(/Practice name changed to Willow Birth Services/)).toBeVisible();
	});

	it('shows a Doula the name as a fact, with no Save button', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asDoula }));
		await setup();

		await expect
			.element(testPage.getByText('Only a Practice Owner or Admin can change the Practice name.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		await expect.element(control()).not.toBeInTheDocument();
	});
});
