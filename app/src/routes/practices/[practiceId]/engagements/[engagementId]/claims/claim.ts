import { apiFetchWithSession } from '#lib/api.js';
import { refusalError } from '#lib/formErrors.js';

export interface ClaimLimit {
	kind: 'count' | 'minimum-minutes';
	max?: number;
	per?: string;
	min?: number;
}

export interface ClaimLine {
	lineId: string;
	visitId: string;
	serviceDate: string;
	serviceId: 'perinatal' | 'birth';
	procedureCode: string;
	modifiers: string[];
	units: number;
	placeOfService: string;
	diagnosisCode: string;
	renderingStaffId: string;
	renderingName: string;
	renderingNpi?: string;
	minutes?: number;
	payerName: string;
	region: string;
	regionPlace?: string;
	rateCents?: number;
	expectedCents?: number;
	rateEffectiveFrom?: string;
	limits: ClaimLimit[];
	practitionerAttestedAt?: string;
	practitionerAttestedByName?: string;
	timelyBy?: string;
	daysLeft?: number;
}

export interface ClaimProblem {
	code: string;
	text: string;
	lineId?: string;
	overridable?: boolean;
}

export interface ClaimDraft {
	claimId: string;
	engagementId: string;
	version: number;
	frequencyCode: string;
	status: 'draft' | 'frozen';
	lines: ClaimLine[];
	problems: ClaimProblem[];
	warnings: string[];
	enrollmentPending: boolean;
}

export function claimsPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/claims`;
}

export async function loadClaim(practiceId: string, engagementId: string, claimId: string): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(`${claimsPath(practiceId, engagementId)}/${claimId}`);
	if (!response.ok) throw await refusalError(response);
	return response.json();
}

/**
The words a line's limits are shown as, from the rates file the API read them from.
*/
export function limitWords(limit: ClaimLimit): string {
	if (limit.kind === 'minimum-minutes') return `At least ${limit.min} minutes`;
	return `Up to ${limit.max} per ${limit.per}`;
}

export function daysLeftWords(daysLeft: number): string {
	if (daysLeft < 0) return 'Past the filing window';
	if (daysLeft === 0) return 'Last day to send in time is today';
	return `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left to send in time`;
}
