import { sentJson } from '#testing/sentRequests.js';
import type { ApiFetchWithSession } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
/*
 * #3469: the Payer enrollments section of Claims.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { PayerEnrollments as Overview } from '#lib/payerEnrollments.js';
import PayerEnrollments from './PayerEnrollments.svelte';
import { payerEnrollments } from './page.fixture.js';
import '#lib/styles/app.css';


const apiFetchWithSession = vi.hoisted(() => vi.fn<ApiFetchWithSession>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const path = '/api/practices/practice-1/billing-setup/payer-enrollments';

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

async function setup(overview: Overview = payerEnrollments) {
	apiFetchWithSession.mockResolvedValueOnce(jsonResponse(overview));
	await render(PayerEnrollments, { practiceId: 'practice-1', timezone: 'America/New_York' });
}

describe('Payer enrollments', () => {
	it('shows each transaction type, what it waits on and since when', async () => {
		await setup();

		await expect.element(testPage.getByText('Live. since Jan 12, 2027', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText(/With the payer. Waiting on the payer. since Jan 5, 2027/)).toBeVisible();
		await expect.element(testPage.getByText(/Needs something from you. Waiting on you/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(path);
	});

	it('shows a rejection with its reason and sends it again as a new request', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(payerEnrollments));

		await expect.element(testPage.getByText(/does not match the tax ID the state has on file/)).toBeVisible();
		await testPage.getByRole('button', { name: 'Send Claims again' }).click();

		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(`${path}/enr-3/send-again`);
		expect(init?.method).toBe('POST');
	});

	it('starts the chosen payer', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(payerEnrollments));

		await testPage.getByLabelText('Payer to enroll with').selectOptions('mmc-ny-fidelis');
		await testPage.getByRole('button', { name: 'Start enrollment' }).click();

		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(path);
		expect(sentJson(init)).toEqual({ payerId: 'mmc-ny-fidelis' });
	});

	it('names the missing billing details and offers no start until they are added', async () => {
		await setup({ ...payerEnrollments, missing: ['NPI', 'EIN', 'billing name'] });

		const notice = testPage.getByRole('status').filter({ hasText: 'Billing details needed' });
		await expect.element(notice).toBeVisible();
		expect(notice.getByRole('listitem').elements().map((item) => item.textContent)).toEqual(['NPI', 'EIN', 'Billing name']);
		await expect.element(testPage.getByRole('link', { name: 'Open Billing details' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Start enrollment' }).elements()).toHaveLength(0);
	});

	it('shows the refusal where the Owner is looking', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ code: 'CLAIMS_AGREEMENT_REQUIRED', message: 'The business associate agreement has not been accepted. Ask an Owner to open Claims in Settings and accept it' }, 409)
		);

		await testPage.getByLabelText('Payer to enroll with').selectOptions('mmc-ny-fidelis');
		await testPage.getByRole('button', { name: 'Start enrollment' }).click();

		await expect.element(testPage.getByText(/The business associate agreement has not been accepted/)).toBeVisible();
	});

	it('says so when the section cannot be read', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'INTERNAL_ERROR', message: 'Something went wrong' }, 500));
		await render(PayerEnrollments, { practiceId: 'practice-1', timezone: 'America/New_York' });

		await expect.element(testPage.getByText('Something went wrong')).toBeVisible();
	});
});
