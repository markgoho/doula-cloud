import { dayParts } from '../src/lib/dayParts';
import { defined } from '../src/testing/defined';
import { expect, test, type Page } from '@playwright/test';
import { enterPractice } from './auth';
import {
	clearinghouseCalls,
	deliverClearinghouseEvent,
	enrollmentEvent,
	fileWaitingClaims,
	scriptClearinghouse,
	transactionEvent,
	type SubmittedClaim
} from './clearinghouse';
import { choose, pick, press, scan, scanHere, scanSettled, typeInto } from './keyboardWalk';
import { signInEnrolled } from './mfa';
import { seedPortalClient } from './portalClient';
import { openSection } from './recordSection';
import {
	enrollmentIdsOf,
	enrollmentTaskIdOf,
	seedClaimsBillingFacts,
	seedKeptVisit,
	simulatedEpochSeconds
} from './stack';

/**
 * The Owner's whole path to being paid by New York Medicaid (#3477, spec
 * #3461), walked through the screens with the fake clearinghouse: the
 * agreement accepted, the Payer enrollment started and gone live, the Payer
 * recorded and confirmed, a Claim drafted and sent, the payer's acceptance
 * (277CA) and payment (835) arriving by webhook, and the payment shown in
 * the money views.
 *
 * Every press and every typed character goes through the keyboard, the way
 * keyboard.e2e.ts walks (#447): the agreement, the Payer enrollment, the
 * Payer panel, the Claims section, and sending the Claim. The three screens
 * the axe inventory could not reach until the clearinghouse could be
 * scripted (the enrollment task, the Claim, Payer payments) are scanned
 * here, at the width of a desktop and at 320px, in the state the walk
 * leaves them in (axeInventory.ts, SCANNED_ELSEWHERE).
 *
 * It scripts the BFF's one clearinghouse Fake, so it runs in the clock
 * project, alone (clockProject.ts).
 */

/**
#3493: a To day before the From day, typed and sent by keyboard on Payer payments.
*/
async function refusePaidPeriod(page: Page) {
	const refusal = 'Choose a To day that is the same as the From day or later.';
	const from = page.getByLabel('From', { exact: true });
	const to = page.getByLabel('To', { exact: true });
	const link = page.getByRole('link', { name: refusal });

	await typeInto(page, from, '03312027', 'the From day');
	await typeInto(page, to, '03012027', 'the To day');
	await press(page, page.getByRole('button', { name: 'Apply' }), 'Apply');

	await expect(page.locator('div.summary')).toBeFocused();
	await expect(page).toHaveTitle(/^Error: /);
	await expect(from).toHaveValue('2027-03-31');
	await expect(to).toHaveValue('2027-03-01');
	await scanHere(page, 'Payer payments, with days that are not a range');

	await press(page, link, 'the summary link');
	await expect(to).toBeFocused();
	await expect(link).toBeVisible();
	await expect(from).toHaveValue('2027-03-31');
	await expect(to).toHaveValue('2027-03-01');
	await page.keyboard.type('04012027');
	await press(page, page.getByRole('button', { name: 'Apply' }), 'Apply');
	await expect(page).toHaveURL(/\?from=2027-03-31&to=2027-04-01$/);
	await expect(link).toHaveCount(0);

	await page.goto(page.url().replace('to=2027-04-01', 'to=2027-03-01'));
	await expect(page.locator('div.summary')).toBeFocused();
	await expect(to).toHaveValue('2027-03-01');
	await scanSettled(page, 'Payer payments, at an address whose days are not a range');
}

const PAYER = 'New York Medicaid';
const RATE_CENTS = 8437;

test('an Owner is paid by New York Medicaid, from the agreement to the 835', async ({ page, context, request }) => {
	test.setTimeout(300_000);
	const seeded = await seedPortalClient(request, 'Riverside Doulas');
	const { practiceId, staffId, clientId, engagementId } = seeded;
	// #3717: the Practice's first eligibility check or Claim requires TOTP
	// for every Staff member, so the Owner who sends them has one.
	const owner = await signInEnrolled(request, seeded.staffIdToken, seeded.staffLocalId);
	seedClaimsBillingFacts(practiceId, staffId, clientId);
	const visitDay = seedKeptVisit(engagementId, staffId, 3, 45);
	const [year, month, day] = dayParts(visitDay);
	const coversFrom = new Date(Date.UTC(year, month - 1, day - 20));

	await enterPractice(context, page, owner, practiceId);

	// The agreement and the signing consent, in one act.
	await page.goto(`/practices/${practiceId}/settings/billing-setup`);
	await press(page, page.getByRole('button', { name: 'Accept and give consent' }), 'Accept and give consent');
	await expect(page.getByText(/^Accepted by /)).toBeVisible();

	// The Payer enrollment, one row for each of the four transaction types.
	await choose(page, page.getByRole('group', { name: 'Payer to enroll with', exact: true }), PAYER, 'the payer choice');
	await press(page, page.getByRole('button', { name: 'Start enrollment' }), 'Start enrollment');
	await expect(page.getByRole('heading', { level: 4, name: PAYER })).toBeVisible();
	await expect(page.getByText(/^Sent to the clearinghouse/)).toHaveCount(4);
	const enrollmentIds = enrollmentIdsOf(practiceId);
	expect(enrollmentIds).toHaveLength(4);

	// The clearinghouse takes them live, one event for each; the first still
	// waits on a signed form.
	for (const [index, id] of enrollmentIds.entries()) {
		await scriptClearinghouse(request, 'RetrieveEnrollment', {
			ID: id,
			Status: 'live',
			Tasks:
				index === 0
					? [
							{
								ID: 'task_e2e_signed_form',
								ResponsibleParty: 'provider',
								Instructions: 'Sign the form and send it back.',
								Fields: [{ Key: 'signed_form', Type: 'document' }],
								Links: [{ Label: 'Enrollment Form', URL: 'https://example.com/form.pdf' }],
								RequestedDocument: 'Signed enrollment form'
							}
						]
					: []
		});
		await deliverClearinghouseEvent(request, enrollmentEvent(id));
	}
	await page.reload();
	await expect(page.getByText(/^Live\b/).first()).toBeVisible();
	await scan(page, `/practices/${practiceId}/enrollment-tasks/${enrollmentTaskIdOf(practiceId)}`, /New York Medicaid/);

	// Who pays, recorded on the Engagement and confirmed by an eligibility check.
	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);
	await openSection(page, 'Payer');
	await press(page, page.getByRole('button', { name: 'Record who pays' }), 'Record who pays');
	await pick(page, page.getByRole('radio', { name: 'Medicaid', exact: true }), 'the Medicaid radio');
	await choose(page, page.getByRole('group', { name: 'State', exact: true }), 'New York', 'the State choice');
	await typeInto(page, page.getByLabel('Member ID'), 'AB12345C', 'the Member ID');
	await pick(page, page.getByRole('radio', { name: 'Female' }), 'the sex radio');
	const from = page.getByRole('group', { name: 'Covers from' });
	await typeInto(page, from.getByLabel('Month'), String(coversFrom.getUTCMonth() + 1), 'the month');
	await typeInto(page, from.getByLabel('Day'), String(coversFrom.getUTCDate()), 'the day');
	await typeInto(page, from.getByLabel('Year'), String(coversFrom.getUTCFullYear()), 'the year');
	await press(page, page.getByRole('button', { name: 'Record who pays' }).last(), 'Record who pays, submit');
	await expect(page.getByText('Not confirmed').or(page.getByText(/^Confirmed /))).toBeVisible();
	if (await page.getByText('Not confirmed').isVisible()) {
		await press(page, page.getByRole('button', { name: 'Check eligibility' }), 'Check eligibility');
	}
	await expect(page.getByText(/^Confirmed /)).toBeVisible();

	// A Claim for the Visit, drafted and sent.
	await openSection(page, 'Claims');
	await press(page, page.getByRole('button', { name: 'Start a Claim' }), 'Start a Claim');
	await pick(page, page.getByRole('checkbox', { name: /45 minutes/ }), 'the Visit');
	await press(page, page.getByRole('button', { name: 'Draft the Claim' }), 'Draft the Claim');
	await expect(page).toHaveURL(new RegExp(`/engagements/${engagementId}/claims/[0-9a-f-]+$`));
	const claimUrl = page.url();
	await expect(page.getByRole('button', { name: 'Send this Claim' })).toBeVisible();
	await scan(page, claimUrl, /Claim/);
	await press(page, page.getByRole('button', { name: 'Send this Claim' }), 'Send this Claim');
	await expect(page.getByText('Sending. This can take a few minutes.')).toBeVisible();

	await fileWaitingClaims(request);
	const calls = await clearinghouseCalls<SubmittedClaim & { Lines: { ControlNumber: string }[] }>(request, 'SubmitClaim');
	const filed = defined(calls[0]);
	expect(filed.PayerID).toBe('MCDNY');
	expect(filed.MemberID).toBe('AB12345C');
	expect(filed.TotalChargeCents).toBe(12_000);
	await page.reload();
	await expect(page.getByText('Sent.')).toBeVisible();

	// The payer accepts it (277CA), then pays it (835).
	await scriptClearinghouse(request, 'RetrieveClaimAcknowledgment', [{
		PatientControlNumber: filed.PatientControlNumber,
		PayerClaimNumber: 'ICN-E2E-1',
		Statuses: [{ CategoryCode: 'A2', StatusCode: '20', Message: 'Accepted for processing' }]
	}]);
	await deliverClearinghouseEvent(request, transactionEvent('277-e2e-1', 'transaction.x12.277'));
	await scriptClearinghouse(request, 'RetrieveRemittance', {
		TraceNumber: 'TRN-E2E-1',
		PayerName: 'MEDICAID NY',
		PaidOn: new Date(simulatedEpochSeconds() * 1000).toISOString().slice(0, 10),
		Claims: [
			{
				PatientControlNumber: filed.PatientControlNumber,
				PayerClaimNumber: 'ICN-E2E-1',
				StatusCode: '1',
				PaidCents: RATE_CENTS,
				Adjustments: [{ GroupCode: 'CO', ReasonCode: '45', AmountCents: filed.TotalChargeCents - RATE_CENTS }],
				Lines: [{ ControlNumber: defined(filed.Lines[0]).ControlNumber, PaidCents: RATE_CENTS }]
			}
		]
	});
	await deliverClearinghouseEvent(request, transactionEvent('835-e2e-1', 'transaction.x12.835'));
	await scan(page, claimUrl, /Claim/);
	await expect(page.getByRole('heading', { level: 2, name: 'Paid', exact: true })).toBeVisible();

	// The money views.
	const paid = `$${(RATE_CENTS / 100).toFixed(2)}`;
	await scan(page, `/practices/${practiceId}/claim-payments`, 'Payer payments');
	await expect(page.getByRole('heading', { name: /New York Medicaid/ })).toBeVisible();
	await expect(page.getByText(paid).first()).toBeVisible();
	await refusePaidPeriod(page);
	await page.goto(`/practices/${practiceId}/invoices`);
	const byPayers = page.getByRole('region', { name: 'Paid by payers' });
	await expect(byPayers).toBeVisible();
	await expect(byPayers).toContainText('New York Medicaid');
	await expect(byPayers).toContainText(paid);

	// Withdrawing the Claim: the form opens, is filled and is sent by keyboard,
	// and the withdrawal goes out as a void.
	await page.goto(claimUrl);
	await press(page, page.getByText('Withdraw this Claim', { exact: true }), 'Withdraw this Claim');
	await typeInto(page, page.getByLabel('Why are you withdrawing it?'), 'Billed the wrong Visit', 'the reason');
	await press(page, page.getByRole('button', { name: 'Withdraw the Claim' }), 'Withdraw the Claim');
	await expect(page.getByText('The Claim is on its way to the clearinghouse.')).toBeVisible();
	await scan(page, claimUrl, /Claim/);
	await fileWaitingClaims(request);
	const submitted = await clearinghouseCalls<SubmittedClaim & { Resubmission?: { Void: boolean } }>(request, 'SubmitClaim');
	expect(submitted).toHaveLength(2);
	expect(defined(submitted[1]).Resubmission?.Void).toBe(true);
});
