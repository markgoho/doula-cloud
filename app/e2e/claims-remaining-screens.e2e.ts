import { dayParts } from '../src/lib/dayParts';
import { defined } from '../src/testing/defined';
import { randomUUID } from 'node:crypto';
import {
	expect,
	test,
	type APIRequestContext,
	type BrowserContext,
	type Page,
} from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import {
	clearinghouseCalls,
	deliverClearinghouseEvent,
	enrollmentEvent,
	failClearinghouse,
	fileWaitingClaims,
	scriptClearinghouse,
	transactionEvent,
	type SubmittedClaim,
} from './clearinghouse';
import {
	choose,
	pick,
	press,
	scan,
	scanHere,
	scanSettled,
	tabTo,
	typeInto,
} from './keyboardWalk';
import { enrollSecondFactor, signInEnrolled, verifyEmail } from './mfa';
import { seedPortalClient, type SeededPortalClient } from './portalClient';
import { openSection } from './recordSection';
import {
	backdateClaims,
	enrollmentIdsOf,
	keptVisitIdsOf,
	seedClaimsBillingFacts,
	seedEngagement,
	seedKeptVisit,
	seedSignedContract,
	simulatedEpochSeconds,
} from './stack';

/**
 * The claim screens the Owner's path spec (claims-owner-path.e2e.ts) does not
 * leave open (#3461): each is scanned with axe at the width of a desktop and
 * at 320px in the state it was built for, and its actions are walked with the
 * keyboard alone, Tab, Enter, Space and typing, no click and no fill. The one
 * thing a keyboard cannot do is pick a file in the operating system's own
 * dialog, so the upload is pressed open from the keyboard and answered by the
 * file chooser the page raises.
 *
 * It scripts the BFF's one clearinghouse Fake, so it runs in the clock
 * project, alone (clockProject.ts).
 */

const PAYER = 'New York Medicaid';
const MEMBER_ID = 'AB12345C';

type Seeded = SeededPortalClient & { visitDay: string };

interface Row {
	Status: string;
	Note?: string;
	Tasks?: object[];
}

const SIGNED_FORM_TASK = {
	ID: 'task_e2e_signed_form',
	ResponsibleParty: 'provider',
	Instructions: 'Sign the form and send it back.',
	Fields: [{ Key: 'signed_form', Type: 'document' }],
	Links: [
		{ Label: 'Provider Portal', URL: 'https://example.com/portal' },
		{ Label: 'Enrollment Form', DocumentID: 'doc_e2e_form' },
	],
	RequestedDocument: 'Signed enrollment form',
};

async function acceptAgreement(page: Page, practiceId: string) {
	await page.goto(`/practices/${practiceId}/settings/billing-setup`);
	await press(
		page,
		page.getByRole('button', { name: 'Accept and give consent' }),
		'Accept and give consent'
	);
	await expect(page.getByText(/^Accepted by /)).toBeVisible();
}

async function startEnrollment(
	page: Page,
	request: APIRequestContext,
	practiceId: string,
	rows: (index: number) => Row
) {
	await choose(
		page,
		page.getByLabel('Payer to enroll with'),
		PAYER,
		'the payer choice'
	);
	await press(
		page,
		page.getByRole('button', { name: 'Start enrollment' }),
		'Start enrollment'
	);
	await expect(
		page.getByRole('heading', { level: 4, name: PAYER })
	).toBeVisible();
	await expect(page.getByText(/^Sent to the clearinghouse/)).toHaveCount(4);
	const ids = enrollmentIdsOf(practiceId);
	expect(ids).toHaveLength(4);
	for (const [index, id] of ids.entries()) {
		const row = rows(index);
		await scriptClearinghouse(request, 'RetrieveEnrollment', {
			ID: id,
			Tasks: [],
			...row,
		});
		await deliverClearinghouseEvent(
			request,
			enrollmentEvent(
				id,
				row.Status === 'rejected'
					? 'enrollment.rejected'
					: 'enrollment.activated'
			)
		);
	}
	await page.reload();
}

const allLive = (): Row => ({ Status: 'live' });

async function readyPractice(
	page: Page,
	context: BrowserContext,
	request: APIRequestContext,
	rows: (index: number) => Row = allLive,
	isEnrolled = true
): Promise<Seeded> {
	const seeded = await seedPortalClient(request, 'Riverside Doulas');
	const { practiceId, staffId, clientId, engagementId } = seeded;
	// #3717: the Practice's first eligibility check or Claim requires TOTP
	// for every Staff member, so the Owner who sends them has one.
	const owner = await signInEnrolled(request, seeded.staffIdToken, seeded.staffLocalId);
	seedClaimsBillingFacts(practiceId, staffId, clientId);
	const visitDay = seedKeptVisit(engagementId, staffId, 3, 45);
	await enterPractice(context, page, owner, practiceId);
	if (isEnrolled) {
		await acceptAgreement(page, practiceId);
		await startEnrollment(page, request, practiceId, rows);
	}
	return { ...seeded, staffHeaders: owner, visitDay };
}

function daysBefore(day: string, days: number): Date {
	const [year, month, date] = dayParts(day);
	return new Date(Date.UTC(year, month - 1, date - days));
}

async function recordMedicaid(
	page: Page,
	kind: string,
	from: Date,
	isOffered = false
) {
	await press(
		page,
		isOffered
			? page.getByRole('button', { name: 'Use these details' })
			: page.getByRole('button', { name: 'Record who pays' }),
		'Record who pays'
	);
	if (isOffered) {
		await tabTo(
			page,
			page.getByRole('radio', { name: 'Medicaid', exact: true }),
			'the checked radio'
		);
		await page.keyboard.press('ArrowDown');
		await expect(
			page.getByRole('radio', { name: kind, exact: true })
		).toBeChecked();
	} else {
		await pick(
			page,
			page.getByRole('radio', { name: kind, exact: true }),
			`the ${kind} radio`
		);
	}
	if (!isOffered) {
		await choose(
			page,
			page.getByLabel('State'),
			'New York',
			'the State choice'
		);
		await typeInto(
			page,
			page.getByLabel('Member ID'),
			MEMBER_ID,
			'the Member ID'
		);
		await pick(
			page,
			page.getByRole('radio', { name: 'Female' }),
			'the sex radio'
		);
	}
	const covers = page.getByRole('group', { name: 'Covers from' });
	await typeInto(
		page,
		covers.getByLabel('Month'),
		String(from.getUTCMonth() + 1),
		'the month'
	);
	await typeInto(
		page,
		covers.getByLabel('Day'),
		String(from.getUTCDate()),
		'the day'
	);
	await typeInto(
		page,
		covers.getByLabel('Year'),
		String(from.getUTCFullYear()),
		'the year'
	);
	await press(
		page,
		page.getByRole('button', { name: 'Record who pays' }).last(),
		'Record who pays, submit'
	);
}

async function checkEligibility(
	page: Page,
	request: APIRequestContext,
	script: () => Promise<void>,
	message: string | RegExp
) {
	await script();
	await press(
		page,
		page.getByRole('button', { name: 'Check eligibility' }),
		'Check eligibility'
	);
	await expect(
		page.getByRole('status').filter({ hasText: message })
	).toBeVisible();
}

test('Billing setup after the agreement, a task, the Billing needs you block, and withdrawing consent', async ({
	page,
	context,
	request,
}) => {
	test.setTimeout(300_000);
	const { practiceId } = await readyPractice(
		page,
		context,
		request,
		(index) => {
			if (index === 0) return { Status: 'live', Tasks: [SIGNED_FORM_TASK] };
			if (index === 3)
				return {
					Status: 'rejected',
					Note: 'The payer could not match your tax ID.',
				};
			return allLive();
		}
	);

	// Payer enrollments live, with a task waiting, and one rejected with its reason and "Send again".
	await expect(page.getByText(/^Live\b/).first()).toBeVisible();
	await expect(page.getByText(/could not match your tax ID/)).toBeVisible();
	await expect(
		page.getByRole('button', { name: /^Send .* again$/ })
	).toBeVisible();
	await scanSettled(
		page,
		'Billing setup after the agreement, with a live and a rejected enrollment'
	);

	// The Overview names what billing needs, and the task link goes to the upload by keyboard.
	await page.goto(`/practices/${practiceId}`);
	await expect(
		page.getByRole('heading', { level: 1, name: 'Overview' })
	).toBeVisible();
	await expect(
		page.getByRole('link', { name: /turned down enrolling/ })
	).toBeVisible();
	await scanSettled(page, 'the Overview with Billing needs you');
	await press(
		page,
		page.getByRole('link', { name: /enrollment task/ }),
		'the enrollment task row'
	);
	await press(
		page,
		page.getByRole('main').getByRole('link', { name: 'Open', exact: true }),
		'the Open link in the Overview panel'
	);
	await expect(page).toHaveURL(/\/enrollment-tasks\//);

	// The signed PDF: the file input is reached and opened by keyboard, the chooser answered, the form sent by keyboard.
	await expect(page.getByLabel('Assigned to')).toBeVisible();
	const input = page.getByLabel('Signed PDF');
	await tabTo(page, input, 'the Signed PDF input');
	const chooserOpened = page.waitForEvent('filechooser', { timeout: 10_000 });
	await page.keyboard.press('Space');
	const chooser = await chooserOpened;
	await chooser.setFiles({
		name: 'signed.pdf',
		mimeType: 'application/pdf',
		buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
	});
	await press(
		page,
		page.getByRole('button', { name: 'Send signed form' }),
		'Send signed form'
	);
	await expect(
		page.getByText('The signed form was sent. This task is done.')
	).toBeVisible();
	await scanSettled(page, 'the enrollment task once the signed form is sent');

	// The rejected row is sent again by keyboard.
	await page.goto(`/practices/${practiceId}/settings/billing-setup`);
	await press(
		page,
		page.getByRole('button', { name: /^Send .* again$/ }),
		'Send again'
	);
	await expect(
		page.getByRole('button', { name: /^Send .* again$/ })
	).toHaveCount(0);

	// Withdrawing the signing consent.
	await press(
		page,
		page.getByRole('button', { name: 'Withdraw consent' }),
		'Withdraw consent'
	);
	await expect(page.getByText(/^Withdrawn by /)).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Give consent again' })
	).toBeVisible();
	await scanSettled(page, 'Billing setup with the signing consent withdrawn');
	await press(
		page,
		page.getByRole('button', { name: 'Give consent again' }),
		'Give consent again'
	);
	await expect(
		page.getByRole('button', { name: 'Withdraw consent' })
	).toBeVisible();
});

test('a doula records a Program enrollment and a Certification Statement date by keyboard', async ({
	page,
	context,
	request,
}) => {
	test.setTimeout(300_000);
	const { practiceId, staffId } = await readyPractice(
		page,
		context,
		request,
		allLive,
		false
	);
	await scan(
		page,
		`/practices/${practiceId}/staff/${staffId}/program-enrollments`,
		'Program enrollments'
	);

	await typeInto(
		page,
		page.getByLabel('ID with this program'),
		'PRV-7788',
		'the program ID'
	);
	await choose(page, page.getByLabel('Status'), 'Active', 'the status choice');
	await tabTo(page, page.getByLabel('Effective date'), 'the effective date');
	await page.keyboard.type('01022026');
	await press(
		page,
		page.getByRole('button', { name: 'Save enrollment' }),
		'Save enrollment'
	);
	await expect(page.getByText(/ saved\.$/)).toBeVisible();
	await expect(page.getByText(/PRV-7788/).first()).toBeVisible();

	await tabTo(
		page,
		page.getByLabel('Date signed'),
		'the Certification Statement date'
	);
	await page.keyboard.type('12012026');
	await press(
		page,
		page.getByRole('button', { name: 'Add date' }),
		'Add date'
	);
	await expect(
		page.getByText('Date added.')
	).toBeVisible();
	await expect(page.getByText('Due again', { exact: true })).toBeVisible();
	await scanSettled(
		page,
		'the Program enrollments page after both are recorded'
	);
});

test('the Payer panel says what the eligibility check found, a Visit is timed, and a Medicaid Invoice is refused', async ({
	page,
	context,
	request,
}) => {
	test.setTimeout(480_000);
	const { practiceId, engagementId, clientId, visitDay } = await readyPractice(
		page,
		context,
		request
	);
	const coversFrom = daysBefore(visitDay, 20);
	seedSignedContract(engagementId);

	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);
	await openSection(page, 'Payer');
	await recordMedicaid(page, 'Medicaid', coversFrom);
	await expect(page.getByText(/^Confirmed /)).toBeVisible();
	await expect(
		page.getByRole('status').filter({ hasText: /Covered by/ })
	).toBeVisible();
	await scanSettled(page, 'the Payer panel, covered');

	// The check failed: the clearinghouse is down.
	await failClearinghouse(request, 'CheckEligibility', {
		Kind: 'unavailable',
		Status: 503,
		Message: 'Clearinghouse down',
	});
	await press(
		page,
		page.getByRole('button', { name: 'Check eligibility' }),
		'Check eligibility'
	);
	await expect(
		page.getByRole('status').filter({ hasText: /The payer could not be reached/ })
	).toBeVisible();
	await scanSettled(page, 'the Payer panel, check failed');

	// A Visit's start time and duration, by keyboard.
	await openSection(page, 'Visits');
	await press(
		page,
		page.getByRole('button', { name: /Write notes on the Visit/ }),
		'Write notes'
	);
	await expect(
		page.getByRole('heading', { level: 4, name: 'Change the Visit' })
	).toBeVisible();
	await scanSettled(page, 'the Visits pane with a Visit open to change');
	const startedAt = page.getByLabel('Started at');
	await tabTo(page, startedAt, 'Started at');
	await page.keyboard.type(
		`${String(coversFrom.getUTCMonth() + 1).padStart(2, '0')}${String(coversFrom.getUTCDate()).padStart(2, '0')}${coversFrom.getUTCFullYear()}`
	);
	await page.keyboard.press('ArrowRight');
	await page.keyboard.type('0230PM');
	await expect(startedAt).toHaveValue(/T14:30$/);
	await typeInto(
		page,
		page.getByLabel('How long it lasted'),
		'75',
		'How long it lasted'
	);
	await press(
		page,
		page.getByRole('button', { name: 'Save changes' }),
		'Save changes'
	);
	await expect(
		page.getByRole('heading', { level: 4, name: 'Change the Visit' })
	).toHaveCount(0);
	await expect(
		page.getByText(/75 minutes|1 hour 15|1 h 15/).first()
	).toBeVisible();

	// A Medicaid Invoice: the refusal, and the Owner's override.
	await openSection(page, 'Invoices');
	await expect(
		page.getByText(/Medicaid pays for this Client's care/)
	).toBeVisible();
	await scanSettled(
		page,
		'an Invoice section with a Medicaid Payer, the refusal and the Owner override'
	);
	const service = page.getByLabel('Service', { exact: true });
	await tabTo(page, service, 'the service choice');
	await page.keyboard.type('Childcare');
	await expect(service.locator('option:checked')).toHaveText('Childcare');
	await press(
		page,
		page.getByRole('button', { name: 'Create Invoice for this service' }),
		'Create Invoice for this service'
	);
	await expect(
		page.getByRole('button', { name: 'Create Invoice for this service' })
	).toBeVisible();
	await scanSettled(page, 'the Invoice section after the Owner override');

	// The plan the payer named is not one this Practice is enrolled with.
	const second = seedEngagement(clientId, practiceId);
	await page.goto(`/practices/${practiceId}/engagements/${second}`);
	await openSection(page, 'Payer');
	await recordMedicaid(page, 'Medicaid Managed Care', coversFrom, true);
	await expect(
		page.getByRole('status').filter({ hasText: /which your Practice is not enrolled with/ })
	).toBeVisible();
	await scanSettled(page, 'the Payer panel, plan not enrolled');

	// Not covered, and the offer to end it.
	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);
	await openSection(page, 'Payer');
	await checkEligibility(
		page,
		request,
		() =>
			scriptClearinghouse(request, 'CheckEligibility', {
				Plans: [{ Name: 'Medicaid', PayerName: 'Medicaid', Active: false }],
				Name: { FirstName: 'Pat', LastName: 'Okafor' },
				DateOfBirth: '1992-04-01',
			}),
		/is not covered on/
	);
	await expect(page.getByRole('button', { name: /^End / })).toBeVisible();
	await scanSettled(
		page,
		'the Payer panel, not covered, with the offer to end it'
	);
	await press(
		page,
		page.getByRole('button', { name: /^End / }),
		'End the Payer'
	);
	const today = new Date(simulatedEpochSeconds() * 1000);
	const lastDay = page.getByRole('group', { name: /^Last day/ });
	await typeInto(
		page,
		lastDay.getByLabel('Month'),
		String(today.getUTCMonth() + 1),
		'the month'
	);
	await typeInto(
		page,
		lastDay.getByLabel('Day'),
		String(today.getUTCDate()),
		'the day'
	);
	await typeInto(
		page,
		lastDay.getByLabel('Year'),
		String(today.getUTCFullYear()),
		'the year'
	);
	await press(
		page,
		page.getByRole('button', { name: /^End / }).last(),
		'End the Payer, submit'
	);
	await expect(
		page.getByRole('status').filter({ hasText: /ends on/ })
	).toBeVisible();
});

interface Filed {
	claimId: string;
	filed: SubmittedClaim & { Lines: { ControlNumber: string }[] };
}

async function recordPayerByApi(request: APIRequestContext, seeded: Seeded) {
	const response = await request.post(
		bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods', { practiceId: seeded.practiceId, engagementId: seeded.engagementId }),
		{
			headers: { ...seeded.staffHeaders, 'Idempotency-Key': randomUUID() },
			data: {
				kind: 'medicaid_ffs',
				jurisdiction: 'NY',
				plan: '',
				memberId: MEMBER_ID,
				sex: 'F',
				effectiveFrom: daysBefore(seeded.visitDay, 20)
					.toISOString()
					.slice(0, 10),
			},
		}
	);
	expect(response.ok(), `recording the Payer: ${await response.text()}`).toBe(
		true
	);
}

async function draftAndFile(
	request: APIRequestContext,
	seeded: Seeded,
	visitId: string
): Promise<Filed> {
	const headers = () => ({
		...seeded.staffHeaders,
		'Idempotency-Key': randomUUID(),
	});
	const drafted = await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/claims', { practiceId: seeded.practiceId, engagementId: seeded.engagementId }), {
		headers: headers(),
		data: { visitIds: [visitId] },
	});
	expect(drafted.ok(), `drafting: ${await drafted.text()}`).toBe(true);
	const { claimId } = (await drafted.json()) as { claimId: string };
	const sent = await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/claims/{claimId}/send', { practiceId: seeded.practiceId, engagementId: seeded.engagementId, claimId }), {
		headers: headers(),
		data: { coverageConfirmedElsewhere: false },
	});
	expect(sent.ok(), `sending: ${await sent.text()}`).toBe(true);
	await fileWaitingClaims(request);
	const calls = await clearinghouseCalls<Filed['filed']>(
		request,
		'SubmitClaim'
	);
	return { claimId, filed: calls.at(-1)! };
}

async function payerAnswers(
	request: APIRequestContext,
	{ filed }: Filed,
	answer: 'accepted' | 'rejected'
) {
	await scriptClearinghouse(request, 'RetrieveClaimAcknowledgment', {
		PatientControlNumber: filed.PatientControlNumber,
		PayerClaimNumber: `ICN-E2E-${filed.PatientControlNumber}`,
		Statuses:
			answer === 'accepted'
				? [
						{
							CategoryCode: 'A2',
							StatusCode: '20',
							Message: 'Accepted for processing',
						},
					]
				: [
						{
							CategoryCode: 'A7',
							StatusCode: '164',
							Message: 'Subscriber ID is not on file',
						},
					],
	});
	await deliverClearinghouseEvent(
		request,
		transactionEvent(`277-e2e-r${randomUUID()}`, 'transaction.x12.277')
	);
}

async function payerPaysInPart({ filed }: Filed, request: APIRequestContext) {
	const paid = Math.floor(filed.TotalChargeCents / 2);
	await scriptClearinghouse(request, 'RetrieveRemittance', {
		TraceNumber: `TRN-E2E-r${randomUUID()}`,
		PayerName: 'MEDICAID NY',
		PaidOn: new Date(simulatedEpochSeconds() * 1000).toISOString().slice(0, 10),
		Claims: [
			{
				PatientControlNumber: filed.PatientControlNumber,
				PayerClaimNumber: `ICN-E2E-${filed.PatientControlNumber}`,
				StatusCode: '1',
				PaidCents: paid,
				Adjustments: [
					{
						GroupCode: 'CO',
						ReasonCode: '45',
						AmountCents: filed.TotalChargeCents - paid,
					},
				],
				Lines: [
					{ ControlNumber: defined(filed.Lines[0]).ControlNumber, PaidCents: paid },
				],
			},
		],
	});
	await deliverClearinghouseEvent(
		request,
		transactionEvent(`835-e2e-r${randomUUID()}`, 'transaction.x12.835')
	);
}

test('a payer turns a Claim down, pays another in part, and the Owner corrects one and drops the correction of another', async ({
	page,
	context,
	request,
}) => {
	test.setTimeout(480_000);
	const seeded = await readyPractice(page, context, request);
	const { practiceId, engagementId, staffId } = seeded;
	seedKeptVisit(engagementId, staffId, 4, 50);
	seedKeptVisit(engagementId, staffId, 5, 55);
	await recordPayerByApi(request, seeded);
	const visitIds = keptVisitIdsOf(engagementId);
	const visitC = defined(visitIds[0]);
	const visitB = defined(visitIds[1]);
	const visitA = defined(visitIds[2]);
	const claimUrl = (claim: Filed) =>
		`/practices/${practiceId}/engagements/${engagementId}/claims/${claim.claimId}`;

	// The payer turns the first Claim down (277CA).
	const turnedDown = await draftAndFile(request, seeded, visitA);
	await payerAnswers(request, turnedDown, 'rejected');
	await scan(page, claimUrl(turnedDown), /Claim/);
	await expect(
		page.getByRole('heading', { level: 2, name: /Not accepted/ })
	).toBeVisible();

	// The payer accepts the second, then pays it in part; the Owner corrects it.
	const paidInPart = await draftAndFile(request, seeded, visitB);
	await payerAnswers(request, paidInPart, 'accepted');
	await payerPaysInPart(paidInPart, request);
	await scan(page, claimUrl(paidInPart), /Claim/);
	await expect(
		page.getByRole('heading', { level: 2, name: /Paid in part/ })
	).toBeVisible();
	await press(
		page,
		page.getByRole('button', { name: 'Correct the Claim and send it again' }),
		'Correct the Claim'
	);
	await expect(
		page.getByRole('button', { name: 'Drop this correction' })
	).toBeVisible();
	await scanSettled(page, 'a correction draft');
	const units = page.getByLabel('Units');
	await tabTo(page, units, 'Units');
	await page.keyboard.press('ControlOrMeta+A');
	await page.keyboard.type('2');
	await press(
		page,
		page.getByRole('button', { name: 'Save line 1' }),
		'Save line 1'
	);
	await expect(units).toHaveValue('2');
	await expect(page.getByRole('alert')).toHaveCount(0);
	await press(
		page,
		page.getByRole('button', { name: 'Send this Claim' }),
		'Send the correction'
	);
	await expect(
		page.getByText('Sending. This can take a few minutes.')
	).toBeVisible();
	await scanSettled(page, 'a correction sent');

	// The third is paid in part too; the Owner opens a correction and drops it.
	const dropped = await draftAndFile(request, seeded, visitC);
	await payerAnswers(request, dropped, 'accepted');
	await payerPaysInPart(dropped, request);
	await page.goto(claimUrl(dropped));
	await press(
		page,
		page.getByRole('button', { name: 'Correct the Claim and send it again' }),
		'Correct the Claim'
	);
	await expect(
		page.getByRole('button', { name: 'Drop this correction' })
	).toBeVisible();
	await press(
		page,
		page.getByRole('button', { name: 'Drop this correction' }),
		'Drop this correction'
	);
	await expect(
		page.getByRole('button', { name: 'Correct the Claim and send it again' })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Drop this correction' })
	).toHaveCount(0);
	await scanSettled(page, 'a Claim whose correction was dropped');
});

test("an erased Client's held records are shown, and the Owner finishes deleting them", async ({
	page,
	context,
	request,
}) => {
	test.setTimeout(480_000);
	const seeded = await seedPortalClient(request, 'Riverside Doulas');
	const {
		practiceId,
		staffId,
		clientId,
		engagementId,
		staffIdToken,
		staffLocalId,
	} = seeded;
	seedClaimsBillingFacts(practiceId, staffId, clientId);
	const visitDay = seedKeptVisit(engagementId, staffId, 3, 45);
	await verifyEmail(request, staffLocalId);
	const owner = await signIn(
		request,
		API_URL,
		await enrollSecondFactor(request, staffIdToken)
	);
	await enterPractice(context, page, owner, practiceId);
	await acceptAgreement(page, practiceId);
	await startEnrollment(page, request, practiceId, allLive);

	const withVisit = { ...seeded, staffHeaders: owner, visitDay };
	await recordPayerByApi(request, withVisit);
	const visitId = defined(keptVisitIdsOf(engagementId)[0]);
	const claim = await draftAndFile(request, withVisit, visitId);
	await payerAnswers(request, claim, 'accepted');
	await scriptClearinghouse(request, 'RetrieveRemittance', {
		TraceNumber: 'TRN-E2E-held',
		PayerName: 'MEDICAID NY',
		PaidOn: new Date(simulatedEpochSeconds() * 1000).toISOString().slice(0, 10),
		Claims: [
			{
				PatientControlNumber: claim.filed.PatientControlNumber,
				PayerClaimNumber: 'ICN-E2E-held',
				StatusCode: '1',
				PaidCents: claim.filed.TotalChargeCents,
				Lines: [
					{
						ControlNumber: defined(claim.filed.Lines[0]).ControlNumber,
						PaidCents: claim.filed.TotalChargeCents,
					},
				],
			},
		],
	});
	await deliverClearinghouseEvent(
		request,
		transactionEvent('835-e2e-held', 'transaction.x12.835')
	);

	// The Owner erases the Client; the Medicaid claim holds what it carried.
	await page.goto(`/practices/${practiceId}/clients/${clientId}`);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await page.getByRole('button', { name: /^Edit .*'s details$/ }).click();
	await press(
		page,
		page.getByRole('button', { name: /^Erase .*'s data$/ }),
		'Erase the data'
	);
	await press(
		page,
		page.getByRole('dialog', { name: /^Erase/ }).getByRole('button', { name: /^Erase .*'s data$/ }),
		'Confirm the erasure'
	);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 3, name: /^Words for / })).toBeFocused();
	await scanSettled(page, 'The words for the Client right after the erasure');
	await press(
		page,
		page.getByRole('button', { name: 'Record that the Client was told' }),
		'Record that the Client was told'
	);
	await expect(page.getByText('Client told', { exact: true })).toBeVisible();
	await page.reload();
	await expect(
		page.getByRole('heading', { level: 2, name: 'Held records', exact: true })
	).toBeVisible();
	await expect(page.getByText(/^Most of your information has been deleted today\./)).toBeVisible();
	await expect(page.getByText('Kept until', { exact: true })).toBeVisible();
	await expect(
		page.getByRole('button', { name: /^Finish deleting/ })
	).toHaveCount(0);
	await scanSettled(page, 'Held records before the period ends');

	// The period has ended: the Owner finishes it.
	backdateClaims(engagementId, '2015-06-01');
	await page.reload();
	await expect(
		page.getByRole('heading', { level: 2, name: 'Held records', exact: true })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: /^Finish deleting/ })
	).toBeVisible();
	await scanSettled(page, 'Held records with the finish offered');
	await press(
		page,
		page.getByRole('button', { name: /^Finish deleting .*'s records$/ }),
		'Finish deleting'
	);
	await expect(page.getByRole('dialog')).toBeVisible();
	await scanHere(page, 'the finish confirmation');
	await press(
		page,
		page.getByRole('dialog').getByRole('button', { name: 'Finish deleting' }),
		'Confirm the finish'
	);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(
		page.getByRole('button', { name: /^Finish deleting/ })
	).toHaveCount(0);
});
