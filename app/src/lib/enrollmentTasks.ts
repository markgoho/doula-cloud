/**
 * The clearinghouse's tasks that need a person (#3470): the form to sign, the
 * signed PDF's upload, and who the task is on. See
 * api/internal/payerenrollment/tasks.go.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type { PayerenrollmentPerson, PayerenrollmentTask, PayerenrollmentTaskQuestion } from './bff.generated.js';
import { fetchBlob } from './blobDownload.js';
import type { FormError } from './formErrors.js';

export type TaskPerson = PayerenrollmentPerson;

/**
`instructions` is the clearinghouse's own words; a link has a public `url`, or the `documentId` of a document the clearinghouse holds that `downloadTaskDocument` reads. `canComplete` is false when the task asks for something DoulaCloud cannot send.
*/
export type EnrollmentTask = PayerenrollmentTask;
export type TaskQuestion = PayerenrollmentTaskQuestion;

const ALL = 'GET /api/practices/{practiceId}/billing-setup/enrollment-tasks' as const;
const OF_STAFF = 'GET /api/practices/{practiceId}/staff/{staffId}/enrollment-tasks' as const;
const ONE = 'GET /api/practices/{practiceId}/enrollment-tasks/{taskId}' as const;
const DOCUMENT = 'GET /api/practices/{practiceId}/enrollment-tasks/{taskId}/documents/{documentId}' as const;
const COMPLETE = 'POST /api/practices/{practiceId}/enrollment-tasks/{taskId}/completion' as const;
const REASSIGN = 'PUT /api/practices/{practiceId}/enrollment-tasks/{taskId}/assignee' as const;

// The same 10MB as `maxPDFBytes` on the server (10 << 20).
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

export const PDF_HINT = 'A PDF, up to 10MB';
export const PDF_REQUIRED = 'Select the signed PDF';
export const PDF_TOO_LARGE = 'The selected file must be smaller than 10MB';
export const PDF_EMPTY = 'The selected file is empty';
export const PDF_WRONG_TYPE = 'The selected file must be a PDF';

/**
What the page can tell about a chosen file before sending it; the server sniffs the bytes and stays the real check. Empty when nothing is wrong.
*/
export function pdfRefusal(file: File | undefined): string {
	if (!file) return PDF_REQUIRED;
	if (file.size === 0) return PDF_EMPTY;
	if (file.size > MAX_PDF_BYTES) return PDF_TOO_LARGE;
	const isPdf = file.type === '' ? file.name.toLowerCase().endsWith('.pdf') : file.type === 'application/pdf';
	return isPdf ? '' : PDF_WRONG_TYPE;
}

export const TASK_BLOCKED = 'DoulaCloud cannot complete this task';

/**
What an open task waits for, as its row in a list says it.
*/
export function taskNeeds(task: EnrollmentTask): string {
	if (!task.canComplete) return TASK_BLOCKED;
	if (task.asksForDocument) return 'Needs a signed form';
	return task.questions.length > 0 ? 'Needs information' : 'Needs a step done';
}

export const isText = (question: TaskQuestion): boolean => question.type === 'text';

export const answerId = (question: TaskQuestion): string => `enrollment-task-answer-${question.key}`;

/**
The text questions with no answer, each at its own field.
*/
export function missingAnswers(task: EnrollmentTask, answers: Readonly<Record<string, string>>): FormError[] {
	return task.questions
		.filter((question) => isText(question) && !answers[question.key]?.trim())
		.map((question) => ({ message: `Enter ${question.label}`, targetId: answerId(question) }));
}

async function refuse(response: Response): Promise<void> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
}

/**
Every task the Practice has. Owner and Admin only.
*/
export async function loadAllTasks(fetcher: Fetcher, practiceId: string): Promise<EnrollmentTask[]> {
	const tasks: EnrollmentTask[] = [];
	let cursor: string | undefined;
	do {
		const response = await fetcher(routePath(ALL, { practiceId }, cursor ? new URLSearchParams({ cursor }) : undefined));
		await refuse(response);
		const page = await readRoute(ALL, response);
		tasks.push(...page.items);
		cursor = page.hasMore ? page.nextCursor : undefined;
	} while (cursor);
	return tasks;
}

/**
The tasks on one Staff member: the doula herself, an Owner or an Admin.
*/
export async function loadTasksOf(fetcher: Fetcher, practiceId: string, staffId: string): Promise<EnrollmentTask[]> {
	const response = await fetcher(...routeRequest(OF_STAFF, { practiceId, staffId }));
	await refuse(response);
	return readRoute(OF_STAFF, response);
}

export async function loadTask(fetcher: Fetcher, practiceId: string, taskId: string): Promise<EnrollmentTask> {
	const response = await fetcher(...routeRequest(ONE, { practiceId, taskId }));
	await refuse(response);
	return readRoute(ONE, response);
}

/**
A document the clearinghouse holds for the task, for the browser to save.
*/
export async function downloadTaskDocument(fetcher: Fetcher, practiceId: string, taskId: string, documentId: string): Promise<Blob> {
	return fetchBlob(fetcher, routePath(DOCUMENT, { practiceId, taskId, documentId }));
}

/**
Sends every answer the task asks for, and the signed PDF when it wants one; the task is closed when the clearinghouse takes them.
*/
export async function completeTask(
	fetcher: Fetcher,
	practiceId: string,
	taskId: string,
	answers: Readonly<Record<string, string>>,
	file: File | undefined
): Promise<EnrollmentTask> {
	const body = new FormData();
	for (const [key, text] of Object.entries(answers)) body.append(`answer.${key}`, text);
	if (file) body.append('file', file);
	const response = await fetcher(...routeRequest(COMPLETE, { practiceId, taskId }, { body }));
	await refuse(response);
	return readRoute(COMPLETE, response);
}

export async function reassignTask(fetcher: Fetcher, practiceId: string, taskId: string, staffId: string): Promise<EnrollmentTask> {
	const response = await fetcher(
		...routeRequest(REASSIGN, { practiceId, taskId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staffId }) })
	);
	await refuse(response);
	return readRoute(REASSIGN, response);
}
