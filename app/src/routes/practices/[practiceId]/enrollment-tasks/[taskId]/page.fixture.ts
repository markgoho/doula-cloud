/*
 * One enrollment task, as the continuum check sees it (#3470).
 *
 * The base is an Owner opening an open task whose instructions, payer and
 * names are the longest those fields hold. The screen draws three other
 * trees: the same task for the doula it is assigned to (no move control),
 * and the task once it is done (the signed copy's row and no upload).
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { EnrollmentTask } from '#lib/enrollmentTasks.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const task: EnrollmentTask = {
	id: 'task-1',
	payerName: 'Highmark Blue Cross Blue Shield of Western New York',
	transactionType: 'remittance',
	instructions:
		'Print the enrollment agreement, have the billing provider sign and date every page where it is marked, and upload the signed PDF. The payer returns an agreement that is unsigned, undated or missing a page.',
	formUrl: 'https://forms.example.test/enrollment-agreement.pdf',
	asksForDocument: true,
	isComplete: false,
	assignedTo: { staffId: 'staff-2', name: 'Bartholomew Featherstonehaugh-Cholmondeley' },
	assignedAt: '2027-01-06T15:00:00Z',
	uploadedAt: '',
	fileName: '',
	completedAt: ''
};

export const done: EnrollmentTask = {
	...task,
	isComplete: true,
	uploadedBy: task.assignedTo,
	uploadedAt: '2027-01-07T16:30:00Z',
	fileName: 'enrollment-agreement-signed-by-the-billing-provider-2027-01-07.pdf',
	completedAt: '2027-01-07T16:30:00Z'
};

export const taskPath = '/api/practices/practice-1/enrollment-tasks/task-1';
export const staffPath = '/api/practices/practice-1/staff';

export const roster = {
	members: [
		{
			staffId: 'staff-1',
			name: 'Anne-Marie Ochieng-Whitfield',
			email: 'anne-marie@example.test',
			roles: ['owner'],
			employmentType: 'employee',
			workState: 'NY',
			workStateReportedAt: '2027-01-01T00:00:00Z',
			hasNpi: true
		},
		{
			staffId: 'staff-2',
			name: 'Bartholomew Featherstonehaugh-Cholmondeley',
			email: 'bartholomew@example.test',
			roles: ['doula'],
			employmentType: 'employee',
			workState: 'NY',
			workStateReportedAt: '2027-01-01T00:00:00Z',
			hasNpi: true
		}
	],
	invitations: { items: [], hasMore: false }
};

const answer = (body: EnrollmentTask) => (path: string) => jsonResponse(path === staffPath ? roster : body);

export const asAssignedDoula: RouteVariant = {
	name: 'Enrollment task, as the doula it is assigned to',
	pageData: practiceSession(['doula'], { staffId: 'staff-2' }),
	respond: answer(task)
};

export const asDone: RouteVariant = {
	name: 'Enrollment task, done',
	respond: answer(done)
};

export const fixture: RouteFixture = {
	name: 'Enrollment task',
	component: Page,
	params: { practiceId: 'practice-1', taskId: 'task-1' },
	url: 'https://example.test/practices/practice-1/enrollment-tasks/task-1',
	pageData: practiceSession(['owner']),
	respond: answer(task),
	readyText: 'Highmark Blue Cross Blue Shield of Western New York: Payments (remittance)',
	variants: [asAssignedDoula, asDone]
};
