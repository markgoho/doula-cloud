/*
 * Claims, as the continuum check sees it (#3465).
 *
 * The base is an Owner whose agreement stands and whose consent is given,
 * with the longest names a Staff member holds. The screen draws four other
 * trees: an Owner with nothing accepted (the consent and its button), an
 * Owner after a withdrawal (the same button, worded as giving consent
 * again, with both rows), an Admin (the state and a notice, no button) and
 * a Doula (a notice and no read, so nothing answers for her).
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ClaimsAgreement } from '#lib/billingSetup.js';
import type { Grid } from '#lib/programEnrollment.js';
import type { NpiCheck, PayerEnrollmentNeed, PayerEnrollments } from '#lib/payerEnrollments.js';
import type { EnrollmentTask } from '#lib/enrollmentTasks.js';
import { billsMedicaid, practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import { done, task } from '../../enrollment-tasks/[taskId]/page.fixture.js';
import Page from './+page.svelte';

export const agreement: ClaimsAgreement = {
	accepted: true,
	consentWithdrawn: false,
	baaVersion: '2026-12-26',
	consentVersion: '2026-12-15',
	consentText:
		'You consent to Stedi, the clearinghouse DoulaCloud uses, signing enrollment forms for this Practice with the Payers you ask to enroll with. DoulaCloud files a form only for a Payer you ask for. You can withdraw this consent on this page at any time, and DoulaCloud then files no new enrollment form.',
	acceptedBy: 'Anne-Marie Ochieng-Whitfield',
	acceptedAt: '2027-01-04T15:04:00Z',
	withdrawnBy: '',
	withdrawnAt: ''
};

export const notAccepted: ClaimsAgreement = { ...agreement, accepted: false, acceptedBy: '', acceptedAt: '' };

export const withdrawn: ClaimsAgreement = {
	...agreement,
	consentWithdrawn: true,
	withdrawnBy: 'Anne-Marie Ochieng-Whitfield',
	withdrawnAt: '2027-02-10T18:30:00Z'
};

export const gridPath = '/api/practices/practice-1/billing-setup/program-enrollments';

/*
 * The doulas-by-programs grid (#3468): the longest names a doula and a plan
 * hold, one doula ready and one held back by a Certification Statement and
 * a group, so the grid draws a cell of each kind.
 */
export const grid: Grid = {
	today: '2027-03-10',
	biller: { billsAs: 'group', npi: '1234567893', name: '' },
	groupCertification: { signedOn: '2027-01-20', dueOn: '2028-01-19', dates: ['2027-01-20', '2026-02-02'] },
	certificationAsked: { name: 'New York Certification Statement', asks: 'New York Medicaid fee-for-service asks for a new notarized statement every year.' },
	columns: [
		{ payerId: 'medicaid-ny', name: 'New York Medicaid fee-for-service', plan: false, needsGroup: true },
		{ payerId: 'mmc-ny-highmark-wny', name: 'Highmark Blue Cross Blue Shield of Western New York', plan: true, needsGroup: true }
	],
	rows: [
		{
			staffId: 'staff-1',
			name: 'Anne-Marie Ochieng-Whitfield',
			certification: { signedOn: '2027-01-15', dueOn: '2028-01-14', dates: ['2027-01-15'] },
			cells: [
				{ payerId: 'medicaid-ny', status: 'active', ready: true, reasons: [] },
				{
					payerId: 'mmc-ny-highmark-wny',
					status: 'applied',
					ready: false,
					reasons: [{ code: 'applied', text: 'Enrollment applied for, not active yet' }]
				}
			]
		},
		{
			staffId: 'staff-2',
			name: 'Bartholomew Featherstonehaugh-Cholmondeley',
			certification: { signedOn: '', dueOn: '', dates: [] },
			cells: [
				{
					payerId: 'medicaid-ny',
					status: 'active',
					ready: false,
					reasons: [
						{ code: 'no_group_affiliation', text: "Not affiliated with this Practice's group" },
						{ code: 'no_certification_statement', text: 'No Certification Statement on file. Enter the date signed in Program enrollments' }
					]
				},
				{
					payerId: 'mmc-ny-highmark-wny',
					status: 'none',
					ready: false,
					reasons: [{ code: 'not_enrolled', text: 'No enrollment recorded' }]
				}
			]
		}
	]
};

/*
 * The same Practice billing under one doula's own NPI (#3869): that doula needs
 * no group, and the other cannot be billed for.
 */
export const individualGrid: Grid = {
	...grid,
	biller: { billsAs: 'individual', npi: '1245319599', name: 'Anne-Marie Ochieng-Whitfield' },
	groupCertification: undefined,
	certificationAsked: undefined,
	rows: grid.rows.map((row, index) =>
		index === 0
			? row
			: {
					...row,
					cells: row.cells.map((cell) => ({
						...cell,
						reasons: [
							{
								code: 'bills_as_another_doula',
								text: "The billing NPI is Anne-Marie Ochieng-Whitfield's own. To bill for this doula, enter a group's NPI in Billing details"
							}
						]
					}))
				}
	)
};

/*
 * The Payer enrollments section (#3469): one payer in every state a row
 * renders differently, with a rejection's full reason, a plan that needs only a
 * remittance enrollment and takes no status check, and a payer with nothing
 * asked yet, so the picker has an option.
 */
const planNeeds: PayerEnrollmentNeed[] = [
	{ transactionType: 'eligibility', support: 'SUPPORTED' },
	{ transactionType: 'claim_status', support: 'NOT_SUPPORTED' },
	{ transactionType: 'claims', support: 'SUPPORTED' },
	{ transactionType: 'remittance', support: 'ENROLLMENT_REQUIRED' }
];

export const payerEnrollments: PayerEnrollments = {
	missing: [],
	payers: [
		{
			id: 'medicaid-ny',
			name: 'New York Medicaid fee-for-service (eMedNY)',
			needs: planNeeds.map((need) => ({ ...need, support: 'ENROLLMENT_REQUIRED' })),
			enrollments: [
				{ id: 'enr-1', transactionType: 'eligibility', status: 'live', since: '2027-01-12T15:00:00Z', note: '', canSendAgain: false },
				{ id: 'enr-2', transactionType: 'claim_status', status: 'provisioning', waitingOn: 'payer', since: '2027-01-05T15:00:00Z', note: '', canSendAgain: false },
				{
					id: 'enr-3',
					transactionType: 'claims',
					status: 'rejected',
					since: '2027-01-08T15:00:00Z',
					note: 'The NPI on the request does not match the tax ID the state has on file for this provider. Correct the NPI or the EIN in Billing details, then send it again.',
					canSendAgain: true
				},
				{ id: 'enr-4', transactionType: 'remittance', status: 'provider_action_required', waitingOn: 'you', since: '2027-01-06T15:00:00Z', note: '', canSendAgain: false }
			]
		},
		{
			id: 'mmc-ny-hip',
			name: 'HIP / EmblemHealth (New York Medicaid Managed Care)',
			needs: planNeeds,
			enrollments: [
				{ id: 'enr-5', transactionType: 'remittance', status: 'provisioning', waitingOn: 'payer', since: '2027-02-02T15:00:00Z', note: '', canSendAgain: false }
			]
		},
		{
			id: 'mmc-ny-fidelis',
			name: 'Fidelis Care (New York Medicaid Managed Care)',
			needs: planNeeds.map((need) => (need.transactionType === 'claim_status' ? { ...need, support: 'SUPPORTED' } : need)),
			enrollments: []
		}
	]
};

/*
 * The enrollment tasks section (#3470): one task open on a doula and one
 * done, with the longest payer and person a task names.
 */
export const enrollmentTasks: EnrollmentTask[] = [
	task,
	{
		...done,
		id: 'task-2',
		payerName: 'New York Medicaid fee-for-service (eMedNY)',
		transactionType: 'claims',
		assignedTo: { staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield' },
		uploadedBy: { staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield' }
	}
];

export const npiUnderAnotherName: NpiCheck = {
	id: 'check-1',
	npi: '1234567893',
	billingName: 'Anne-Marie Ochieng-Whitfield Birth and Postpartum Doula Collective LLC',
	status: 'active',
	nameDiffers: true,
	kindDiffers: true,
	registryName: 'THE UNIVERSITY OF ROCHESTER MEDICAL CENTER STRONG MEMORIAL HOSPITAL',
	registryKind: 'NPI-2',
	doulaName: 'Anne-Marie Ochieng-Whitfield',
	checkedAt: '2027-01-12T15:04:00Z',
	canGoOn: true
};

export const npiNotListed: NpiCheck = {
	...npiUnderAnotherName,
	status: 'not_listed',
	nameDiffers: false,
	kindDiffers: false,
	registryName: '',
	registryKind: undefined,
	canGoOn: false
};

const answer = (body: ClaimsAgreement, doulas: Grid = grid, npiCheck?: NpiCheck) => (path: string) => {
	if (path === gridPath) return jsonResponse(doulas);
	if (path.endsWith('/enrollment-tasks')) return jsonResponse({ items: enrollmentTasks, hasMore: false });
	return jsonResponse(path.endsWith('/payer-enrollments') ? { ...payerEnrollments, npiCheck } : body);
};

export const asOwnerWithNothingAccepted: RouteVariant = {
	name: 'Claims, as an Owner with nothing accepted',
	respond: answer(notAccepted)
};

export const asOwnerAfterWithdrawal: RouteVariant = {
	name: 'Claims, as an Owner after withdrawing consent',
	respond: answer(withdrawn)
};

export const asIndividual: RouteVariant = {
	name: 'Claims, as an Owner whose Practice bills as an individual',
	respond: answer(agreement, individualGrid)
};

export const asOwnerWithAnotherName: RouteVariant = {
	name: 'Claims, as an Owner whose NPI is listed under another name',
	respond: answer(agreement, grid, npiUnderAnotherName)
};

export const asOwnerWithNoListing: RouteVariant = {
	name: 'Claims, as an Owner whose NPI is not listed',
	respond: answer(agreement, grid, npiNotListed)
};

export const asAdmin: RouteVariant = {
	name: 'Claims, as an Admin',
	pageData: practiceSession(['admin'], billsMedicaid),
	respond: answer(notAccepted)
};

export const asDoula: RouteVariant = {
	name: 'Claims, as a Doula',
	pageData: practiceSession(['doula'], billsMedicaid)
};

export const asOwnerWithMedicaidBillingOff: RouteVariant = {
	name: 'Medicaid billing, as an Owner with it off',
	pageData: practiceSession(['owner']),
	readyText: 'Medicaid billing'
};

export const fixture: RouteFixture = {
	name: 'Claims, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/billing-setup',
	pageData: practiceSession(['owner'], billsMedicaid),
	respond: answer(agreement),
	readyText: 'Claims',
	variants: [asOwnerWithNothingAccepted, asOwnerAfterWithdrawal, asIndividual, asOwnerWithAnotherName, asOwnerWithNoListing, asAdmin, asDoula, asOwnerWithMedicaidBillingOff]
};
