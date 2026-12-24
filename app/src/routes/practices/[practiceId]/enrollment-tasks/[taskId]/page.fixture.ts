/*
 * One enrollment task, as the continuum check sees it (#3470).
 *
 * The base is an Owner opening an open task whose instructions, payer and
 * names are the longest those fields hold. The other trees: the same task
 * for the doula it is assigned to (no move control), the task once it is
 * done (the signed copy's row and no upload), a task that asks for text and
 * a document, one with only instructions, and one DoulaCloud cannot
 * complete (#3860).
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { EnrollmentTask } from '#lib/enrollmentTasks.js';
import { billsMedicaid, practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const task: EnrollmentTask = {
	id: 'task-1',
	payerName: 'Highmark Blue Cross Blue Shield of Western New York',
	transactionType: 'remittance',
	instructions:
		'Print the enrollment agreement, have the billing provider sign and date every page where it is marked, and upload the signed PDF. The payer returns an agreement that is unsigned, undated or missing a page.',
	links: [
		{
			label: 'Provider Portal for Highmark Blue Cross Blue Shield of Western New York Electronic Data Interchange',
			url: 'https://forms.example.test/provider-portal',
			documentId: ''
		},
		{ label: 'https://forms.example.test/electronic-remittance-advice/enrollment-instructions-2027.html', url: 'https://forms.example.test/instructions', documentId: '' },
		{ label: 'Electronic Remittance Advice Enrollment Agreement and Provider Attestation Template', url: '', documentId: 'doc-1' },
		{ label: 'W-9 Template', url: '', documentId: 'doc-2' }
	],
	questions: [{ key: 'SIGNED_AGREEMENT', type: 'document', label: 'Signed Provider Agreement', description: '' }],
	canComplete: true,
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

export const mixed: EnrollmentTask = {
	...task,
	questions: [
		{
			key: 'MEDICAID_ID',
			type: 'text',
			label: 'Medicaid Provider Identifier of the billing provider named on the agreement',
			description: 'The eight characters the state gave when it approved the enrollment, with no spaces.'
		},
		...task.questions
	]
};

export const instructionsOnly: EnrollmentTask = {
	...task,
	instructions: 'Sign in to the payer’s portal and name the clearinghouse as your submitter.',
	links: [],
	questions: [],
	asksForDocument: false
};

export const blocked: EnrollmentTask = {
	...task,
	questions: [...task.questions, { key: 'NOTARY_SEAL', type: 'unknown', label: 'Notary seal', description: '' }],
	canComplete: false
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
	pageData: practiceSession(['doula'], { staffId: 'staff-2', ...billsMedicaid }),
	respond: answer(task)
};

export const asDone: RouteVariant = {
	name: 'Enrollment task, done',
	respond: answer(done)
};

export const asMixed: RouteVariant = { name: 'Enrollment task, text and a document', respond: answer(mixed) };
export const asInstructionsOnly: RouteVariant = { name: 'Enrollment task, instructions only', respond: answer(instructionsOnly) };
export const asBlocked: RouteVariant = { name: 'Enrollment task, blocked', respond: answer(blocked) };

export const fixture: RouteFixture = {
	name: 'Enrollment task',
	component: Page,
	params: { practiceId: 'practice-1', taskId: 'task-1' },
	url: 'https://example.test/practices/practice-1/enrollment-tasks/task-1',
	pageData: practiceSession(['owner'], billsMedicaid),
	respond: answer(task),
	readyText: 'Highmark Blue Cross Blue Shield of Western New York: Payments (remittance)',
	variants: [asAssignedDoula, asDone, asMixed, asInstructionsOnly, asBlocked]
};
