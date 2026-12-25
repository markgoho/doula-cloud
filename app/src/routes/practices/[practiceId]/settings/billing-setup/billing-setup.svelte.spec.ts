/*
 * #3465: an Owner accepts the business associate agreement and gives the
 * clearinghouse signing consent in one act, and may take the consent back.
 */
// jscpd:ignore-start -- the route spec header and setup every settings screen spec repeats over its own fixture
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import BillingSetupInShell from './TestBillingSetup.svelte';
import { practiceSession, toPageState } from '../../../../routeFixture.js';
import { agreement, asAdmin, asDoula, asOwnerWithMedicaidBillingOff, fixture, grid, gridPath, individualGrid, notAccepted, withdrawn } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState} from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

// The Payer enrollments section reads its own endpoint and has its own spec (PayerEnrollments.svelte.spec.ts).
vi.mock('./PayerEnrollments.svelte', () => ({ default: () => {} }));
// The enrollment tasks list reads its own endpoint and has its own spec (EnrollmentTasks.svelte.spec.ts).
vi.mock('../../enrollment-tasks/EnrollmentTasks.svelte', () => ({ default: () => {} }));

const path = '/api/practices/practice-1/billing-setup';
// jscpd:ignore-end

/*
 * The page reads two endpoints at once (the agreement, and the doulas-by-
 * programs grid of #3468), so an answer is queued per method and path
 * rather than per call. The grid has a standing answer.
 */
const queued = new Map<string, Response[]>();

function answerNext(method: string, requestPath: string, response: Response) {
	const key = `${method} ${requestPath}`;
	queued.set(key, [...(queued.get(key) ?? []), response]);
}

function sent(method: string): [string, { method: string; body: string }] {
	return apiFetchWithSession.mock.calls.find(([, init]) => init?.method === method)! as [string, { method: string; body: string }];
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	queued.clear();
	apiFetchWithSession.mockImplementation(async (requestPath: string, init?: RequestInit) => {
		const next = queued.get(`${init?.method ?? 'GET'} ${requestPath}`)?.shift();
		if (next) return next;
		return requestPath === gridPath ? jsonResponse(grid) : undefined;
	});
	Object.assign(pageState, toPageState(fixture));
});

async function setup(loadResponse: Response = jsonResponse(agreement)) {
	answerNext('GET', `${path}/agreement`, loadResponse);
	await render(Page, {});
}

describe('Claims', () => {
	it('says the first eligibility check makes the Practice a HIPAA covered entity', async () => {
		await setup(jsonResponse(notAccepted));

		await expect.element(testPage.getByText(/makes your Practice a HIPAA covered entity/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`${path}/agreement`);
	});

	it('shows the Owner the consent and sends the versions she read', async () => {
		await setup(jsonResponse(notAccepted));
		answerNext('POST', `${path}/agreement`, jsonResponse(agreement));

		await expect.element(testPage.getByText(notAccepted.consentText)).toBeVisible();
		await testPage.getByRole('button', { name: 'Accept and give consent' }).click();

		const [sentPath, init] = sent('POST');
		expect(sentPath).toBe(`${path}/agreement`);
		expect(init.method).toBe('POST');
		expect(sentJson(init)).toEqual({ baaVersion: '2027-01-01', consentVersion: '2026-12-15' });
		await expect.element(testPage.getByText(/Accepted by Anne-Marie/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Withdraw consent' })).toBeVisible();
	});

	it('says who accepted and when, and withdraws the consent', async () => {
		await setup();
		answerNext('POST', `${path}/signing-consent/withdraw`, jsonResponse(withdrawn));

		await expect.element(testPage.getByText(/Accepted by Anne-Marie.* on Jan 4, 2027/)).toBeVisible();
		await testPage.getByRole('button', { name: 'Withdraw consent' }).click();

		expect(sent('POST')[0]).toBe(`${path}/signing-consent/withdraw`);
		await expect.element(testPage.getByText(/Withdrawn by Anne-Marie.* on Feb 10, 2027/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Give consent again' })).toBeVisible();
	});

	it('shows a refused press where the Owner is looking', async () => {
		await setup(jsonResponse(notAccepted));
		answerNext(
			'POST',
			`${path}/agreement`,
			jsonResponse({ code: 'CONFLICT', message: 'The agreement changed while this page was open. Reload Claims and read it again' }, 409)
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

		await expect.element(testPage.getByText('Only a Practice Owner or Admin can see Claims.')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('shows each doula against each program, and says why one is not ready', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Doulas and programs' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Anne-Marie Ochieng-Whitfield, program enrollments' }).first()).toBeVisible();
		await expect.element(testPage.getByText('Ready to bill').last()).toBeVisible();
		await expect
			.element(testPage.getByText(/Not affiliated with this Practice's group\. No Certification Statement on file/).last())
			.toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(gridPath);
	});

	it('says whether the Practice bills as a group or as an individual, and where the billing NPI is changed', async () => {
		answerNext('GET', gridPath, jsonResponse(individualGrid));
		await setup();

		await expect.element(testPage.getByText('Individual doula, Anne-Marie Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByText('1245319599')).toBeVisible();
		await expect.element(testPage.getByLabelText('Date signed')).not.toBeInTheDocument();
		await expect
			.element(testPage.getByRole('link', { name: 'Change' }))
			.toHaveAttribute('href', '/practices/practice-1/settings/billing-details');
		await expect.element(testPage.getByText(/To bill for this doula, enter a group's NPI/).last()).toBeVisible();
	});

	it("adds and removes a date for the group's own Certification Statement", async () => {
		await setup();
		const added = { signedOn: '2027-03-01', dueOn: '2028-02-29', dates: ['2027-03-01', '2027-01-20', '2026-02-02'] };
		answerNext('PUT', `${path}/certification-statement`, jsonResponse({ ...grid, groupCertification: added }));
		answerNext('DELETE', `${path}/certification-statement/2027-03-01`, jsonResponse(grid));

		await expect.element(testPage.getByRole('heading', { name: "Your group's New York Certification Statement" })).toBeVisible();
		await expect.element(testPage.getByText('Jan 19, 2028', { exact: true })).toBeVisible();
		await testPage.getByLabelText('Date signed').fill('2027-03-01');
		await testPage.getByRole('button', { name: 'Add date' }).click();

		await expect.element(testPage.getByText('Feb 29, 2028', { exact: true })).toBeVisible();
		expect(sentJson(sent('PUT')[1])).toEqual({ signedOn: '2027-03-01' });
		await testPage.getByRole('button', { name: 'Remove' }).first().click();
		await expect.element(testPage.getByText('Jan 19, 2028', { exact: true })).toBeVisible();
	});

	it("says why the group's date is refused", async () => {
		await setup();
		answerNext(
			'PUT',
			`${path}/certification-statement`,
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'The date could not be saved', details: { signedOn: 'Enter the date signed' } }, 400)
		);

		await testPage.getByRole('button', { name: 'Add date' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Enter the date signed' })).toBeVisible();
	});

	it('says a failed read of the grid, and keeps the agreement', async () => {
		await setup();
		answerNext('GET', gridPath, jsonResponse({ code: 'INTERNAL_ERROR', message: 'grid failed' }, 500));

		await expect.element(testPage.getByText(/Accepted by Anne-Marie/)).toBeVisible();
	});

	it('says a failed load', async () => {
		await setup(jsonResponse({ code: 'INTERNAL_ERROR', message: 'internal error' }, 500));

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
	});
});

describe('With Medicaid billing off (#4608)', () => {
	it.each(['owner', 'admin', 'doula'])('gives a Practice %s one line and a way to ask, and reads nothing', async (role) => {
		Object.assign(pageState, toPageState({ ...fixture, ...asOwnerWithMedicaidBillingOff, pageData: practiceSession([role]) }));
		const openDrawer = vi.fn();
		await render(BillingSetupInShell, { openDrawer });

		await expect.element(testPage.getByRole('heading', { name: 'Medicaid billing', exact: true })).toBeVisible();
		await expect.element(testPage.getByText("Medicaid billing isn't on for your Practice yet.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Send feedback to ask for it' }).click();

		expect(openDrawer).toHaveBeenCalledOnce();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
