// jscpd:ignore-start -- the route spec's imports, which a spec file must declare itself
import { sentJson } from '#testing/sentRequests.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { closed, closedByRemoval, correctionDraft, correctionHeldForDoula, correctionMoved, deniedDraft, deniedOverTwoYears, fixture, noAnswer, noDecision, noPayerToSend, notAccepted, onSuperbill, paidInPart, paidNoPayerToSend, paidUnderAnotherDoula, pastTwoYears, payerMoved, readyDraft, reviewAllowed, reviewAsked, sendFailed, spokenDenied, spokenReplaced, stillPaidElsewhere, takesNoCheck, voidable, withdrawalRefused, withdrawn, withPayer } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-end

// jscpd:ignore-start -- the route spec's own mocks of the page state and the API, which a spec file must declare itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.component.props?.data as PageProperties['data'];

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

async function setup(claim: object, after?: object) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
		jsonResponse(init?.method === 'POST' ? (after ?? claim) : claim)
	);
	await render(Page, { data: fixtureData, params: fixture.params });
}

async function withdraw() {
	await page.getByText('Withdraw this Claim').click();
	await page.getByRole('textbox', { name: 'Why are you withdrawing it?' }).fill('Filed against the wrong Client');
	await page.getByRole('button', { name: 'Withdraw the Claim' }).click();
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
		await expect.element(page.getByRole('button', { name: 'Correct and send again' })).toBeVisible();
	});

	it("says whose day a plan's deadline is", async () => {
		const note = "Fidelis Care's published rule. Your contract can differ.";
		await setup({ ...paidInPart, claimStatus: { ...paidInPart.claimStatus, deadline: { label: 'Correct by', date: '2027-05-17', note } } });

		await expect.element(page.getByText('Correct by: May 17, 2027')).toBeVisible();
		await expect.element(page.getByText(note)).toBeVisible();
	});

	it('files a Claim the payer did not accept again, and says so when a refusal comes back', async () => {
		await setup(notAccepted, { ...notAccepted, version: 2, status: 'draft' });
		await expect.element(page.getByText('Subscriber ID is not on file')).toBeVisible();

		await page.getByRole('button', { name: 'Fix it and file again' }).click();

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

		await page.getByRole('button', { name: 'Correct and send again' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/correct$/), { method: 'POST' });
		await expect.element(page.getByRole('button', { name: 'Drop this correction' })).toBeVisible();
		await expect.element(page.getByText('The payer said: The payer counts this service as part of another service it already paid.')).toBeVisible();
		await expect.element(page.getByText('The payer named this.')).toBeVisible();
		await expect.element(page.getByText('2 corrections left')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send this Claim' })).toBeVisible();
	});

	it('points a field no line holds to where it is fixed', async () => {
		await setup({ ...correctionDraft, correction: { ofVersion: 1, placesOfService: ['12'], diagnoses: ['Z32.2'], namedField: 'client', namedBecause: 'Member ID not on file' } });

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

		await withdraw();

		const [path, init] = apiFetchWithSession.mock.calls.find(([, options]) => options?.method === 'POST')!;
		expect(path).toMatch(/\/claims\/claim-1\/void$/);
		expect(sentJson(init)).toEqual({ reason: 'Filed against the wrong Client' });
		await expect.element(page.getByRole('heading', { name: 'Withdrawn' })).toBeVisible();
		await expect.element(page.getByText('Withdraw this Claim')).not.toBeInTheDocument();
	});

	it('keeps each withdrawal the payer did not accept, with its words, and offers the next step and another withdrawal (#4146)', async () => {
		await setup(withdrawalRefused, withdrawn);

		await expect.element(page.getByText('Withdrawal not accepted').first()).toBeVisible();
		await expect.element(page.getByText('Mar 25, 2027')).toBeVisible();
		await expect.element(page.getByText('Original reference number is missing or is not valid for this claim')).toBeVisible();
		await expect.element(page.getByText('Claim not on file')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Correct and send again' })).toBeVisible();

		await withdraw();
		await expect.element(page.getByRole('heading', { name: 'Withdrawn' })).toBeVisible();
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
		await expect.element(page.getByRole('heading', { name: 'Not sent' })).toBeVisible();
		await expect.element(page.getByText('Two Year Claim Review', { exact: true })).toBeVisible();
		await expect.element(page.getByText('60 days from the date of that denial')).toBeVisible();
	});

	it('gives the day to ask by once the denial is here', async () => {
		await setup(deniedOverTwoYears);
		await expect.element(page.getByRole('heading', { name: 'Ready for the Two Year Claim Review' })).toBeVisible();
		await expect.element(page.getByText('May 19, 2029')).toBeVisible();
		await expect.element(page.getByText('Cause for the review: A court order to pay, Feb 1, 2029')).toBeVisible();
	});

	it('links to the form, and records that the review was asked for (#4233)', async () => {
		await setup(deniedOverTwoYears, reviewAsked);
		await expect
			.element(page.getByRole('link', { name: 'Open the Provider-Payer Communications Form' }))
			.toHaveAttribute('href', deniedOverTwoYears.claimStatus.review!.formUrl);
		await page.getByText('Record that you asked for the review').click();
		await page.getByRole('button', { name: 'Record the request' }).click();
		await expect.element(page.getByRole('link', { name: 'Enter the day you asked' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Choose how you sent it' })).toBeVisible();

		await page.getByLabelText('Day you asked').fill('2029-03-28');
		await page.getByRole('radio', { name: 'Fax' }).click();
		await page.getByRole('button', { name: 'Record the request' }).click();

		await expect.element(page.getByRole('heading', { name: 'Two Year Claim Review asked for' })).toBeVisible();
		await expect.element(page.getByText('Ask by', { exact: true })).not.toBeInTheDocument();
		const [path, init] = apiFetchWithSession.mock.calls.find(([, options]) => options?.method === 'POST')!;
		expect(path).toMatch(/\/claims\/claim-1\/review-request$/);
		expect(sentJson(init)).toEqual({ askedOn: '2029-03-28', sentBy: 'fax' });
	});

	it('records what the review answered, beside the request (#4233)', async () => {
		await setup(reviewAsked, reviewAllowed);
		await page.getByText('Record what the review answered').click();
		await page.getByLabelText('Date on the letter').fill('2029-04-20');
		await page.getByRole('radio', { name: 'Allowed', exact: true }).click();
		await page.getByRole('button', { name: 'Record the answer' }).click();

		await expect.element(page.getByRole('heading', { name: 'Two Year Claim Review allowed' })).toBeVisible();
		await expect.element(page.getByText('Review answered', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Review asked for', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Record the answer again')).toBeVisible();
		await expect.element(page.getByText('Correct the request, or record another')).toBeVisible();
		const [path, init] = apiFetchWithSession.mock.calls.find(([, options]) => options?.method === 'POST')!;
		expect(path).toMatch(/\/claims\/claim-1\/review-answer$/);
		expect(sentJson(init)).toEqual({ answer: 'allowed', answeredOn: '2029-04-20' });
	});

	it('offers only the ways the payer takes a request (#4542)', async () => {
		const { claimStatus } = deniedOverTwoYears;
		await setup({ ...deniedOverTwoYears, claimStatus: { ...claimStatus, review: { ...claimStatus.review!, askBy: ['mail'] } } });
		await page.getByText('Record that you asked for the review').click();

		await expect.element(page.getByRole('radio', { name: 'Mail', exact: true })).toBeVisible();
		await expect.element(page.getByRole('radio', { name: 'Fax' })).not.toBeInTheDocument();
	});

	it('puts a refused day on its field (#4233)', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'POST'
				? jsonResponse({ code: 'invalid_argument', message: 'The last day to ask was May 19, 2029', details: { askedOn: 'The last day to ask was May 19, 2029' } }, 400)
				: jsonResponse(deniedOverTwoYears)
		);
		await render(Page, { data: fixtureData, params: fixture.params });
		await page.getByText('Record that you asked for the review').click();
		await page.getByLabelText('Day you asked').fill('2029-05-20');
		await page.getByRole('radio', { name: 'Mail', exact: true }).click();
		await page.getByRole('button', { name: 'Record the request' }).click();

		await expect.element(page.getByRole('link', { name: 'The last day to ask was May 19, 2029' })).toBeVisible();
	});

	it('offers no editing and no send once a correction can no longer be sent', async () => {
		await setup({
			...correctionDraft,
			claimStatus: { ...correctionDraft.claimStatus, state: 'cannot_send_again', correctionsLeft: undefined, label: "Can't be sent again", reason: "No corrections left. DoulaCloud's limit: 2 corrections of a Claim. New York Medicaid's limit today: 4.", action: undefined }
		});

		await expect.element(page.getByText('None on record')).toBeVisible();
		await expect.element(page.getByText("DoulaCloud's limit: 2 corrections of a Claim. New York Medicaid's limit today: 4.")).toBeVisible();
		await expect.element(page.getByRole('heading', { name: "Can't be sent again" })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Save line 1' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Send this Claim' })).not.toBeInTheDocument();
	});
});

describe('A Claim whose Visits another Payer covers now (#4080)', () => {
	it('names each Payer by day, and drafts the Claim for the one chosen', async () => {
		await setup(payerMoved, { ...payerMoved, claimId: 'claim-2' });
		const now = page.getByRole('region', { name: 'Payer now' });
		await expect.element(now.getByText('Fidelis Care', { exact: true }).first()).toBeVisible();
		await expect.element(now.getByText('Mar 3, 2027')).toBeVisible();

		await page.getByRole('button', { name: 'Draft a Claim for Fidelis Care' }).click();

		const [path, init] = apiFetchWithSession.mock.calls.find(([, options]) => options?.method === 'POST')!;
		expect(path).toMatch(/\/claims\/claim-1\/next-payer$/);
		expect(sentJson(init)).toEqual({ payerId: 'mmc-ny-fidelis' });
		expect(goto).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1/claims/claim-2');
	});

	it('says why it was refused', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'POST' ? jsonResponse({ message: 'This Visit has no place' }, 409) : jsonResponse(payerMoved)
		);
		await render(Page, { data: fixtureData, params: fixture.params });

		await page.getByRole('button', { name: 'Draft a Claim for Fidelis Care' }).click();

		await expect.element(page.getByText('This Visit has no place')).toHaveFocus();
	});

	it('names the withdrawal first where a payment stands', async () => {
		await setup({ ...voidable, nextPayers: correctionMoved.nextPayers });

		await expect.element(page.getByText('Withdraw this Claim first.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: /Draft a Claim/ })).not.toBeInTheDocument();
	});

	it('names the correction to drop, and the Doula the Claim was sent under (#4079)', async () => {
		await setup(correctionMoved);

		await expect.element(page.getByText('Drop this correction and withdraw the Claim first.')).toBeVisible();
		await expect.element(page.getByText('As sent: Maya Chen')).toBeVisible();
	});

	it('links a closed Claim to the new one, and offers nothing more', async () => {
		await setup({ ...closed, submission: { ...sendFailed.submission, canSendAgain: false } });

		await expect.element(page.getByRole('heading', { name: 'Closed' })).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Open the new Claim for line 1' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1/claims/claim-2');
		await expect.element(page.getByRole('button', { name: 'Send again' })).not.toBeInTheDocument();
	});
});

describe('A paid Claim whose Doula or NPI changed (#4148)', () => {
	it('names the Doula each Visit is with now, and offers the withdrawal and no correction', async () => {
		await setup(paidUnderAnotherDoula);

		await expect.element(page.getByText(/only as a new Claim\. Withdraw this Claim first\.$/)).toBeVisible();
		await expect.element(page.getByText('Visit now with: Persephone Abernathy-Castellanos of the Finger Lakes, NPI 1245319599')).toBeVisible();
		await expect.element(page.getByText('Withdraw this Claim', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Correct and send again' })).not.toBeInTheDocument();
	});

	it('names a Doula who has no NPI yet by name alone', async () => {
		const first = paidUnderAnotherDoula.lines[0]!;
		await setup({ ...paidUnderAnotherDoula, lines: [{ ...first, doulaChange: { ...first.doulaChange, nowNpi: undefined } }] });

		await expect.element(page.getByText('Visit now with: Persephone Abernathy-Castellanos of the Finger Lakes', { exact: true })).toBeVisible();
	});

	it('holds an open correction, and names who the payer paid', async () => {
		await setup(correctionHeldForDoula);

		await expect.element(page.getByText(/Drop this correction and withdraw the Claim first\.$/)).toBeVisible();
		await expect.element(page.getByText('Paid under: Maya Chen, NPI 1999999984')).toBeVisible();
		await expect.element(page.getByText('Review or appeal')).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Drop this correction' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send this Claim' })).not.toBeInTheDocument();
	});

	it('says where another Doula or NPI goes when the payer names the Doula, once', async () => {
		const correction = { ...correctionHeldForDoula.correction, namedField: 'rendering', namedBecause: 'The NPI is not valid' };
		await setup({ ...correctionDraft, correction });
		await expect.element(page.getByText('Another Doula or NPI goes only on a new Claim. Drop this correction and withdraw the Claim first.')).toBeVisible();

		await setup({ ...correctionHeldForDoula, correction });
		await expect.element(page.getByText('The payer said: The NPI is not valid').last()).toBeVisible();
		expect(page.getByText(/^Another Doula or NPI goes/).elements()).toHaveLength(1);
	});
});

describe('A Visit whose withdrawal the payer took back (#4194)', () => {
	it('says what stops the draft and links to the earlier Claim', async () => {
		await setup(stillPaidElsewhere);

		await expect
			.element(page.getByRole('group', { name: 'What stops line 1' }).getByText('The payer has not accepted the withdrawal of an earlier Claim for this Visit'))
			.toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Open the earlier Claim for line 1' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1/claims/claim-0');
	});

	it('says the Visit is on a Superbill, not removed', async () => {
		await setup(onSuperbill);

		await expect.element(page.getByText('On a Superbill', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Removed from this Claim')).not.toBeInTheDocument();
	});
});

async function setupRemoval(claim: object, after: object, answer: () => Response) {
	let isRemoved = false;
	apiFetchWithSession.mockReset();
	goto.mockClear();
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
		if (init?.method !== 'POST') return jsonResponse(isRemoved ? after : claim);
		isRemoved = true;
		return answer();
	});
	await render(Page, { data: fixtureData, params: fixture.params });
}

describe('A Claim whose Visits no Payer DoulaCloud can send to covers now (#4101)', () => {
	it('names what covers each day, asks first, and shows the Claim closed', async () => {
		await setupRemoval(noPayerToSend, closedByRemoval, () => jsonResponse({ claimDeleted: false }));
		const now = page.getByRole('region', { name: 'Payer now' });
		await expect.element(now.getByText('TRICARE')).toBeVisible();
		await expect.element(now.getByText('Pennsylvania Medical Assistance')).toBeVisible();
		await expect.element(now.getByText('No Payer', { exact: true })).toBeVisible();

		await page.getByRole('button', { name: 'Remove 3 Visits from this Claim' }).click();
		await expect.element(page.getByText('They can then go on a Superbill. What was sent stays on record.')).toBeVisible();
		expect(apiFetchWithSession.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
		await page.getByRole('button', { name: 'Remove 3 Visits' }).click();

		await expect.element(page.getByRole('heading', { name: 'Closed' })).toBeVisible();
		await expect.element(page.getByText('Removed from this Claim')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/remove-visits$/), { method: 'POST' });
		expect(goto).not.toHaveBeenCalled();
	});

	it('goes back to the Engagement when the draft went with its last Visit', async () => {
		const oneVisit = { ...readyDraft, removable: { visits: [{ serviceDate: '2027-03-01' }], withdrawFirst: false } };
		await setupRemoval(oneVisit, oneVisit, () => jsonResponse({ claimDeleted: true }));

		await page.getByRole('button', { name: 'Remove 1 Visit from this Claim' }).click();
		await expect.element(page.getByText('It can then go on a Superbill. This draft is deleted.')).toBeVisible();
		await page.getByRole('button', { name: 'Remove 1 Visit' }).click();

		await expect.poll(() => goto.mock.calls).toEqual([['/practices/practice-1/engagements/engagement-1']]);
	});

	it('says a draft with other Visits stays, and gives focus back on Cancel', async () => {
		const some = { ...readyDraft, lines: noPayerToSend.lines, removable: { visits: [{ serviceDate: '2027-03-01' }], withdrawFirst: false } };
		await setup(some);

		await page.getByRole('button', { name: 'Remove 1 Visit from this Claim' }).click();
		await expect.element(page.getByText('It can then go on a Superbill.', { exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(page.getByRole('button', { name: 'Remove 1 Visit from this Claim' })).toHaveFocus();
	});

	it('says why it was refused', async () => {
		await setupRemoval(noPayerToSend, noPayerToSend, () => jsonResponse({ message: 'No Visit can be removed from this Claim now' }, 409));

		await page.getByRole('button', { name: 'Remove 3 Visits from this Claim' }).click();
		await page.getByRole('button', { name: 'Remove 3 Visits' }).click();

		await expect.element(page.getByText('No Visit can be removed from this Claim now')).toBeVisible();
	});

	it('names the withdrawal first where a payment stands', async () => {
		await setup(paidNoPayerToSend);

		await expect.element(page.getByText('Withdraw this Claim first.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
	});
});

async function fillCall() {
	await page.getByText('Record what the payer said').click();
	await page.getByRole('radio', { name: 'Denied' }).click();
	await page.getByRole('textbox', { name: 'Who did you speak to?' }).fill('Dana at the call center');
	await page.getByLabelText('Day of the call').fill('2027-03-21');
	await page.getByRole('textbox', { name: 'Call reference (optional)' }).fill('CALL-778');
	await page.getByRole('button', { name: 'Record the answer' }).click();
}

describe('What the payer said by phone (#3929)', () => {
	it('is not offered before a status check', async () => {
		await setup(noDecision);

		await expect.element(page.getByRole('button', { name: 'Check status' })).toBeVisible();
		await expect.element(page.getByText('Record what the payer said')).not.toBeInTheDocument();
	});

	it('records a denial, then shows it as spoken with the next step it opens', async () => {
		await setup(noAnswer, spokenDenied);

		await fillCall();

		await expect.element(page.getByText('Payer said by phone')).toBeVisible();
		const [path, init] = apiFetchWithSession.mock.calls.find(([, options]) => options?.method === 'POST')!;
		expect(path).toMatch(/\/claims\/claim-1\/payer-answer$/);
		expect(sentJson(init)).toEqual({ answer: 'denied', spokeTo: 'Dana at the call center', answeredOn: '2027-03-21', reference: 'CALL-778' });
		await expect.element(page.getByText('Dana at the call center, Mar 21, 2027')).toBeVisible();
		await expect.element(page.getByText('CALL-778')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Correct and send again' })).toBeVisible();
	});

	it('gives the days alone once an erased Client\'s words are gone', async () => {
		const [said] = spokenDenied.spokenAnswers!;
		await setup({ ...spokenDenied, spokenAnswers: [{ ...said!, spokeTo: '', reference: undefined, replaced: true, sentSince: { on: '2027-03-25' } }] });

		await expect.element(page.getByRole('definition').filter({ hasText: /^Mar 21, 2027$/ })).toBeVisible();
		await expect.element(page.getByRole('definition').filter({ hasText: /^Mar 25, 2027$/ })).toBeVisible();
	});

	it('can still check status after a call', async () => {
		await setup(spokenDenied);

		await page.getByRole('button', { name: 'Check status' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/check-status$/), { method: 'POST' });
	});

	it('names each answer that is missing', async () => {
		await setup(takesNoCheck);

		await page.getByText('Record what the payer said').click();
		await page.getByRole('button', { name: 'Record the answer' }).click();

		for (const name of ['Choose what the payer said', 'Enter who you spoke to', 'Enter the day of the call']) {
			await expect.element(page.getByRole('link', { name })).toBeVisible();
		}
	});

	it('puts a refusal on the field it names', async () => {
		apiFetchWithSession.mockReset();
		const message = 'The day of the call must be today or in the past';
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'POST' ? jsonResponse({ message, details: { answeredOn: message } }, 400) : jsonResponse(noAnswer)
		);
		await render(Page, { data: fixtureData, params: fixture.params });

		await fillCall();

		await expect.element(page.getByRole('link', { name: message })).toBeVisible();
		await expect.element(page.getByLabelText('Day of the call')).toHaveAttribute('aria-invalid', 'true');
	});

	it('says what replaced each answer', async () => {
		await setup(spokenReplaced);

		await expect.element(page.getByText('Finalized: Paid at zero, Mar 25, 2027')).toBeVisible();
		await expect.element(page.getByText('A later call')).toBeVisible();
		await expect.element(page.getByText('$0.00 paid, Mar 22, 2027')).toBeVisible();
	});
});
