import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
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
import { seedPortalClient } from './portalClient';
import { openSection } from './recordSection';
import {
	enrollmentIdsOf,
	enrollmentTaskIdOf,
	seedClaimsBillingFacts,
	seedKeptVisit,
	simulatedEpochSeconds
} from './stack';
import { WCAG_TAGS } from './wcag';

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

const MAX_TABS = 150;
const PAYER = 'New York Medicaid';

async function tabTo(page: Page, target: Locator, description: string): Promise<void> {
	await target.waitFor({ state: 'visible' });
	for (let pressed = 1; pressed <= MAX_TABS; pressed += 1) {
		await page.keyboard.press('Tab');
		if (await target.evaluate((element) => element === document.activeElement)) return;
	}
	throw new Error(`${description} is not reachable by keyboard in ${MAX_TABS} Tab presses`);
}

async function press(page: Page, target: Locator, description: string) {
	await tabTo(page, target, description);
	await page.keyboard.press('Enter');
}

async function typeInto(page: Page, target: Locator, text: string, description: string) {
	await tabTo(page, target, description);
	await page.keyboard.type(text);
}

async function choose(page: Page, target: Locator, text: string, description: string) {
	await tabTo(page, target, description);
	await page.keyboard.type(text);
	await expect(target.locator('option:checked')).toHaveText(text);
}

async function pick(page: Page, target: Locator, description: string) {
	await tabTo(page, target, description);
	await page.keyboard.press('Space');
	await expect(target).toBeChecked();
}

async function scan(page: Page, url: string, h1: string | RegExp) {
	await page.goto(url);
	await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
	await expect(page.locator('[role="status"][aria-busy="true"]')).toHaveCount(0);
	await expect(page.locator('[data-load-error]')).toHaveCount(0);
	for (const width of [1280, 320]) {
		await page.setViewportSize({ width, height: 900 });
		const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
		expect(
			violations.map((v) => `${v.id} (${v.impact}) on ${v.nodes.length}: ${v.nodes[0]?.target.join(' ')} -- ${v.help}`),
			`accessibility violations on ${url} at ${width}px`
		).toEqual([]);
	}
	await page.setViewportSize({ width: 1280, height: 720 });
}

test('an Owner is paid by New York Medicaid, from the agreement to the 835', async ({ page, context, request }) => {
	test.setTimeout(300_000);
	const seeded = await seedPortalClient(request, 'Riverside Doulas');
	const { practiceId, staffId, clientId, engagementId, staffHeaders } = seeded;
	seedClaimsBillingFacts(practiceId, staffId, clientId);
	const visitDay = seedKeptVisit(engagementId, staffId, 3, 45);
	const [year, month, day] = visitDay.split('-').map(Number);
	const coversFrom = new Date(Date.UTC(year, month - 1, day - 20));

	await enterPractice(context, page, staffHeaders, practiceId);

	// The agreement and the signing consent, in one act.
	await page.goto(`/practices/${practiceId}/settings/billing-setup`);
	await press(page, page.getByRole('button', { name: 'Accept and give consent' }), 'Accept and give consent');
	await expect(page.getByText(/^Accepted by /)).toBeVisible();

	// The Payer enrollment, one row for each of the four transaction types.
	await choose(page, page.getByLabel('Payer to enroll with'), PAYER, 'the payer choice');
	await press(page, page.getByRole('button', { name: 'Start enrollment' }), 'Start enrollment');
	await expect(page.getByRole('heading', { level: 3, name: PAYER })).toBeVisible();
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
								FormDownloadURL: 'https://example.com/form.pdf',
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
	await choose(page, page.getByLabel('State'), 'New York', 'the State choice');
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
	const [filed] = await clearinghouseCalls<SubmittedClaim & { Lines: { ControlNumber: string }[] }>(request, 'SubmitClaim');
	expect(filed.PayerID).toBe('MCDNY');
	expect(filed.MemberID).toBe('AB12345C');
	await page.reload();
	await expect(page.getByText('Sent.')).toBeVisible();

	// The payer accepts it (277CA), then pays it (835).
	await scriptClearinghouse(request, 'RetrieveClaimAcknowledgment', {
		PatientControlNumber: filed.PatientControlNumber,
		PayerClaimNumber: 'ICN-E2E-1',
		Statuses: [{ CategoryCode: 'A2', StatusCode: '20', Message: 'Accepted for processing' }]
	});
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
				PaidCents: filed.TotalChargeCents,
				Lines: [{ ControlNumber: filed.Lines[0].ControlNumber, PaidCents: filed.TotalChargeCents }]
			}
		]
	});
	await deliverClearinghouseEvent(request, transactionEvent('835-e2e-1', 'transaction.x12.835'));
	await scan(page, claimUrl, /Claim/);
	await expect(page.getByRole('heading', { level: 2, name: 'Paid', exact: true })).toBeVisible();

	// The money views.
	const paid = `$${(filed.TotalChargeCents / 100).toFixed(2)}`;
	await scan(page, `/practices/${practiceId}/claim-payments`, 'Payer payments');
	await expect(page.getByRole('heading', { name: /MEDICAID NY/ })).toBeVisible();
	await expect(page.getByText(paid).first()).toBeVisible();
	await page.goto(`/practices/${practiceId}/invoices`);
	const byPayers = page.getByRole('region', { name: 'Paid by payers' });
	await expect(byPayers).toBeVisible();
	await expect(byPayers).toContainText('MEDICAID NY');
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
	expect(submitted[1].Resubmission?.Void).toBe(true);
});
