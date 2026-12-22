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
import type { PayerEnrollments } from '#lib/payerEnrollments.js';
import type { EnrollmentTask } from '#lib/enrollmentTasks.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const agreement: ClaimsAgreement = {
	accepted: true,
	consentWithdrawn: false,
	baaVersion: '2027-01-01',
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
	columns: [
		{ payerId: 'medicaid-ny', name: 'New York Medicaid fee-for-service', plan: false, needsGroup: true },
		{ payerId: 'mmc-ny-highmark-wny', name: 'Highmark Blue Cross Blue Shield of Western New York', plan: true, needsGroup: true }
	],
	rows: [
		{
			staffId: 'staff-1',
			name: 'Anne-Marie Ochieng-Whitfield',
			certification: { signedOn: '2027-01-15', dueOn: '2028-01-15' },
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
			certification: { signedOn: '', dueOn: '' },
			cells: [
				{
					payerId: 'medicaid-ny',
					status: 'active',
					ready: false,
					reasons: [
						{ code: 'no_group_affiliation', text: "Not affiliated with this Practice's group" },
						{ code: 'no_certification_statement', text: 'No Certification Statement on file' }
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
 * The Payer enrollments section (#3469): one payer in every state a row
 * renders differently, with a rejection's full reason, and a second payer
 * with nothing asked yet, so the picker has an option.
 */
export const payerEnrollments: PayerEnrollments = {
	missing: [],
	payers: [
		{
			id: 'medicaid-ny',
			name: 'New York Medicaid fee-for-service (eMedNY)',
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
		{ id: 'mmc-ny-fidelis', name: 'Fidelis Care (New York Medicaid Managed Care)', enrollments: [] }
	]
};

/*
 * The enrollment tasks section (#3470): one task open on a doula and one
 * done, with the longest payer and person a task names.
 */
export const enrollmentTasks: EnrollmentTask[] = [
	{
		id: 'task-1',
		payerName: 'Highmark Blue Cross Blue Shield of Western New York',
		transactionType: 'remittance',
		instructions: 'Sign and date the enrollment agreement.',
		formUrl: 'https://forms.example.test/enrollment-agreement.pdf',
		hasForm: true,
		questions: [{ key: 'SIGNED_AGREEMENT', type: 'document', label: 'Signed Provider Agreement', description: '' }],
		canComplete: true,
		asksForDocument: true,
		isComplete: false,
		assignedTo: { staffId: 'staff-2', name: 'Bartholomew Featherstonehaugh-Cholmondeley' },
		assignedAt: '2027-01-06T15:00:00Z',
		uploadedAt: '',
		fileName: '',
		completedAt: ''
	},
	{
		id: 'task-2',
		payerName: 'New York Medicaid fee-for-service (eMedNY)',
		transactionType: 'claims',
		instructions: 'Sign the electronic funds transfer form.',
		formUrl: '',
		hasForm: true,
		questions: [{ key: 'SIGNED_AGREEMENT', type: 'document', label: 'Signed Provider Agreement', description: '' }],
		canComplete: true,
		asksForDocument: true,
		isComplete: true,
		assignedTo: { staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield' },
		assignedAt: '2027-01-05T15:00:00Z',
		uploadedBy: { staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield' },
		uploadedAt: '2027-01-07T16:30:00Z',
		fileName: 'eft.pdf',
		completedAt: '2027-01-07T16:30:00Z'
	}
];

const answer = (body: ClaimsAgreement) => (path: string) => {
	if (path === gridPath) return jsonResponse(grid);
	if (path.endsWith('/enrollment-tasks')) return jsonResponse({ items: enrollmentTasks, hasMore: false });
	return jsonResponse(path.endsWith('/payer-enrollments') ? payerEnrollments : body);
};

export const asOwnerWithNothingAccepted: RouteVariant = {
	name: 'Claims, as an Owner with nothing accepted',
	respond: answer(notAccepted)
};

export const asOwnerAfterWithdrawal: RouteVariant = {
	name: 'Claims, as an Owner after withdrawing consent',
	respond: answer(withdrawn)
};

export const asAdmin: RouteVariant = {
	name: 'Claims, as an Admin',
	pageData: practiceSession(['admin']),
	respond: answer(notAccepted)
};

export const asDoula: RouteVariant = {
	name: 'Claims, as a Doula',
	pageData: practiceSession(['doula'])
};

export const fixture: RouteFixture = {
	name: 'Claims, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/billing-setup',
	pageData: practiceSession(['owner']),
	respond: answer(agreement),
	readyText: 'Claims',
	variants: [asOwnerWithNothingAccepted, asOwnerAfterWithdrawal, asAdmin, asDoula]
};
