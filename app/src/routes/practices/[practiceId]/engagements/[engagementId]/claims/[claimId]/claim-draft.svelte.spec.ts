// jscpd:ignore-start -- the route spec's imports, which a spec file must declare itself
import { sentJson } from '#testing/sentRequests.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { practiceSession, toApiResponder, toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { correctionDraft, departedBirth, draft, fixture, lateDraft, mailed, notSent, pastTwoYears, withPayer, paidByLine, readyDraft, sendFailed, unanswered, withoutRemittance } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-end

// jscpd:ignore-start -- the route spec's own mocks of the page state and the API, which a spec file must declare itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const longDoula = 'Persephone Abernathy-Castellanos of the Finger Lakes';
const fixtureData = fixture.component.props?.data as PageProperties['data'];

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

async function setup(respond: (path: string, init?: RequestInit) => Promise<Response> | Response = toApiResponder(fixture)) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	await render(Page, { data: fixtureData, params: fixture.params });
}

const answering = (claim: object) =>
	setup((_path: string, init?: RequestInit) => jsonResponse(init?.method === 'POST' ? notSent : claim));
const posted = () => apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'POST');
const reasonsSaved = () => apiFetchWithSession.mock.calls.filter(([path]) => String(path).endsWith('/lines/line-2/in-person-exception'));
const radio = (name: string) => page.getByRole('radio', { name });
const send = () => page.getByRole('button', { name: 'Send this Claim' });

describe('The Claim draft screen (#3473)', () => {
	it('opens only the rules behind the line, with who answered or where it was read', async () => {
		const [first, ...rest] = draft.lines;
		await answering({ ...draft, lines: [{ ...first, ruleIds: ['N6'] }, ...rest] });

		await page.getByText('Rules and sources for line 1').click();

		await expect.element(page.getByText(/^Written answer: New York State Medicaid/).first()).toBeVisible();
		await expect.element(page.getByText("DoulaCloud's reading").first()).not.toBeVisible();

		await page.getByText('Rules and sources for line 2').click();

		await expect.element(page.getByText("DoulaCloud's reading").first()).toBeVisible();
	});

	it('says on each line what the payer paid and how it compares', async () => {
		await answering(paidByLine);

		const paidOn = (name: string) => page.getByRole('region', { name });
		await expect.element(paidOn('Line 1, Mar 1, 2027').getByText('$84.37 paid')).toBeVisible();
		await expect.element(page.getByText('80 days left to send in time')).not.toBeInTheDocument();
		await expect.element(paidOn('Line 2, Mar 2, 2027').getByText('$84.37 less than expected. The most this program pays for this service has been reached')).toBeVisible();
		await expect.element(paidOn('Line 3, Mar 3, 2027').getByText('The whole charge, so a higher rate would not show')).toBeVisible();
		await expect.element(paidOn('Line 4, Mar 4, 2027').getByText('At least $5.63 more than expected')).toBeVisible();
		await expect.element(paidOn('Line 5, Mar 5, 2027').getByText('$4.37 left to the Client')).toBeVisible();
	});

	it('names the Client, each line with what it was checked against, and the days left', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Claim for Anne-Marie Ochieng-Whitfield' })).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Line 1, Mar 1, 2027' })).toBeVisible();
		await expect.element(page.getByText('T1032').first()).toBeVisible();
		await expect.element(page.getByText('80 days left to send in time').first()).toBeVisible();
		await expect.element(page.getByText('Up to 8 per pregnancy').first()).toBeVisible();
		await expect.element(page.getByText('Not known')).toBeVisible();
	});

	it('shows the charge apart from the expected amount, and says where none is set', async () => {
		await setup();

		await expect.element(page.getByRole('region', { name: 'Line 1, Mar 1, 2027' }).getByText('$120.00 charge')).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Line 1, Mar 1, 2027' }).getByText('$84.37 expected')).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Line 2, Mar 2, 2027' }).getByText('No charge set')).toBeVisible();
	});

	it('names every reason it cannot be sent, the line one belongs to under that line', async () => {
		await setup();

		await expect.element(page.getByText('Your Practice has no live claims enrollment with New York Medicaid yet')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 2, name: 'What stops this Claim' })).toBeVisible();
		await expect.element(page.getByRole('group', { name: 'What stops line 2' })).toBeVisible();
		await expect.element(page.getByText('Your charge for T1032 is below the New York Medicaid rate, so the payer may pay only your charge')).toBeVisible();
	});

	describe('where each reason is settled', () => {
		const stopped = {
			...draft,
			problems: [
				{ code: 'claims_agreement_required', text: 'The business associate agreement has not been accepted' },
				{ code: 'enrollment_not_live', text: 'Your Practice has no live claims enrollment with New York Medicaid yet' },
				{ code: 'no_charge', text: 'Your Practice has no charge for T1032' },
				{ code: 'no_charge', text: 'Your Practice has no charge for T1033' },
				{ code: 'payer_not_confirmed', text: 'Check this Client\'s eligibility to confirm New York Medicaid covers Mar 1, 2027', lineId: 'line-1' },
				{ code: 'rendering_npi_missing', text: 'Maya has no NPI on file', lineId: 'line-1' },
				{ code: 'group_no_certification_statement', text: 'Your group: No Certification Statement on file. Enter the date signed in Claims in Settings' }
			]
		};

		async function openAs(roles: string[], isContractor = false) {
			pageState.data = { ...pageState.data, session: { ...practiceSession(roles).session, isContractor } };
			await setup(() => jsonResponse(stopped));
			await expect.element(page.getByRole('heading', { name: 'What stops this Claim' })).toBeVisible();
		}

		it('sends an Owner to Claims, the payer enrollment and Check eligibility, by code', async () => {
			await openAs(['owner']);

			await expect.element(page.getByRole('link', { name: 'Open payer enrollment' })).toHaveAttribute('href', '/practices/practice-1/settings/billing-setup');
			const toClaims = page.getByRole('link', { name: 'Open Claims' });
			expect(toClaims.elements()).toHaveLength(2);
			await expect.element(toClaims.first()).toHaveAttribute('href', '/practices/practice-1/settings/billing-setup');
			await expect.element(toClaims.last()).toHaveAttribute('href', '/practices/practice-1/settings/billing-setup');
			await expect.element(page.getByRole('link', { name: 'Open Claim charges' }).first()).toHaveAttribute('href', '/practices/practice-1/settings/claim-charges');
			await expect.element(page.getByRole('link', { name: 'Check eligibility' })).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#payer');
			expect(page.getByRole('link', { name: /NPI/ }).elements()).toHaveLength(0);
		});

		it('gives an Admin the enrollment and the check, but not the agreement an Owner accepts', async () => {
			await openAs(['admin']);

			await expect.element(page.getByRole('link', { name: 'Open payer enrollment' })).toBeVisible();
			await expect.element(page.getByRole('link', { name: 'Check eligibility' })).toBeVisible();
			expect(page.getByRole('link', { name: 'Open Claims' }).elements()).toHaveLength(1);
		});

		it('gives a Doula who may record who pays the check and nothing else', async () => {
			await openAs(['doula']);

			await expect.element(page.getByRole('link', { name: 'Check eligibility' })).toBeVisible();
			expect(page.getByRole('link', { name: /payer enrollment|Claim charges|Open Claims/ }).elements()).toHaveLength(0);
		});

		it('gives a contractor Doula no link at all', async () => {
			await openAs(['doula'], true);

			expect(page.getByRole('link', { name: /Open Claims|payer enrollment|Check eligibility/ }).elements()).toHaveLength(0);
		});
	});

	it('shows no notice above the lines when nothing stands in the way', async () => {
		await setup(() => jsonResponse(readyDraft));

		await expect.element(page.getByRole('list', { name: /cannot be sent/ })).not.toBeInTheDocument();
	});

	it('asks for no attestation at a payer that wants none', async () => {
		await setup(() => jsonResponse({ ...draft, lines: draft.lines.map((line) => ({ ...line, asksAttestation: false })) }));

		await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect.element(page.getByText('T1033', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /Attest/ })).not.toBeInTheDocument();
	});

	it('records the birth attestation and shows who gave it', async () => {
		const attested = {
			...draft,
			lines: draft.lines.map((line) =>
				({
					...line,
					...(line.lineId === 'line-2' && {
						practitionerAttestedAt: '2027-03-20T16:00:00Z',
						practitionerAttestedByName: 'Maya Chen'
					})
				})
			)
		};
		await setup((path, init) => jsonResponse(init?.method === 'PUT' ? attested : draft));

		await page.getByRole('button', { name: 'Attest attendance' }).click();

		await expect.element(page.getByText('Maya Chen attested that a licensed practitioner attended the birth.')).toBeVisible();
		expect(apiFetchWithSession.mock.calls.some(([path, init]) => String(path).endsWith('/lines/line-2/practitioner-attestation') && init?.method === 'PUT')).toBe(
			true
		);
	});

	describe('a birth by video or phone (#4018)', () => {
		const stated = {
			...draft,
			lines: draft.lines.map((line) => ({
				...line,
				...(line.lineId === 'line-2' && {
					exception: { id: 'precipitous_birth', label: 'Precipitous birth', statedByName: 'Maya Chen', statedAt: '2027-03-20T16:00:00Z' }
				})
			}))
		};

		it('asks why, saves the answer, and shows it with who recorded it', async () => {
			await setup((_path, init) => jsonResponse(init?.method === 'PUT' ? stated : draft));

			await page.getByRole('button', { name: 'Save the reason' }).click();
			await expect.element(page.getByText('Choose what happened')).toBeVisible();
			expect(reasonsSaved()).toHaveLength(0);

			await radio('Precipitous birth').click();
			await page.getByRole('button', { name: 'Save the reason' }).click();

			await expect.element(page.getByText('Reason saved for line 2.')).toHaveFocus();
			await expect.element(page.getByText('Maya Chen, Mar 20, 2027')).toBeVisible();
			expect(sentJson(reasonsSaved()[0]?.[1])).toEqual({ exception: 'precipitous_birth' });
		});

		it('opens a change on the answer given, and says why it was refused', async () => {
			await setup((_path, init) => (init?.method === 'PUT' ? jsonResponse({ code: 'failed_precondition', message: 'This Claim has been sent' }, 409) : jsonResponse(stated)));

			await page.getByRole('button', { name: 'Change the reason' }).click();
			await expect.element(radio('Precipitous birth')).toBeChecked();
			await radio('Illness').click();
			await page.getByRole('button', { name: 'Save the reason' }).click();

			await expect.element(page.getByText('This Claim has been sent')).toBeVisible();
		});

		it('shows the answer with nothing to change once the Claim is sent', async () => {
			await answering({ ...stated, lines: stated.lines.map((line) => ({ ...line, exceptionOptions: undefined })) });

			await expect.element(page.getByText('Precipitous birth')).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Change the reason' })).not.toBeInTheDocument();
		});
	});

	describe('a line whose Visit changed after the draft (#3870)', () => {
		const changed = {
			...readyDraft,
			problems: [
				{ code: 'visit_changed', text: 'The Visit now bills as T1033, Z32.2, on Mar 10, 2027. Update this line from the Visit', lineId: 'line-1' },
				{ code: 'birth_unclear', text: '2 Visits have the type Birth', lineId: 'line-1' },
				{ code: 'no_birth_day', text: 'The day of the birth is not recorded', lineId: 'line-1' }
			]
		};

		it.each(['not_yet', 'no_place', 'place_not_paid', 'exception_needed'])('links %s to the Visits', async (code) => {
			await setup(() => jsonResponse({ ...readyDraft, problems: [{ code, text: 'Something about the Visit', lineId: 'line-1' }] }));

			await expect.element(page.getByRole('link', { name: 'Open Visits' })).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#visits');
		});

		it.each([
			['telehealth_consent_needed', 'Open telehealth consent', '#telehealth-consent'],
			['recommendation_needed', 'Open written recommendation', '#written-recommendation']
		])('links %s to the Client record (#4071, #4201)', async (code, label, hash) => {
			await setup(() => jsonResponse({ ...readyDraft, problems: [{ code, text: 'None on record', overridable: false }] }));

			await expect
				.element(page.getByRole('link', { name: label }))
				.toHaveAttribute('href', `/practices/practice-1/clients/client-1${hash}`);
		});

		it('is updated from the Visit, and says so', async () => {
			await setup((path, init) => jsonResponse(init?.method === 'PUT' ? readyDraft : changed));
			await expect.element(page.getByRole('link', { name: 'Open Visits' })).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#visits');
			await expect
				.element(page.getByRole('link', { name: 'Open Birth outcome' }))
				.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#birth-outcome');

			await page.getByRole('button', { name: 'Update line 1 from the Visit' }).click();

			await expect.element(page.getByText('Line 1 updated from the Visit.')).toHaveFocus();
			await expect.element(page.getByRole('button', { name: 'Update line 1 from the Visit' })).not.toBeInTheDocument();
			expect(apiFetchWithSession.mock.calls.some(([path, init]) => String(path).endsWith('/lines/line-1/from-visit') && init?.method === 'PUT')).toBe(true);
		});

		it('says why it cannot be', async () => {
			await setup((path, init) =>
				init?.method === 'PUT' ? jsonResponse({ code: 'FAILED_PRECONDITION', message: 'Another Payer covers this Visit now' }, 409) : jsonResponse(changed)
			);

			await page.getByRole('button', { name: 'Update line 1 from the Visit' }).click();

			await expect.element(page.getByText('Another Payer covers this Visit now')).toHaveFocus();
		});
	});

	it('sends the Claim and then shows it waiting', async () => {
		const sending = { ...readyDraft, status: 'frozen', submission: { status: 'sending', requestedAt: '2027-03-20T16:00:00Z', canSendAgain: false } };
		await setup((path, init) => jsonResponse(init?.method === 'POST' ? sending : readyDraft));

		await page.getByRole('button', { name: 'Send this Claim' }).click();

		await expect.element(page.getByText('Sending. This can take a few minutes.')).toBeVisible();
		const post = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'POST');
		expect(String(post?.[0])).toMatch(/\/claims\/claim-1\/send$/);
		expect(sentJson(post?.[1])).toEqual({ coverageConfirmedElsewhere: false, paymentTrackedElsewhere: false });
	});

	it('offers no send while something stops the Claim (#3712)', async () => {
		await answering(draft);

		await expect.element(page.getByRole('heading', { name: 'What stops this Claim' })).toBeVisible();
		expect(send().elements()).toHaveLength(0);
		expect(page.getByText('A sent Claim cannot be changed.').elements()).toHaveLength(0);
	});

	it('offers no statement to check while something else stops the Claim', async () => {
		await answering({ ...unanswered, problems: [...unanswered.problems, ...withoutRemittance.problems, ...draft.problems] });

		await expect.element(page.getByRole('heading', { name: 'What stops this Claim' })).toBeVisible();
		expect(page.getByRole('checkbox').elements()).toHaveLength(0);
	});

	it('offers the send before anybody has checked eligibility, which the send does', async () => {
		await answering({ ...unanswered, problems: [{ ...unanswered.problems[0], text: 'Check this Client\'s eligibility', overridable: false }] });

		await expect.element(send()).toBeVisible();
	});

	it('still asks why a stopped Claim is late, for one that is mailed', async () => {
		await answering({ ...lateDraft, problems: draft.problems });

		await expect.element(radio('Your Medicaid enrollment was approved or changed late')).toBeInTheDocument();
		expect(send().elements()).toHaveLength(0);
	});

	it('offers the override only after a check did not answer, and sends it checked', async () => {
		let isSent = false;
		await setup((path, init) => {
			if (init?.method === 'POST') {
				isSent = true;
				return jsonResponse({ ...notSent, submission: { ...notSent.submission, status: 'sending' } });
			}
			return jsonResponse(isSent ? readyDraft : unanswered);
		});

		await expect.element(page.getByText('The eligibility check did not answer, so coverage could not be confirmed.')).toBeVisible();
		await page.getByRole('checkbox', { name: "I confirmed this Client's coverage another way" }).click();
		await page.getByRole('button', { name: 'Send this Claim' }).click();

		const post = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'POST');
		expect(sentJson(post?.[1])).toEqual({ coverageConfirmedElsewhere: true, paymentTrackedElsewhere: false });
	});

	it('names the missing remittance enrollment and sends with the statement checked', async () => {
		pageState.data = { ...pageState.data, session: practiceSession(['owner']).session };
		await setup((path, init) => jsonResponse(init?.method === 'POST' ? notSent : withoutRemittance));

		await expect.element(page.getByText(/no live remittance enrollment with HIP/)).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Open payer enrollment' })).toBeVisible();
		expect(page.getByText(/eligibility check did not answer/).elements()).toHaveLength(0);
		await page.getByRole('checkbox', { name: 'I will track this payment outside DoulaCloud' }).click();
		await page.getByRole('button', { name: 'Send this Claim' }).click();

		const post = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'POST');
		expect(sentJson(post?.[1])).toEqual({ coverageConfirmedElsewhere: false, paymentTrackedElsewhere: true });
	});

	it('shows the refusal and the Problems when the send is refused', async () => {
		await setup((path, init) =>
			init?.method === 'POST'
				? jsonResponse({ code: 'FAILED_PRECONDITION', message: 'This Claim cannot be sent yet: Not covered' }, 409)
				: jsonResponse(readyDraft)
		);

		await page.getByRole('button', { name: 'Send this Claim' }).click();

		await expect.element(page.getByText('This Claim cannot be sent yet: Not covered')).toBeVisible();
	});

	it('shows a refused filing as Not sent, with each reason, the deadline and who confirmed coverage', async () => {
		await setup(() => jsonResponse(notSent));

		await expect.element(page.getByText('Not sent. The clearinghouse refused this Claim before the payer saw it.')).toBeVisible();
		await expect.element(page.getByRole('list', { name: 'Why it was not sent' })).toBeVisible();
		await expect.element(page.getByText('The billing provider address needs a nine-digit ZIP code')).toBeVisible();
		await expect.element(page.getByText(`${longDoula} confirmed this Client's coverage another way.`)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send again' })).not.toBeInTheDocument();
	});

	it('shows a Claim that is filed, and offers Send again for one that never got through', async () => {
		await setup(() => jsonResponse({ ...notSent, submission: { ...notSent.submission, status: 'sent' } }));
		await expect.element(page.getByText('Sent.', { exact: true })).toBeVisible();
	});

	it('sends again a Claim that could not be sent', async () => {
		await setup((path, init) => jsonResponse(init?.method === 'POST' ? notSent : sendFailed));

		await expect.element(page.getByText('Nothing was filed.')).toBeVisible();
		await page.getByRole('button', { name: 'Send again' }).click();

		await expect.element(page.getByText('Not sent. The clearinghouse refused this Claim before the payer saw it.')).toBeVisible();
	});

	describe('a Claim past the filing window (#3864)', () => {
		it('asks why with nothing chosen, and sends nothing until a reason and its date are given', async () => {
			await answering(lateDraft);
			await expect.element(page.getByText('90 days ended: May 30, 2027')).toBeVisible();
			for (const choice of page.getByRole('radio').all()) await expect.element(choice).not.toBeChecked();

			await send().click();
			await expect.element(page.getByText('Choose why this Claim is late')).toBeVisible();

			await page.getByRole('radio', { name: "The Client's eligibility was decided late or backdated" }).click();
			await send().click();
			await expect.element(page.getByText('Enter this date')).toBeVisible();

			const date = page.getByRole('group', { name: 'Date of the eligibility notice' });
			await date.getByLabelText('Month').fill('5');
			await send().click();
			expect(posted()).toBeUndefined();

			await date.getByLabelText('Day').fill('20');
			await date.getByLabelText('Year').fill('2027');
			await send().click();
			await expect.element(page.getByText('Not sent.', { exact: false }).first()).toBeVisible();
			expect(sentJson(posted()?.[1])).toEqual({
				coverageConfirmedElsewhere: false,
				paymentTrackedElsewhere: false,
				delayReason: '8',
				delayEndedOn: '2027-05-20'
			});
		});

		it("asks no date for a denial, which has the payer's own", async () => {
			await answering(lateDraft);
			await expect.element(page.getByText('Send within 60 days of Jun 1, 2027')).toBeVisible();
			await page.getByRole('radio', { name: 'The payer denied or returned this Claim, and you fixed it' }).click();
			await send().click();
			await expect.poll(() => posted()).toBeDefined();
			expect(sentJson(posted()?.[1])).toEqual({ coverageConfirmedElsewhere: false, paymentTrackedElsewhere: false, delayReason: '9' });
		});

		it('says it cannot be sent, and offers no send, when none of them fits', async () => {
			await answering(lateDraft);
			await page.getByRole('radio', { name: 'None of these' }).click();
			await expect.element(page.getByText("Can't be sent: no delay reason fits")).toBeVisible();
			await expect.element(send()).not.toBeInTheDocument();
		});

		it('asks again before a Claim that failed goes again, and offers nothing where the payer has no rule', async () => {
			await answering({ ...sendFailed, late: { ...lateDraft.late, reasons: [] } });
			await expect.element(page.getByText("Can't be sent: no delay reason fits")).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Send again' })).not.toBeInTheDocument();
		});

		it('gives what to mail for a reason that goes on paper, and records the day it was mailed', async () => {
			await setup((_path, init) => jsonResponse(init?.method === 'POST' ? mailed : { ...lateDraft, problems: [...unanswered.problems, ...withoutRemittance.problems] }));
			await page.getByRole('radio', { name: 'A court case' }).click();

			await expect.element(send()).not.toBeInTheDocument();
			await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();
			await expect.element(page.getByText('eMedNY Delay Reason Code Form, box 2 only')).toBeVisible();
			await expect.element(page.getByText('PCN-1')).toBeVisible();
			await expect.element(page.getByText('Within 30 days of the day the case let you send the Claim', { exact: true })).toBeVisible();
			await expect.element(page.getByRole('link', { name: /^Open the eMedNY Delay Reason Code Form/ })).toBeVisible();

			const record = page.getByRole('button', { name: 'Record the mailing' });
			await record.click();
			await expect.element(page.getByText('Enter the day you mailed it')).toBeVisible();
			await page.getByLabelText('Day you mailed it').fill('2027-06-09');
			await record.click();
			await expect.element(page.getByText('Enter this date')).toBeVisible();
			expect(posted()).toBeUndefined();

			const ended = page.getByRole('group', { name: 'Day the case let you send the Claim' });
			await ended.getByLabelText('Month').fill('5');
			await ended.getByLabelText('Day').fill('20');
			await ended.getByLabelText('Year').fill('2027');
			await record.click();

			await expect.element(page.getByRole('heading', { name: 'Mailed to the payer' })).toBeVisible();
			await expect.element(page.getByText(`${longDoula}, Jun 12, 2027`)).toBeVisible();
			expect(posted()?.[0]).toMatch(/\/claims\/claim-1\/mailed$/);
			expect(sentJson(posted()?.[1])).toEqual({ delayReason: '2', delayEndedOn: '2027-05-20', mailedOn: '2027-06-09' });
		});

		it('asks a Claim past two years for its cause and that date, and sends both', async () => {
			await setup((_path, init) => jsonResponse(init?.method === 'POST' ? withPayer : pastTwoYears));
			await send().click();
			await expect.element(page.getByText('Choose what caused the delay')).toBeVisible();

			await page.getByRole('radio', { name: 'An error by the state' }).click();
			await page.getByRole('radio', { name: 'You did not know the Client had Medicaid' }).click();
			await send().click();
			await expect.element(page.getByText('Enter this date')).toBeVisible();
			expect(posted()).toBeUndefined();

			const on = page.getByRole('group', { name: "Day Medicaid's system was corrected" });
			await on.getByLabelText('Month').fill('2');
			await on.getByLabelText('Day').fill('1');
			await on.getByLabelText('Year').fill('2029');
			await send().click();

			await vi.waitFor(() => expect(sentJson(posted()?.[1])).toMatchObject({ delayReason: '1', delayEndedOn: '2029-02-01', reviewCause: 'state_error' }));
		});

		it('counts a mailed Claim past two years from its cause', async () => {
			await answering(pastTwoYears);
			await page.getByRole('radio', { name: 'A court case' }).click();
			await expect.element(page.getByText('Within 60 days of the date of the cause')).toBeVisible();
			await page.getByRole('radio', { name: 'A court order to pay' }).click();
			await expect.element(page.getByText('Within 60 days of the date of the court order')).toBeVisible();
			const on = page.getByRole('group', { name: 'Date of the court order' });
			await on.getByLabelText('Month').fill('2');
			await on.getByLabelText('Day').fill('1');
			await on.getByLabelText('Year').fill('2029');
			await expect.element(page.getByText('By Apr 2, 2029')).toBeVisible();
		});

		it("gives the payer's number for the Claim withdrawn, or where it is, and the one a correction replaces", async () => {
			await answering({ ...sendFailed, late: { ...lateDraft.late, paper: { ...lateDraft.late!.paper!, correctsNumber: '2706098765432109' } } });
			await page.getByRole('radio', { name: 'An audit told you to withdraw a Claim and send a new one' }).click();
			await expect.element(page.getByText('2707012345678901')).toBeVisible();
			await expect.element(page.getByText('X in box A, then 2706098765432109')).toBeVisible();

			await page.getByRole('radio', { name: 'You withdrew a Claim that had the wrong member ID or NPI' }).click();
			await expect.element(page.getByText("On the payer's remittance")).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Send again' })).not.toBeInTheDocument();
		});

		it('shows the reason a sent Claim went with', async () => {
			await answering({ ...notSent, submission: { ...notSent.submission, delayReason: 'Your Medicaid enrollment was approved or changed late' } });
			await expect.element(page.getByText('Reason it was late: Your Medicaid enrollment was approved or changed late')).toBeVisible();
		});
	});

	it('shows the refusal when the attestation is not hers to give', async () => {
		await setup((path, init) =>
			init?.method === 'PUT'
				? jsonResponse({ code: 'PERMISSION_DENIED', message: 'Only the Doula who rendered this care can attest to it' }, 403)
				: jsonResponse(draft)
		);

		await page.getByRole('button', { name: 'Attest attendance' }).click();

		await expect.element(page.getByText('Only the Doula who rendered this care can attest to it')).toBeVisible();
	});
});

const deleteButton = () => page.getByRole('button', { name: 'Delete this draft' });

describe('Deleting a first draft (#4101)', () => {
	it('asks first, then goes back to the Engagement', async () => {
		goto.mockClear();
		await setup((path, init) => (init?.method === 'DELETE' ? new Response(undefined, { status: 204 }) : jsonResponse(readyDraft)));

		await deleteButton().click();
		await expect.element(page.getByText('Nothing was sent. Its Visits can go on another Claim or a Superbill.')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
		await deleteButton().click();

		await expect.poll(() => goto.mock.calls).toEqual([['/practices/practice-1/engagements/engagement-1']]);
	});

	it('says why it was refused, and gives focus back on Cancel', async () => {
		await setup((path, init) =>
			init?.method === 'DELETE' ? jsonResponse({ message: 'You can only bill your own Visits' }, 403) : jsonResponse(readyDraft)
		);

		await deleteButton().click();
		await deleteButton().click();
		await expect.element(page.getByText('You can only bill your own Visits')).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(deleteButton()).toHaveFocus();
	});

	it.each([
		['a sent Claim', notSent],
		['a correction', correctionDraft]
	])('is not offered on %s', async (_name, claim) => {
		await setup(() => jsonResponse(claim));

		await expect.element(page.getByRole('region', { name: 'Line 1, Mar 1, 2027' })).toBeVisible();
		await expect.element(deleteButton()).not.toBeInTheDocument();
	});
});

describe('A Claim for a Doula who has left (#4066)', () => {
	it('says why the birth cannot be billed, and offers no one else the attestation', async () => {
		await setup(() => jsonResponse(departedBirth));

		await expect.element(page.getByText(/is no longer on Staff and did not attest/)).toBeVisible();
		await expect.element(page.getByRole('button', { name: /Attest/ })).not.toBeInTheDocument();
	});

	it('does not send anyone to a Staff account that is gone', async () => {
		const named = { ...correctionDraft.correction, namedField: 'rendering' };
		await setup(() => jsonResponse({ ...correctionDraft, correction: named, lines: departedBirth.lines }));

		await expect.element(page.getByText('The payer named this.')).toBeVisible();
		await expect.element(page.getByText(/Staff account/)).not.toBeInTheDocument();
	});
});
