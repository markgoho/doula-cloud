/**
 * A doula's Program enrollments and her New York Certification Statement
 * (#3468), and Claims' doulas-by-programs grid. See
 * api/internal/programenrollment.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readJson } from './readJson.js';

export type EnrollmentStatus = 'applied' | 'active' | 'ended';

export const STATUS_LABELS: Record<EnrollmentStatus, string> = {
	applied: 'Applied for',
	active: 'Active',
	ended: 'Ended'
};

export interface Enrollment {
	payerId: string;
	payerName: string;
	providerId: string;
	status: EnrollmentStatus;
	/**
	YYYY-MM-DD, empty when not set.
	*/
	effectiveFrom: string;
	revalidationDue: string;
	groupNpi: string;
}

export interface Program {
	payerId: string;
	name: string;
	plan: boolean;
	/**
	Asks for the group the doula is affiliated with, and for the Certification Statement.
	*/
	needsGroup: boolean;
}

export interface Certification {
	signedOn: string;
	dueOn: string;
}

export interface EnrollmentRecord {
	staffId: string;
	name: string;
	programs: Program[];
	enrollments: Enrollment[];
	certification: Certification;
	certificationRequired: boolean;
}

export interface EnrollmentInput {
	providerId: string;
	status: EnrollmentStatus;
	effectiveFrom: string;
	revalidationDue: string;
	groupNpi: string;
}

export interface Reason {
	code: string;
	text: string;
}

export interface GridCell {
	payerId: string;
	status: EnrollmentStatus | 'none';
	ready: boolean;
	reasons: Reason[];
}

export interface GridRow {
	staffId: string;
	name: string;
	cells: GridCell[];
	certification: Certification;
}

export interface Grid {
	today: string;
	columns: Program[];
	rows: GridRow[];
}

export function recordPath(practiceId: string, staffId: string): string {
	return `/api/practices/${practiceId}/staff/${staffId}/program-enrollments`;
}

async function read<T>(response: Response): Promise<T> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

export async function loadEnrollmentRecord(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string
): Promise<EnrollmentRecord> {
	return read(await fetcher(recordPath(practiceId, staffId)));
}

export async function loadGrid(fetcher: Fetcher, practiceId: string): Promise<Grid> {
	return read(await fetcher(`/api/practices/${practiceId}/billing-setup/program-enrollments`));
}

/**
The response of a save, left unread so the caller can turn a refusal into field errors.
*/
export function saveEnrollment(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string,
	payerId: string,
	input: EnrollmentInput
): Promise<Response> {
	return fetcher(`${recordPath(practiceId, staffId)}/${payerId}`, {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(input)
	});
}

export function saveCertification(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string,
	signedOn: string
): Promise<Response> {
	return fetcher(`/api/practices/${practiceId}/staff/${staffId}/certification-statement`, {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ signedOn })
	});
}

/**
What a grid cell says: ready, or the reasons joined, so a reader of the grid learns why without opening anything.
*/
export function cellSummary(cell: GridCell): string {
	return cell.ready ? 'Ready to bill' : cell.reasons.map((reason) => reason.text).join('. ');
}
