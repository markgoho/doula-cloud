/*
 * #3465: an Owner accepts the business associate agreement and gives the
 * clearinghouse signing consent in one act, and may take the consent back.
 */
// jscpd:ignore-start -- the route spec header and setup every settings screen spec repeats over its own fixture
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { agreement, asAdmin, asDoula, fixture, notAccepted, withdrawn } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const path = '/api/practices/practice-1/billing-setup';
// jscpd:ignore-end

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

async function setup(loadResponse: Response = jsonResponse(agreement)) {
	apiFetchWithSession.mockResolvedValueOnce(loadResponse);
	await render(Page, {});
}

describe('Billing setup', () => {
	it('says the first eligibility check makes the Practice a HIPAA covered entity', async () => {
		await setup(jsonResponse(notAccepted));

		await expect.element(testPage.getByText(/makes your Practice a HIPAA covered entity/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`${path}/agreement`);
	});

	it('shows the Owner the consent and sends the versions she read', async () => {
		await setup(jsonResponse(notAccepted));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(agreement));

		await expect.element(testPage.getByText(notAccepted.consentText)).toBeVisible();
		await testPage.getByRole('button', { name: 'Accept and give consent' }).click();

		const [sentPath, init] = apiFetchWithSession.mock.calls[1];
		expect(sentPath).toBe(`${path}/agreement`);
		expect(init.method).toBe('POST');
		expect(JSON.parse(init.body)).toEqual({ baaVersion: '2027-01-01', consentVersion: '2026-12-15' });
		await expect.element(testPage.getByText(/Accepted by Anne-Marie/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Withdraw consent' })).toBeVisible();
	});

	it('says who accepted and when, and withdraws the consent', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(withdrawn));

		await expect.element(testPage.getByText(/Accepted by Anne-Marie.* on Jan 4, 2027/)).toBeVisible();
		await testPage.getByRole('button', { name: 'Withdraw consent' }).click();

		expect(apiFetchWithSession.mock.calls[1][0]).toBe(`${path}/signing-consent/withdraw`);
		await expect.element(testPage.getByText(/Withdrawn by Anne-Marie.* on Feb 10, 2027/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Give consent again' })).toBeVisible();
	});

	it('shows a refused press where the Owner is looking', async () => {
		await setup(jsonResponse(notAccepted));
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ code: 'CONFLICT', message: 'The agreement changed while this page was open. Reload Billing setup and read it again' }, 409)
		);

		await testPage.getByRole('button', { name: 'Accept and give consent' }).click();

		await expect.element(testPage.getByText(/The agreement changed while this page was open/)).toBeVisible();
	});

	it('tells an Admin that only an Owner can accept, and draws no button', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asAdmin }));
		await setup(jsonResponse(notAccepted));

		await expect
			.element(testPage.getByText('Only a Practice Owner can accept the agreement and give this consent.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Accept and give consent' })).not.toBeInTheDocument();
	});

	it('draws an Admin no withdraw button either', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asAdmin }));
		await setup();

		await expect.element(testPage.getByText(/Accepted by Anne-Marie/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Withdraw consent' })).not.toBeInTheDocument();
	});

	it('draws a Doula a notice and reads nothing', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asDoula }));
		await render(Page, {});

		await expect.element(testPage.getByText('Only a Practice Owner or Admin can see Billing setup.')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says a failed load', async () => {
		await setup(jsonResponse({ code: 'INTERNAL_ERROR', message: 'internal error' }, 500));

		await expect.element(testPage.getByText('internal error')).toBeVisible();
	});
});
