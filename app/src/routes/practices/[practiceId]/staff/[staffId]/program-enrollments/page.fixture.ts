/*
 * One doula's Program enrollments, as the continuum check sees it (#3468).
 *
 * The base is a doula on her own page with the longest names a program, a
 * provider ID and a person hold: two enrollments recorded, the Certification
 * Statement signed twice, and the form open on the first program. The screen draws
 * one other tree: an Owner on a doula's page with nothing recorded and no
 * date signed, which is every empty state at once.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { EnrollmentRecord } from '#lib/programEnrollment.js';
import type { EnrollmentTask } from '#lib/enrollmentTasks.js';
import { billsMedicaid, practiceSession, type RouteFixture, type RouteVariant } from '../../../../../routeFixture.js';
import { task } from '../../../enrollment-tasks/[taskId]/page.fixture.js';
import Page from './+page.svelte';

export const record: EnrollmentRecord = {
	staffId: 'staff-1',
	name: 'Anne-Marie Ochieng-Whitfield',
	programs: [
		{ payerId: 'medicaid-ny', name: 'New York Medicaid fee-for-service', plan: false, needsGroup: true },
		{ payerId: 'mmc-ny-highmark-wny', name: 'Highmark Blue Cross Blue Shield of Western New York', plan: true, needsGroup: true }
	],
	enrollments: [
		{
			payerId: 'medicaid-ny',
			payerName: 'New York Medicaid fee-for-service',
			providerId: 'NY-0123456789-LONGEST-ID-HELD',
			status: 'active',
			effectiveFrom: '2027-01-02',
			revalidationDue: '2031-12-31',
			groupNpi: '1234567893'
		},
		{
			payerId: 'mmc-ny-highmark-wny',
			payerName: 'Highmark Blue Cross Blue Shield of Western New York',
			providerId: '',
			status: 'applied',
			effectiveFrom: '',
			revalidationDue: '',
			groupNpi: ''
		}
	],
	certification: { signedOn: '2027-01-15', dueOn: '2028-01-14', dates: ['2027-01-15', '2026-01-20'] },
	biller: { billsAs: 'group', npi: '1234567893', name: '' },
	npi: '1245319599',
	certificationAsked: { name: 'New York Certification Statement', asks: 'New York Medicaid fee-for-service asks for a new notarized statement every year.' }
};

/*
 * Her own enrollment tasks (#3470): one open, with the longest payer a task
 * names. The Owner's tree has none, which draws the empty line.
 */
const tasks: EnrollmentTask[] = [{ ...task, assignedTo: { staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield' } }];

export const empty: EnrollmentRecord = {
	...record,
	enrollments: [],
	certification: { signedOn: '', dueOn: '', dates: [] }
};

export const individual: EnrollmentRecord = {
	...record,
	biller: { billsAs: 'individual', npi: '1245319599', name: 'Anne-Marie Ochieng-Whitfield' }
};

export const asIndividual: RouteVariant = {
	name: 'Program enrollments, as a doula who bills as an individual',
	respond: (path: string) => jsonResponse(path.endsWith('/enrollment-tasks') ? tasks : individual)
};

export const asOwnerWithNothingRecorded: RouteVariant = {
	name: 'Program enrollments, as an Owner with nothing recorded',
	pageData: practiceSession(['owner'], { staffId: 'owner-1', ...billsMedicaid }),
	respond: (path: string) => jsonResponse(path.endsWith('/enrollment-tasks') ? [] : empty)
};

export const fixture: RouteFixture = {
	name: 'Program enrollments, as the doula',
	component: Page,
	params: { practiceId: 'practice-1', staffId: 'staff-1' },
	url: 'https://example.test/practices/practice-1/staff/staff-1/program-enrollments',
	pageData: practiceSession(['doula'], { staffId: 'staff-1', ...billsMedicaid }),
	respond: (path: string) => jsonResponse(path.endsWith('/enrollment-tasks') ? tasks : record),
	readyText: 'Program enrollments',
	variants: [asIndividual, asOwnerWithNothingRecorded]
};
