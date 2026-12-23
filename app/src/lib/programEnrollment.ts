/**
 * A doula's Program enrollments and her New York Certification Statement
 * (#3468), and Claims' doulas-by-programs grid. See
 * api/internal/programenrollment.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type {
	ProgramenrollmentBiller,
	ProgramenrollmentCell,
	ProgramenrollmentCertification,
	ProgramenrollmentEnrollment,
	ProgramenrollmentGrid,
	ProgramenrollmentGridRow,
	ProgramenrollmentProgram,
	ProgramenrollmentReason,
	ProgramenrollmentRecord,
	ProgramenrollmentStatus
} from './bff.generated.js';

export type EnrollmentStatus = ProgramenrollmentStatus;

export const STATUS_LABELS: Record<EnrollmentStatus, string> = {
	applied: 'Applied for',
	active: 'Active',
	ended: 'Ended'
};

export type Enrollment = ProgramenrollmentEnrollment;
export type Program = ProgramenrollmentProgram;
export type Certification = ProgramenrollmentCertification;
export type EnrollmentRecord = ProgramenrollmentRecord;

export interface EnrollmentInput {
	providerId: string;
	status: EnrollmentStatus;
	effectiveFrom: string;
	revalidationDue: string;
	groupNpi: string;
}

export type Reason = ProgramenrollmentReason;
export type GridCell = ProgramenrollmentCell;
export type GridRow = ProgramenrollmentGridRow;
export type Grid = ProgramenrollmentGrid;
export type Biller = ProgramenrollmentBiller;

const NOT_ON_FILE = 'Not on file';

/**
Who a Practice's Claims go out under, as rows: a group, or a doula by name, and the billing NPI that says so.
*/
export function billerRows(biller: Biller): { label: string; value: string }[] {
	const billsAs = { individual: `Individual doula, ${biller.name}`, group: 'Group', unknown: 'Not known yet' }[biller.billsAs];
	return [
		{ label: 'Bills as', value: billsAs },
		{ label: 'Billing NPI', value: biller.npi || NOT_ON_FILE }
	];
}

/**
billerRows for one doula, with that doula's own NPI beside the billing NPI it is compared with.
*/
export function billerRowsFor(record: Pick<EnrollmentRecord, 'biller' | 'name' | 'npi'>): { label: string; value: string }[] {
	return [...billerRows(record.biller), { label: `NPI for ${record.name}`, value: record.npi || NOT_ON_FILE }];
}

const RECORD = 'GET /api/practices/{practiceId}/staff/{staffId}/program-enrollments' as const;
const GRID = 'GET /api/practices/{practiceId}/billing-setup/program-enrollments' as const;

const SAVE_ENROLLMENT = 'PUT /api/practices/{practiceId}/staff/{staffId}/program-enrollments/{payerId}' as const;
const ADD_CERTIFICATION = 'PUT /api/practices/{practiceId}/staff/{staffId}/certification-statement' as const;
const REMOVE_CERTIFICATION = 'DELETE /api/practices/{practiceId}/staff/{staffId}/certification-statement/{signedOn}' as const;
const ADD_GROUP_CERTIFICATION = 'PUT /api/practices/{practiceId}/billing-setup/certification-statement' as const;
const REMOVE_GROUP_CERTIFICATION = 'DELETE /api/practices/{practiceId}/billing-setup/certification-statement/{signedOn}' as const;

export async function loadEnrollmentRecord(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string
): Promise<EnrollmentRecord> {
	const response = await fetcher(...routeRequest(RECORD, { practiceId, staffId }));
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return readRoute(RECORD, response);
}

export async function loadGrid(fetcher: Fetcher, practiceId: string): Promise<Grid> {
	const response = await fetcher(...routeRequest(GRID, { practiceId }));
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return readRoute(GRID, response);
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
	return fetcher(
		...routeRequest(SAVE_ENROLLMENT, { practiceId, staffId, payerId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		})
	);
}

const signed = (signedOn: string): RequestInit => ({
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify({ signedOn })
});

export function addCertification(fetcher: Fetcher, practiceId: string, staffId: string, signedOn: string): Promise<Response> {
	return fetcher(...routeRequest(ADD_CERTIFICATION, { practiceId, staffId }, signed(signedOn)));
}

export function removeCertification(fetcher: Fetcher, practiceId: string, staffId: string, signedOn: string): Promise<Response> {
	return fetcher(...routeRequest(REMOVE_CERTIFICATION, { practiceId, staffId, signedOn }));
}

export function addGroupCertification(fetcher: Fetcher, practiceId: string, signedOn: string): Promise<Response> {
	return fetcher(...routeRequest(ADD_GROUP_CERTIFICATION, { practiceId }, signed(signedOn)));
}

export function removeGroupCertification(fetcher: Fetcher, practiceId: string, signedOn: string): Promise<Response> {
	return fetcher(...routeRequest(REMOVE_GROUP_CERTIFICATION, { practiceId, signedOn }));
}

/**
What a grid cell says: ready, or the reasons joined, so a reader of the grid learns why without opening anything.
*/
export function cellSummary(cell: GridCell): string {
	return cell.ready ? 'Ready to bill' : cell.reasons.map((reason) => reason.text).join('. ');
}
