/*
 * #3468: a doula records her own Program enrollment and her New York
 * Certification Statement date; an Owner or Admin does it for her.
 */
// jscpd:ignore-start -- the route spec header and setup every route spec repeats over its own fixture
import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../../routeFixture.js';
import { asOwnerWithNothingRecorded, empty, fixture, individual, record } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

// The doula's tasks read their own endpoint and have their own spec (EnrollmentTasks.svelte.spec.ts).
vi.mock('../../../enrollment-tasks/EnrollmentTasks.svelte', () => ({ default: () => {} }));

const path = '/api/practices/practice-1/staff/staff-1';
// jscpd:ignore-end

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

async function setup(loaded = record) {
	apiFetchWithSession.mockResolvedValueOnce(jsonResponse(loaded));
	await render(Page, {});
}

describe('Program enrollments', () => {
	it('lists what is recorded, with the ID, the dates and the status', async () => {
		await setup();

		await expect.element(testPage.getByText(/Active, ID NY-0123456789-LONGEST-ID-HELD, from Jan 2, 2027/)).toBeVisible();
		await expect.element(testPage.getByText('Applied for', { exact: true }).first()).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`${path}/program-enrollments`);
	});

	it('says nothing is recorded, and shows no renewal date, before anything is', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asOwnerWithNothingRecorded }));
		await setup(empty);

		await expect.element(testPage.getByText('No enrollment recorded yet.')).toBeVisible();
		await expect.element(testPage.getByText('Due again')).not.toBeInTheDocument();
	});

	it('saves an enrollment and shows it recorded', async () => {
		await setup(empty);
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(record));

		await testPage.getByLabelText('ID with this program').fill('NY-1');
		await testPage.getByLabelText('Status').selectOptions('active');
		await testPage.getByLabelText('Effective date').fill('2027-01-02');
		await testPage.getByLabelText('Group NPI').fill('1234567893');
		await testPage.getByRole('button', { name: 'Save enrollment' }).click();

		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(`${path}/program-enrollments/medicaid-ny`);
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual({
			providerId: 'NY-1',
			status: 'active',
			effectiveFrom: '2027-01-02',
			revalidationDue: '',
			groupNpi: '1234567893'
		});
		await expect.element(testPage.getByText('New York Medicaid fee-for-service saved.')).toBeVisible();
	});

	it('asks a doula who bills as an individual for no group, and keeps the one recorded', async () => {
		await setup(individual);
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(individual));

		await expect.element(testPage.getByText('Individual doula, Anne-Marie Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByLabelText('Group NPI')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('heading', { name: 'New York Certification Statement' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Save enrollment' }).click();

		expect(sentJson(defined(apiFetchWithSession.mock.calls[1])[1])).toMatchObject({ groupNpi: '1234567893' });
	});

	it('says the Practice bills as a group where it asks for the group', async () => {
		await setup();

		await expect.element(testPage.getByText('Group', { exact: true })).toBeVisible();
		await expect.element(testPage.getByLabelText('Group NPI')).toHaveValue('1234567893');
	});

	it('shows a refusal beside its field', async () => {
		await setup(empty);
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'This enrollment could not be saved', details: { groupNpi: 'Enter a ten-digit NPI that passes the NPI check' } }, 400)
		);

		await testPage.getByRole('button', { name: 'Save enrollment' }).click();

		await expect.element(testPage.getByText('Enter a ten-digit NPI that passes the NPI check').first()).toBeVisible();
	});

	it('loads what is recorded for another program when it is chosen', async () => {
		await setup();

		await testPage.getByLabelText('Program or plan').selectOptions('mmc-ny-highmark-wny');

		await expect.element(testPage.getByLabelText('Status')).toHaveValue('applied');
		await expect.element(testPage.getByLabelText('ID with this program')).toHaveValue('');
	});

	it('shows every Certification Statement and when the next is due, and adds one', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...record, certification: { signedOn: '2027-02-01', dueOn: '2028-01-31', dates: ['2027-02-01', ...record.certification.dates] } })
		);

		await expect.element(testPage.getByText('Jan 14, 2028', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Jan 20, 2026', { exact: true })).toBeVisible();
		await testPage.getByLabelText('Date signed').fill('2027-02-01');
		await testPage.getByRole('button', { name: 'Add date' }).click();

		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(`${path}/certification-statement`);
		expect(sentJson(init)).toEqual({ signedOn: '2027-02-01' });
		await expect.element(testPage.getByText('Jan 31, 2028', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Jan 20, 2026', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Date added.')).toBeVisible();
		await expect.element(testPage.getByLabelText('Date signed')).toHaveValue('');
	});

	it('removes a Certification Statement date', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...record, certification: { ...record.certification, dates: ['2027-01-15'] } })
		);

		await testPage.getByRole('button', { name: 'Remove' }).last().click();

		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(`${init?.method} ${sentPath}`).toBe(`DELETE ${path}/certification-statement/2026-01-20`);
		await expect.element(testPage.getByText('Date removed.')).toBeVisible();
		await expect.element(testPage.getByText('Jan 20, 2026', { exact: true })).not.toBeInTheDocument();
	});

	it('shows a refused date', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'The date could not be saved', details: { signedOn: 'Enter a date that has already passed' } }, 400)
		);

		await testPage.getByRole('button', { name: 'Add date' }).click();

		await expect.element(testPage.getByText('Enter a date that has already passed').first()).toBeVisible();
	});

	it('says a failed load', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'FORBIDDEN', message: 'Only an Owner, an Admin or that doula can change a Program enrollment' }, 403));
		await render(Page, {});

		await expect.element(testPage.getByText(/Only an Owner, an Admin or that doula/)).toBeVisible();
	});

	it('sends the doula back to her account and an Owner back to Claims', async () => {
		await setup();
		await expect.element(testPage.getByRole('link', { name: 'Your account' })).toBeVisible();
	});

	it('names Claims as the way back for an Owner', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asOwnerWithNothingRecorded }));
		await setup(empty);

		await expect.element(testPage.getByRole('link', { name: 'Claims' })).toBeVisible();
	});
});
