// jscpd:ignore-start -- the route spec's imports, which a spec file must declare itself
import { sentJson } from '#testing/sentRequests.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { correctionDraft, deniedDraft, fixture, noDecision, notAccepted, paidInPart, pastTwoYears, voidable, withdrawn, withPayer } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-end

// jscpd:ignore-start -- the route spec's own mocks of the page state and the API, which a spec file must declare itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.props?.data as PageProperties['data'];

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

async function setup(claim: object, after?: object) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
		jsonResponse(init?.method === 'POST' ? (after ?? claim) : claim)
	);
	await render(Page, { data: fixtureData, params: fixture.params });
}

describe('Where a Claim stands (#3475)', () => {
	it('names the payer, gives the day under it, and checks status on request', async () => {
		await setup(withPayer, {
			...withPayer,
			claimStatus: { ...withPayer.claimStatus, reason: 'Last checked Mar 21, 2027. Pending: In process.' }
		});
		await expect.element(page.getByRole('heading', { name: 'With New York Medicaid' })).toBeVisible();
		await expect.element(page.getByText('Since Mar 20, 2027', { exact: true })).toBeVisible();

		await page.getByRole('button', { name: 'Check status' }).click();

		await expect.element(page.getByText('Last checked Mar 21, 2027. Pending: In process.')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/check-status$/), { method: 'POST' });
	});

	it('shows the reason in plain words, the deadline and the corrections left', async () => {
		await setup(paidInPart);

		await expect.element(page.getByText('The payer counts this service as part of another service it already paid.')).toBeVisible();
		await expect.element(page.getByText('Correct by: May 17, 2027')).toBeVisible();
		await expect.element(page.getByText('2 corrections left')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Correct the Claim and send it again' })).toBeVisible();
	});

	it('files a Claim the payer did not accept again, and says so when a refusal comes back', async () => {
		await setup(notAccepted, { ...notAccepted, version: 2, status: 'draft' });
		await expect.element(page.getByText('Subscriber ID is not on file')).toBeVisible();

		await page.getByRole('button', { name: 'Fix what is wrong, then file it again' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/refile$/), { method: 'POST' });
	});

	it('shows the refusal when the payer cannot be reached', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'POST' ? jsonResponse({ message: 'The payer could not be reached. Try again in a few minutes' }, 502) : jsonResponse(withPayer)
		);
		await render(Page, { data: fixtureData, params: fixture.params });

		await page.getByRole('button', { name: 'Check status' }).click();

		await expect.element(page.getByText('The payer could not be reached. Try again in a few minutes')).toBeVisible();
	});
});

describe('Correcting and withdrawing a Claim (#3476)', () => {
	it('opens the correction as a draft with the field the payer named marked, and names nothing else', async () => {
		await setup(paidInPart, correctionDraft);

		await page.getByRole('button', { name: 'Correct the Claim and send it again' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/correct$/), { method: 'POST' });
		await expect.element(page.getByRole('button', { name: 'Drop this correction' })).toBeVisible();
		await expect.element(page.getByText('The payer said: The payer counts this service as part of another service it already paid.')).toBeVisible();
		await expect.element(page.getByText('The payer named this.')).toBeVisible();
		await expect.element(page.getByText('2 corrections left')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send this Claim' })).toBeVisible();
	});

	it('points a field no line holds to where it is fixed', async () => {
		await setup({ ...correctionDraft, correction: { ofVersion: 1, placesOfService: ['12'], namedField: 'client', namedBecause: 'Member ID not on file' } });

		await expect.element(page.getByText("Correct the Client's details on the Payer, then send.")).toBeVisible();
	});

	it('saves a changed line and shows the line the API sends back', async () => {
		await setup(correctionDraft, { ...correctionDraft, lines: [{ ...correctionDraft.lines[0], units: 2 }] });

		await page.getByRole('spinbutton', { name: 'Units' }).fill('2');
		await page.getByRole('button', { name: 'Save line 1' }).click();

		const [path, init] = apiFetchWithSession.mock.calls.find(([, options]) => options?.method === 'PUT')!;
		expect(path).toMatch(/\/claims\/claim-1\/lines\/line-1$/);
		expect(sentJson(init)).toMatchObject({ units: 2, placeOfService: '12', diagnosisCode: 'Z32.2', modifiers: [] });
	});

	it('says why a line was refused', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'PUT' ? jsonResponse({ message: 'Units must be a whole number from 1 to 99' }, 400) : jsonResponse(correctionDraft)
		);
		await render(Page, { data: fixtureData, params: fixture.params });

		await page.getByRole('button', { name: 'Save line 1' }).click();

		await expect.element(page.getByText('Units must be a whole number from 1 to 99')).toBeVisible();
	});

	it('opens a denied Claim going again as a new one the way it opens a correction', async () => {
		await setup(deniedDraft);

		await expect.element(page.getByRole('button', { name: 'Drop this correction' })).toBeVisible();
		await expect.element(page.getByText('2 corrections left')).toBeVisible();
	});

	it('asks for a status check, and no correction or withdrawal, when the payer paid nothing and gave no decision', async () => {
		await setup(noDecision);

		await expect.element(page.getByRole('heading', { name: 'Not paid' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Check status' })).toBeVisible();
		await expect.element(page.getByText('Withdraw this Claim')).not.toBeInTheDocument();
	});

	it('drops the correction and reads the Claim as it was', async () => {
		await setup(correctionDraft);

		await page.getByRole('button', { name: 'Drop this correction' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1$/), { method: 'DELETE' });
	});

	it('shows why a drop was refused', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'DELETE' ? jsonResponse({ message: 'This Claim has been sent, so its lines cannot be changed' }, 409) : jsonResponse(correctionDraft)
		);
		await render(Page, { data: fixtureData, params: fixture.params });

		await page.getByRole('button', { name: 'Drop this correction' }).click();

		await expect.element(page.getByText('This Claim has been sent, so its lines cannot be changed')).toBeVisible();
	});

	it('asks why before it withdraws a paid Claim, and shows it withdrawn', async () => {
		await setup(voidable, withdrawn);

		await page.getByText('Withdraw this Claim').click();
		await page.getByRole('textbox', { name: 'Why are you withdrawing it?' }).fill('Filed against the wrong Client');
		await page.getByRole('button', { name: 'Withdraw the Claim' }).click();

		const [path, init] = apiFetchWithSession.mock.calls.find(([, options]) => options?.method === 'POST')!;
		expect(path).toMatch(/\/claims\/claim-1\/void$/);
		expect(sentJson(init)).toEqual({ reason: 'Filed against the wrong Client' });
		await expect.element(page.getByRole('heading', { name: 'Withdrawn' })).toBeVisible();
		await expect.element(page.getByText('Withdraw this Claim')).not.toBeInTheDocument();
	});

	it('says when the withdrawal is refused', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'POST' ? jsonResponse({ message: 'Say why you are withdrawing this Claim' }, 400) : jsonResponse(voidable)
		);
		await render(Page, { data: fixtureData, params: fixture.params });

		await page.getByText('Withdraw this Claim').click();
		await page.getByRole('button', { name: 'Withdraw the Claim' }).click();
		await expect.element(page.getByText('Say why you are withdrawing this Claim')).toBeVisible();
	});

	it('offers nothing more for a withdrawn Claim', async () => {
		await setup(withdrawn);

		await expect.element(page.getByText('You withdrew this Claim on Mar 21, 2027, and the payer accepted the withdrawal.')).toBeVisible();
		await expect.element(page.getByText('Withdraw this Claim')).not.toBeInTheDocument();
	});

	it('names the review, what it is for and its 60 days on a Claim past two years (#3866)', async () => {
		await setup(pastTwoYears);
		await expect.element(page.getByRole('heading', { name: "Can't be sent" })).toBeVisible();
		await expect.element(page.getByText('Two Year Claim Review', { exact: true })).toBeVisible();
		await expect.element(page.getByText('60 days from the date of that denial')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send this Claim' })).not.toBeInTheDocument();
	});

	it('gives the day to ask by once the denial is here', async () => {
		const { claimStatus } = pastTwoYears;
		await setup({ ...pastTwoYears, status: 'frozen', claimStatus: { ...claimStatus, review: { ...claimStatus.review, requestBy: '2029-05-19' } } });
		await expect.element(page.getByText('May 19, 2029')).toBeVisible();
	});

	it('offers no editing and no send once a correction can no longer be sent', async () => {
		await setup({
			...correctionDraft,
			claimStatus: { ...correctionDraft.claimStatus, state: 'cannot_send_again', label: "Can't be sent again", reason: 'The time to correct this Claim ended.', action: undefined }
		});

		await expect.element(page.getByText('None on record')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: "Can't be sent again" })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Save line 1' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Send this Claim' })).not.toBeInTheDocument();
	});
});
