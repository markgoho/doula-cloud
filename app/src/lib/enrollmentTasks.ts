/**
 * The clearinghouse's tasks that need a person (#3470): the form to sign, the
 * signed PDF's upload, and who the task is on. See
 * api/internal/payerenrollment/tasks.go.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { PayerenrollmentPerson, PayerenrollmentTask } from './bff.generated.js';

export type TaskPerson = PayerenrollmentPerson;

/**
`instructions` is the clearinghouse's own words; `formUrl` is where the form to sign downloads from, empty when the task has none.
*/
export type EnrollmentTask = PayerenrollmentTask;

const ALL = 'GET /api/practices/{practiceId}/billing-setup/enrollment-tasks' as const;
const OF_STAFF = 'GET /api/practices/{practiceId}/staff/{staffId}/enrollment-tasks' as const;
const ONE = 'GET /api/practices/{practiceId}/enrollment-tasks/{taskId}' as const;
const UPLOAD = 'POST /api/practices/{practiceId}/enrollment-tasks/{taskId}/document' as const;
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

async function refuse(response: Response): Promise<void> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
}

/**
Every task the Practice has. Owner and Admin only.
*/
export async function loadAllTasks(fetcher: Fetcher, practiceId: string): Promise<EnrollmentTask[]> {
	const [url] = routeRequest(ALL, { practiceId });
	const tasks: EnrollmentTask[] = [];
	let cursor: string | undefined;
	do {
		const response = await fetcher(cursor ? `${url}?cursor=${encodeURIComponent(cursor)}` : url);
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
Sends the signed PDF; the task is closed when the clearinghouse takes it.
*/
export async function uploadSignedForm(fetcher: Fetcher, practiceId: string, taskId: string, file: File): Promise<EnrollmentTask> {
	const body = new FormData();
	body.append('file', file);
	const response = await fetcher(...routeRequest(UPLOAD, { practiceId, taskId }, { body }));
	await refuse(response);
	return readRoute(UPLOAD, response);
}

export async function reassignTask(fetcher: Fetcher, practiceId: string, taskId: string, staffId: string): Promise<EnrollmentTask> {
	const response = await fetcher(
		...routeRequest(REASSIGN, { practiceId, taskId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staffId }) })
	);
	await refuse(response);
	return readRoute(REASSIGN, response);
}
