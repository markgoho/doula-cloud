import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
// jscpd:ignore-start -- the route spec header and setup every settings screen spec repeats over its own fixture
/*
 * #3390's setting: an Owner or Admin states the Practice's billing details
 * once, for a Superbill's provider block.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asDoula, asOwnerWithMedicaidBillingOff, billing, fixture } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const path = '/api/practices/practice-1/billing-details';
// jscpd:ignore-end
const einField = () => testPage.getByRole('textbox', { name: 'EIN' });
const save = () => testPage.getByRole('button', { name: 'Save' }).click();

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

async function setup(loadResponse: Response = jsonResponse(billing)) {
	apiFetchWithSession.mockResolvedValueOnce(loadResponse);
	await render(Page, {});
}

describe('the Billing details screen', () => {
	it('opens on the details the Practice holds', async () => {
		await setup();

		await expect.element(einField()).toHaveValue(billing.ein);
		await expect
			.element(testPage.getByRole('textbox', { name: 'Billing NPI' }))
			.toHaveValue(billing.npi);
		expect(apiFetchWithSession).toHaveBeenCalledWith(path);
	});

	it('tells a solo doula to enter an EIN and never a Social Security number', async () => {
		await setup();

		await expect
			.element(einField())
			.toHaveAccessibleDescription(/Enter an EIN, never a Social Security number/);
	});

	it('says nothing of Medicaid or Claims with Medicaid billing off (#4608)', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asOwnerWithMedicaidBillingOff }));
		await setup();

		await expect.element(einField()).toBeVisible();
		await expect.element(testPage.getByText(/Receipts and Superbills take your details from here/)).toBeVisible();
		expect(testPage.getByText(/Medicaid|Claims/).elements()).toHaveLength(0);
	});

	it('sends every field and confirms the save', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ ...billing, phone: '585-555-0199' }));

		await testPage.getByRole('textbox', { name: 'Phone' }).fill('585-555-0199');
		await save();

		await expect.element(testPage.getByText('Billing details saved.')).toBeVisible();
		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(path);
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual({ ...billing, phone: '585-555-0199' });
	});

	it('withdraws the confirmation when a field is edited again', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(billing));

		await save();
		await expect.element(testPage.getByText('Billing details saved.')).toBeVisible();
		await einField().fill('987654321');

		await expect.element(testPage.getByText('Billing details saved.')).not.toBeInTheDocument();
	});

	it('shows a refused EIN on its field and in the summary', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse(
				{
					code: 'invalid_argument',
					message: 'billing details are invalid',
					details: { ein: 'Enter a nine-digit EIN, like 12-3456789. Never enter a Social Security number' }
				},
				400
			)
		);

		await einField().fill('12');
		await save();

		await expect
			.element(testPage.getByRole('link', { name: /Enter a nine-digit EIN/ }))
			.toBeVisible();
		await expect.element(einField()).toBeInvalid();
	});

	it('draws a notice, not a form, for a Doula', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asDoula }));
		await setup();

		await expect
			.element(testPage.getByText('Only a Practice Owner or Admin can see or change the billing details.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
	});
});
