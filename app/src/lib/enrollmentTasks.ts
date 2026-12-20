/**
 * The clearinghouse's tasks that need a person (#3470): the form to sign, the
 * signed PDF's upload, and who the task is on. See
 * api/internal/payerenrollment/tasks.go.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readJson } from './readJson.js';

export interface TaskPerson {
	staffId: string;
	name: string;
}

export interface EnrollmentTask {
	id: string;
	payerName: string;
	transactionType: string;
	/**
	The clearinghouse's own words.
	*/
	instructions: string;
	/**
	Where the form to sign downloads from; empty when the task has none.
	*/
	formUrl: string;
	asksForDocument: boolean;
	isComplete: boolean;
	assignedTo?: TaskPerson;
	assignedAt: string;
	uploadedBy?: TaskPerson;
	uploadedAt: string;
	fileName: string;
	completedAt: string;
}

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

type TasksPage = { items: EnrollmentTask[]; nextCursor?: string; hasMore: boolean };

async function read<T>(response: Response): Promise<T> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

const practicePath = (practiceId: string) => `/api/practices/${practiceId}`;

/**
Every task the Practice has. Owner and Admin only.
*/
export async function loadAllTasks(fetcher: Fetcher, practiceId: string): Promise<EnrollmentTask[]> {
	const url = `${practicePath(practiceId)}/billing-setup/enrollment-tasks`;
	const tasks: EnrollmentTask[] = [];
	let cursor: string | undefined;
	do {
		const page = await read<TasksPage>(await fetcher(cursor ? `${url}?cursor=${encodeURIComponent(cursor)}` : url));
		tasks.push(...page.items);
		cursor = page.hasMore ? page.nextCursor : undefined;
	} while (cursor);
	return tasks;
}

/**
The tasks on one Staff member: the doula herself, an Owner or an Admin.
*/
export async function loadTasksOf(fetcher: Fetcher, practiceId: string, staffId: string): Promise<EnrollmentTask[]> {
	return read(await fetcher(`${practicePath(practiceId)}/staff/${staffId}/enrollment-tasks`));
}

export async function loadTask(fetcher: Fetcher, practiceId: string, taskId: string): Promise<EnrollmentTask> {
	return read(await fetcher(`${practicePath(practiceId)}/enrollment-tasks/${taskId}`));
}

/**
Sends the signed PDF; the task is closed when the clearinghouse takes it.
*/
export async function uploadSignedForm(fetcher: Fetcher, practiceId: string, taskId: string, file: File): Promise<EnrollmentTask> {
	const body = new FormData();
	body.append('file', file);
	return read(await fetcher(`${practicePath(practiceId)}/enrollment-tasks/${taskId}/document`, { method: 'POST', body }));
}

export async function reassignTask(fetcher: Fetcher, practiceId: string, taskId: string, staffId: string): Promise<EnrollmentTask> {
	return read(
		await fetcher(`${practicePath(practiceId)}/enrollment-tasks/${taskId}/assignee`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ staffId })
		})
	);
}
