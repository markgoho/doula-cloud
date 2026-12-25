import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
/*
 * #3469: the Payer enrollments section of Claims.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { npiCheckRows, npiCheckTitle, type PayerEnrollments as Overview } from '#lib/payerEnrollments.js';
import PayerEnrollments from './PayerEnrollments.svelte';
import { npiNotListed, npiUnderAnotherName, payerEnrollments } from './page.fixture.js';
import '#lib/styles/app.css';
import { apiFetchWithSession } from '#testing/apiMock.js';


vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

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

		await expect.element(testPage.getByText('Live', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText(/^Since Jan 12, 2027/)).toBeVisible();
		await expect.element(testPage.getByText('Waiting on the payer', { exact: true }).first()).toBeVisible();
		await expect.element(testPage.getByText(/^Since Jan 5, 2027/)).toBeVisible();
		await expect.element(testPage.getByText('Waiting on you', { exact: true })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(path);
	});

	it('says which transactions a plan needs no enrollment for, and which it does not take', async () => {
		await setup();

		const plan = testPage.getByRole('term');
		await expect.element(plan.filter({ hasText: 'Claim status' }).nth(1)).toBeVisible();
		await expect.element(testPage.getByText('No enrollment needed').nth(1)).toBeVisible();
		await expect.element(testPage.getByText('Not taken by this payer')).toBeVisible();
	});

	it('shows what the chosen payer needs before anything is asked', async () => {
		await setup();
		await expect.element(testPage.getByLabelText('Payer to enroll with')).toBeVisible();
		expect(testPage.getByText('Enrollment needed', { exact: true }).elements()).toHaveLength(0);

		await testPage.getByLabelText('Payer to enroll with').selectOptions('mmc-ny-fidelis');

		await expect.element(testPage.getByText('Enrollment needed', { exact: true })).toBeVisible();
	});

	it('shows a rejection with its reason and sends it again as a new request', async () => {
		await setup();
		apiFetchWithSession.mockImplementation(async () => jsonResponse(payerEnrollments));

		await expect.element(testPage.getByText(/does not match the tax ID the state has on file/)).toBeVisible();
		await testPage.getByRole('button', { name: 'Send Claims again' }).click();

		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(`${path}/enr-3/send-again`);
		expect(init?.method).toBe('POST');
		await vi.waitFor(() => expect(apiFetchWithSession.mock.calls[2]?.[0]).toBe(`${path}/send`));
	});

	it('drafts the chosen payer, then sends the drafts', async () => {
		await setup();
		apiFetchWithSession.mockImplementation(async () => jsonResponse(payerEnrollments));

		await testPage.getByLabelText('Payer to enroll with').selectOptions('mmc-ny-fidelis');
		await testPage.getByRole('button', { name: 'Start enrollment' }).click();

		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(path);
		expect(sentJson(init)).toEqual({ payerId: 'mmc-ny-fidelis' });
		await vi.waitFor(() => expect(apiFetchWithSession.mock.calls).toHaveLength(3));
		const [secondPath, secondInit] = defined(apiFetchWithSession.mock.calls[2]);
		expect(secondPath).toBe(`${path}/send`);
		expect(sentJson(secondInit)).toEqual({ payerId: 'mmc-ny-fidelis' });
	});

	it('shows drafts left unsent after a failure, and sends them on their own', async () => {
		const payer = defined(payerEnrollments.payers.find((one) => one.enrollments.length > 0));
		const row = { ...defined(payer.enrollments[0]), status: 'draft' as const, waitingOn: undefined, note: '' };
		const drafted: Overview = { ...payerEnrollments, payers: [{ ...payer, enrollments: [row] }] };
		await setup({ ...payerEnrollments, payers: payerEnrollments.payers.map((one) => ({ ...one, enrollments: [] })) });
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(drafted));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'BAD_GATEWAY', message: 'DoulaCloud could not reach the clearinghouse' }, 502));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(drafted));

		await testPage.getByLabelText('Payer to enroll with').selectOptions(payer.id);
		await testPage.getByRole('button', { name: 'Start enrollment' }).click();

		await expect.element(testPage.getByText('DoulaCloud could not reach the clearinghouse')).toBeVisible();
		await expect.element(testPage.getByText(/Started, not sent yet/)).toBeVisible();

		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(payerEnrollments));
		const send = testPage.getByRole('button', { name: `Send ${payer.name} enrollment` });
		await send.click();

		await expect.element(send).not.toBeInTheDocument();
		expect(apiFetchWithSession.mock.lastCall?.[0]).toBe(`${path}/send`);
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

	it('shows how the registry differs, and goes on with the enrollment that was held back', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'FAILED_PRECONDITION', message: 'The entry differs' }, 409));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ ...payerEnrollments, npiCheck: npiUnderAnotherName }));

		await testPage.getByLabelText('Payer to enroll with').selectOptions('mmc-ny-fidelis');
		await testPage.getByRole('button', { name: 'Start enrollment' }).click();

		await expect.element(testPage.getByText(npiCheckTitle(npiUnderAnotherName))).toBeVisible();
		await expect.element(testPage.getByRole('status').filter({ hasText: 'NPI listed' })).toHaveFocus();
		await expect.element(testPage.getByText(npiUnderAnotherName.registryName)).toBeVisible();
		await expect.element(testPage.getByText(npiUnderAnotherName.billingName)).toBeVisible();
		expect(testPage.getByText('The entry differs').elements()).toHaveLength(0);

		apiFetchWithSession.mockImplementation(async () => jsonResponse(payerEnrollments));
		const goOn = testPage.getByRole('button', { name: 'Go on with this NPI' });
		await goOn.click();

		await expect.element(goOn).not.toBeInTheDocument();
		await vi.waitFor(() => expect(apiFetchWithSession.mock.calls).toHaveLength(6));
		expect(apiFetchWithSession.mock.calls.slice(3).map(([called]) => called)).toEqual([
			'/api/practices/practice-1/billing-setup/npi-checks/check-1/acceptance',
			path,
			`${path}/send`
		]);
	});

	it('offers no way on with an NPI that is not listed', async () => {
		await setup({ ...payerEnrollments, npiCheck: npiNotListed });

		await expect.element(testPage.getByText('NPI not listed in the NPI Registry')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Open Billing details' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Go on with this NPI' }).elements()).toHaveLength(0);
	});

	it('keeps the check on screen and says why when going on is refused', async () => {
		const held = { ...payerEnrollments, npiCheck: npiUnderAnotherName };
		await setup(held);
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'CONFLICT', message: 'Start the enrollment again' }, 409));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(held));

		await testPage.getByRole('button', { name: 'Go on with this NPI' }).click();

		await expect.element(testPage.getByText('Start the enrollment again')).toBeVisible();
		expect(apiFetchWithSession.mock.calls).toHaveLength(3);
	});

	it.each([
		[{ status: 'deactivated' as const }, 'NPI deactivated in the NPI Registry'],
		[{ status: 'unavailable' as const }, 'NPI not checked: no answer from the NPI Registry'],
		[{ kindDiffers: false }, 'NPI listed under another name'],
		[{ nameDiffers: false }, 'NPI listed for an organization'],
		[{ registryKind: 'NPI-1' as const }, 'NPI listed under another name, for a person']
	])('names the answer %o', (change, title) => {
		expect(npiCheckTitle({ ...npiUnderAnotherName, ...change })).toBe(title);
	});

	it('names a group listed as a person, and an entry with no name or kind', () => {
		expect(npiCheckRows({ ...npiUnderAnotherName, nameDiffers: false, registryKind: 'NPI-1', doulaName: '' })).toEqual([
			{ label: 'NPI', value: '1234567893' },
			{ label: 'NPI Registry kind', value: 'Person' },
			{ label: 'Bills as', value: 'Group' }
		]);
		const values = npiCheckRows({ ...npiUnderAnotherName, registryName: '', registryKind: undefined }).map((row) => row.value);
		expect(values.filter((value) => value === 'None')).toHaveLength(2);
	});

	it('says so when the section cannot be read', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'INTERNAL_ERROR', message: 'Something went wrong' }, 500));
		await render(PayerEnrollments, { practiceId: 'practice-1', timezone: 'America/New_York' });

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
	});
});
