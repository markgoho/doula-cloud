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

export interface ClaimSubmission {
	status: 'sending' | 'sent' | 'not_sent' | 'failed';
	requestedAt: string;
	requestedByName?: string;
	answeredAt?: string;
	notSentReasons?: string[];
	timelyBy?: string;
	canSendAgain: boolean;
	eligibilityOverriddenByName?: string;
	eligibilityOverriddenAt?: string;
}

export type ClaimState =
	| 'not_sent'
	| 'not_accepted'
	| 'with_payer'
	| 'paid'
	| 'paid_in_part'
	| 'not_paid'
	| 'cannot_send_again';

export interface ClaimStanding {
	state: ClaimState;
	label: string;
	reason: string;
	action?: { code: 'send' | 'send_again' | 'refile' | 'check_status' | 'correct'; text: string };
	deadline?: { label: string; date: string };
	correctionsLeft?: number;
	paidCents?: number;
	expectedCents: number;
}

export interface ClaimDraft {
	claimStatus: ClaimStanding;
	claimId: string;
	engagementId: string;
	version: number;
	frequencyCode: string;
	status: 'draft' | 'frozen';
	lines: ClaimLine[];
	problems: ClaimProblem[];
	warnings: string[];
	enrollmentPending: boolean;
	submission?: ClaimSubmission;
}

export interface ClaimSummary {
	claimId: string;
	version: number;
	status: 'draft' | 'frozen';
	lineCount: number;
	createdAt: string;
	statusState: ClaimState;
	statusLabel: string;
}

export type VisitReasonCode = 'not_yours' | 'on_claim' | 'on_superbill' | 'no_payer' | 'payer_not_billable';

export interface ClaimVisitOption {
	visitId: string;
	serviceDate: string;
	renderingStaffId: string;
	renderingName: string;
	minutes?: number;
	payerName?: string;
	pickable: boolean;
	reasonCode?: VisitReasonCode;
	reason?: string;
}

export function claimsPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/claims`;
}

export async function loadClaim(practiceId: string, engagementId: string, claimId: string): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(`${claimsPath(practiceId, engagementId)}/${claimId}`);
	if (!response.ok) throw await refusalError(response);
	return response.json();
}

export async function loadClaims(practiceId: string, engagementId: string): Promise<ClaimSummary[]> {
	const response = await apiFetchWithSession(claimsPath(practiceId, engagementId));
	if (!response.ok) throw await refusalError(response);
	return ((await response.json()) as { items: ClaimSummary[] }).items;
}

export async function loadClaimVisits(practiceId: string, engagementId: string): Promise<ClaimVisitOption[]> {
	const response = await apiFetchWithSession(`${claimsPath(practiceId, engagementId)}/visits`);
	if (!response.ok) throw await refusalError(response);
	return ((await response.json()) as { items: ClaimVisitOption[] }).items;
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
