// jscpd:ignore-start -- the route spec's imports, which a spec file must declare itself
import { sentJson } from '#testing/sentRequests.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { answeredBeforeMailing, awaitingPaper, deniedOnPaper, fixture, mailed, mailedInTime, mailedPastTwoYears, paidOnPaper, paidOnPaperWithoutNumber, paperQuestion, withPayer } from './page.fixture.js';
import Page from './+page.svelte';
import type { ClaimDraft } from '../claim.js';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-end

// jscpd:ignore-start -- the route spec's own mocks of the page state and the API, which a spec file must declare itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.component.props?.data as PageProperties['data'];

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

async function setup(claim: ClaimDraft, answer: () => Response = () => jsonResponse(mailed)) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => (init?.method === 'POST' ? answer() : jsonResponse(claim)));
	await render(Page, { data: fixtureData, params: fixture.params });
}

const posted = () => apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'POST') as [string, RequestInit] | undefined;
const formOf = (summary: string) => page.getByRole('group').filter({ has: page.getByText(summary, { exact: true }) });

async function open(summary: string) {
	await page.getByText(summary, { exact: true }).click();
	return formOf(summary);
}

describe('an answer that came before the mailing was recorded (#4375)', () => {
	it('says the payer answered, and takes only the mailing', async () => {
		await setup(answeredBeforeMailing, () => jsonResponse(paidOnPaper));
		await expect.element(page.getByRole('heading', { name: 'Answered by the payer' })).toBeVisible();
		await expect.element(page.getByText('Record the day you mailed this Claim to see the answer.')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Record the mailing' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send this Claim' })).not.toBeInTheDocument();
		await expect.element(page.getByText(/Delete this draft/)).not.toBeInTheDocument();

		await page.getByRole('radio', { name: 'A court case' }).click();
		await expect.element(page.getByRole('button', { name: 'Record the mailing' })).toBeVisible();
	});
});

describe('the mailings of a Claim (#4232)', () => {
	it('shows each mailing, and what one said before it was corrected', async () => {
		await setup(mailed);
		await expect.element(page.getByRole('heading', { name: 'Mailed to the payer' })).toBeVisible();
		await expect.element(page.getByText('Mailed, before correction')).toBeVisible();
		await expect.element(page.getByText('Medicare or another insurer decided late').first()).toBeVisible();
		await expect.element(page.getByText('Corrected by')).toBeVisible();
		await expect.element(page.getByText('Jun 1, 2027', { exact: true })).toBeVisible();
	});

	it('says what a second mailing has to be, before it is recorded', async () => {
		await setup(mailed);
		await expect.element(page.getByText('To mail it again')).toBeVisible();
		await expect.element(page.getByText('A new original form, not a photocopy')).toBeVisible();
	});

	it('corrects a mailing, starting from what it says', async () => {
		await setup(mailed);
		const form = await open('Correct the mailing of Jun 1, 2027');
		await form.getByLabelText('Day you mailed it').fill('2027-06-02');
		await form.getByRole('button', { name: 'Correct the mailing' }).click();
		await expect.poll(() => posted()?.[0]).toMatch(/\/claims\/claim-1\/mailings\/mailing-1\/correct$/);
		expect(sentJson(posted()?.[1])).toEqual({ mailedOn: '2027-06-02', delayReason: '2', delayEndedOn: '2027-05-20' });
	});

	it('asks for each thing another mailing needs, then records it', async () => {
		await setup(mailed);
		const form = await open('Record another mailing');
		const record = form.getByRole('button', { name: 'Record the mailing' });
		await record.click();
		await expect.element(form.getByRole('link', { name: 'Enter the day you mailed it' })).toBeVisible();
		await expect.element(form.getByRole('link', { name: 'Choose why this Claim was late' })).toBeVisible();
		await form.getByLabelText('Day you mailed it').fill('2027-06-18');
		await form.getByRole('radio', { name: 'A court case' }).click();
		await record.click();
		await expect.element(form.getByRole('link', { name: 'Enter this date' })).toBeVisible();
		expect(posted()).toBeUndefined();
		await form.getByLabelText('Day the case let you send the Claim').fill('2027-05-20');
		await record.click();
		await expect.poll(() => posted()?.[0]).toMatch(/\/claims\/claim-1\/mailed-again$/);
		expect(sentJson(posted()?.[1])).toEqual({ mailedOn: '2027-06-18', delayReason: '2', delayEndedOn: '2027-05-20' });
	});

	it('shows a refusal at the field it is about', async () => {
		const message = 'A mailing on this day is already recorded';
		await setup(mailed, () => jsonResponse({ code: 'INVALID_ARGUMENT', message, details: { mailedOn: message } }, 400));
		const form = await open('Correct the mailing of Jun 1, 2027');
		await form.getByRole('button', { name: 'Correct the mailing' }).click();
		await expect.element(form.getByRole('link', { name: message })).toBeVisible();
	});

	it('asks for the cause only of a mailing after two years', async () => {
		await setup(mailedPastTwoYears);
		const form = await open('Record another mailing');
		await form.getByLabelText('Day you mailed it').fill('2029-03-01');
		await expect.element(form.getByRole('group', { name: 'What caused the delay?' })).not.toBeInTheDocument();
		await form.getByLabelText('Day you mailed it').fill('2029-03-02');
		await form.getByRole('radio', { name: 'A court case' }).click();
		await form.getByRole('button', { name: 'Record the mailing' }).click();
		await expect.element(form.getByRole('link', { name: 'Choose what caused the delay' })).toBeVisible();
		await form.getByRole('radio', { name: 'A court order to pay' }).click();
		await form.getByLabelText('Date of the court order').fill('2029-02-01');
		await form.getByRole('button', { name: 'Record the mailing' }).click();
		await expect.poll(() => sentJson(posted()?.[1])).toEqual({ mailedOn: '2029-03-02', delayReason: '2', delayEndedOn: '2029-02-01', reviewCause: 'court_order' });
	});

	it('records a Claim mailed by its last day after that day', async () => {
		await setup(mailedInTime);
		const form = await open('Record a mailing from Mar 1, 2029 or earlier');
		await form.getByLabelText('Day you mailed it').fill('2029-02-27');
		await form.getByRole('radio', { name: 'A court case' }).click();
		await form.getByLabelText('Day the case let you send the Claim').fill('2029-02-20');
		await form.getByRole('button', { name: 'Record the mailing' }).click();
		await expect.poll(() => posted()?.[0]).toMatch(/\/claims\/claim-1\/mailed$/);
		await expect.element(page.getByRole('heading', { name: 'Mailed to the payer' })).toBeVisible();
	});

	it('offers no correction where the Claim takes none, and names the cause', async () => {
		const [first] = mailed.submission!.mailings!;
		await setup({
			...withPayer,
			submission: { ...mailed.submission!, mailings: [{ mailingId: first!.mailingId, says: { ...first!.says, reviewCause: 'A court order to pay', reviewCauseCode: 'court_order' } }] }
		});
		await expect.element(page.getByText('A court order to pay, May 20, 2027')).toBeVisible();
		await expect.element(page.getByText(/^Correct the mailing/)).not.toBeInTheDocument();
		await expect.element(page.getByText('Record another mailing')).not.toBeInTheDocument();
	});
});

describe('an answer that came on paper (#4234)', () => {
	const summary = 'Record an answer that came on paper';

	it('records what was paid, and shows who entered it', async () => {
		await setup(awaitingPaper, () => jsonResponse(paidOnPaper));
		const form = await open(summary);
		await form.getByLabelText('Date on the remittance').fill('2027-06-25');
		await form.getByRole('radio', { name: 'Paid' }).click();
		await form.getByRole('textbox', { name: 'Amount paid, in dollars' }).fill('50');
		await form.getByLabelText('TCN (optional)').fill('2717-500012345-6-70');
		await form.getByRole('button', { name: 'Record the paper answer' }).click();

		await expect.element(page.getByRole('heading', { name: 'Paid in part ($50.00 of $84.37)' })).toBeVisible();
		await expect.element(page.getByText('$50.00 paid', { exact: true })).toBeVisible();
		await expect.element(page.getByText('2717500012345670')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Correct and send again' })).toBeVisible();
		await expect.element(page.getByText('Edit 00131, provider not approved for service')).toBeVisible();
		await expect.element(page.getByText('A later entry')).toBeVisible();
		await expect.element(page.getByText('Record the paper answer again')).toBeVisible();
		expect(posted()?.[0]).toMatch(/\/claims\/claim-1\/paper-answer$/);
		expect(sentJson(posted()?.[1])).toEqual({ answer: 'paid', answeredOn: '2027-06-25', paidCents: 5000, claimNumber: '2717-500012345-6-70' });
	});

	it('records a payment without its number, and says what the number is for', async () => {
		await setup(awaitingPaper, () => jsonResponse(paidOnPaperWithoutNumber));
		const form = await open(summary);
		await form.getByLabelText('Date on the remittance').fill('2027-06-25');
		await form.getByRole('radio', { name: 'Paid' }).click();
		await expect.element(form.getByLabelText('TCN (optional)')).toHaveAccessibleDescription(
			"The payer's claim number, 16 digits. Needed to correct or withdraw the Claim."
		);
		await form.getByRole('textbox', { name: 'Amount paid, in dollars' }).fill('50');
		await form.getByRole('button', { name: 'Record the paper answer' }).click();

		await expect.element(page.getByText(/enter its TCN from the remittance/)).toBeVisible();
		expect(sentJson(posted()?.[1])).toEqual({ answer: 'paid', answeredOn: '2027-06-25', paidCents: 5000 });
	});

	it('records why it was denied', async () => {
		await setup(awaitingPaper, () => jsonResponse(paidOnPaper));
		const form = await open(summary);
		await form.getByLabelText('Date on the remittance').fill('2027-06-25');
		await form.getByRole('radio', { name: 'Denied for another reason' }).click();
		await form.getByRole('button', { name: 'Record the paper answer' }).click();
		await expect.element(page.getByRole('link', { name: 'Enter why the payer denied it' })).toBeVisible();

		await form.getByLabelText('Why the payer denied it').fill('Edit 00131');
		await form.getByRole('button', { name: 'Record the paper answer' }).click();

		await expect.poll(() => sentJson(posted()?.[1])).toEqual({ answer: 'denied', answeredOn: '2027-06-25', reason: 'Edit 00131' });
	});

	it('shows a denial entered from paper, and takes it again', async () => {
		await setup(deniedOnPaper);
		await expect.element(page.getByText('Payer said on paper')).toBeVisible();
		await expect.element(page.getByText('Edit 00131, provider not approved for service', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Record the paper answer again')).toBeVisible();
	});

	it('names what is missing, and has no denial for lateness on a Claim in time', async () => {
		await setup({ ...awaitingPaper, claimStatus: { ...awaitingPaper.claimStatus, paperAnswer: paperQuestion } });
		const form = await open(summary);
		await expect.element(form.getByRole('radio', { name: 'Denied', exact: true })).toBeVisible();
		await form.getByRole('button', { name: 'Record the paper answer' }).click();
		await expect.element(page.getByRole('link', { name: 'Enter the date on the remittance' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Choose what the remittance says' })).toBeVisible();

		await form.getByRole('radio', { name: 'Paid' }).click();
		await form.getByRole('button', { name: 'Record the paper answer' }).click();
		await expect.element(page.getByRole('link', { name: 'Enter what the payer paid, more than $0.00' })).toBeVisible();
	});

	it('says why the service refused it', async () => {
		await setup(awaitingPaper, () => jsonResponse({ code: 'failed_precondition', message: 'The payer has answered this Claim' }, 409));
		const form = await open(summary);
		await form.getByLabelText('Date on the remittance').fill('2027-06-25');
		await form.getByRole('radio', { name: 'Denied as over two years old, edit 01292' }).click();
		await form.getByRole('button', { name: 'Record the paper answer' }).click();
		await expect.element(page.getByText('The payer has answered this Claim')).toBeVisible();
	});
});
