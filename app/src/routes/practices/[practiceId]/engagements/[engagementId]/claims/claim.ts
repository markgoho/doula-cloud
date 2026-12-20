import { apiFetchWithSession } from '#lib/api.js';
import { refusalError } from '#lib/formErrors.js';
import { isAmbientContractor, isDoula, isOwner, isOwnerOrAdmin, type RoleSession } from '#lib/roles.js';
import { readJson } from '#lib/readJson.js';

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
	| 'cannot_send_again'
	| 'voided';

export function claimBadgeVariant(state: ClaimState): 'success' | 'warning' | 'error' | 'neutral' | 'accent' {
	if (state === 'paid') return 'success';
	if (state === 'paid_in_part' || state === 'not_sent') return 'warning';
	if (['not_accepted', 'not_paid', 'cannot_send_again'].includes(state)) return 'error';
	if (state === 'with_payer') return 'accent';
	return 'neutral';
}

export interface ClaimStanding {
	state: ClaimState;
	label: string;
	since?: string;
	reason: string;
	action?: { code: 'send' | 'send_again' | 'refile' | 'check_status' | 'correct'; text: string };
	deadline?: { label: string; date: string };
	correctionsLeft?: number;
	canVoid?: boolean;
	paidCents?: number;
	expectedCents: number;
}

export type NamedField = 'code' | 'units' | 'placeOfService' | 'diagnosis' | 'rendering' | 'serviceDate' | 'client';

export interface ClaimCorrection {
	ofVersion: number;
	namedField?: NamedField;
	namedBecause?: string;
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
	correction?: ClaimCorrection;
}

export interface ClaimSummary {
	claimId: string;
	version: number;
	status: 'draft' | 'frozen';
	lineCount: number;
	createdAt: string;
	firstServiceDate: string;
	lastServiceDate: string;
	expectedCents?: number;
	statusState: ClaimState;
	statusLabel: string;
	statusSince?: string;
}

export type VisitReasonCode = 'not_yet' | 'not_yours' | 'on_claim' | 'on_superbill' | 'no_payer' | 'payer_not_billable';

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

/**
Where a field the payer named is fixed when it is not one a line holds: the send reads each from where it lives.
*/
export const namedFieldHelp: Partial<Record<NamedField, string>> = {
	code: 'The code comes from the rates file for this service, so it changes there, not on the line.',
	rendering: "Add or correct the Doula's NPI on the Doula's Staff account. The send uses what it holds then.",
	serviceDate: "The date comes from the Visit. Correct the Visit's date, then send.",
	client: "Correct the Client's details on the Payer, then send."
};

export const placesOfService = [
	{ value: '11', label: '11, office' },
	{ value: '12', label: '12, home' },
	{ value: '21', label: '21, inpatient hospital' },
	{ value: '22', label: '22, outpatient hospital' },
	{ value: '25', label: '25, birthing center' }
];

export const diagnoses = ['Z32.2', 'Z32.3'];

export interface ClaimProblemLink {
	href: string;
	label: string;
}

/**
Where a reason a Claim cannot be sent is settled, for a person who may open
it: the server's code says which reason it is, never its words. Only an Owner
accepts the agreement; an Owner or Admin reaches the payer enrollment; whoever
may record who pays checks eligibility. Anyone else gets no link.
*/
export function problemLink(
	code: string,
	session: RoleSession,
	hrefs: { billingSetup: string; payer: string }
): ClaimProblemLink | undefined {
	if (code === 'claims_agreement_required' && isOwner(session)) return { href: hrefs.billingSetup, label: 'Open Billing setup' };
	if (code === 'enrollment_not_live' && isOwnerOrAdmin(session)) return { href: hrefs.billingSetup, label: 'Open payer enrollment' };
	if (code === 'payer_not_confirmed' && !isAmbientContractor(session) && (isOwnerOrAdmin(session) || isDoula(session))) {
		return { href: hrefs.payer, label: 'Check eligibility' };
	}
	return undefined;
}

export function claimsPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/claims`;
}

export async function loadClaim(practiceId: string, engagementId: string, claimId: string): Promise<ClaimDraft> {
	const response = await apiFetchWithSession(`${claimsPath(practiceId, engagementId)}/${claimId}`);
	if (!response.ok) throw await refusalError(response);
	return readJson(response);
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
