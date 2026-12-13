import { apiFetchWithSession } from '#lib/api.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { parseRefusal } from '#lib/formErrors.js';

export type ServiceType = 'prenatal' | 'labor_and_birth' | 'postpartum';
export type SuperbillStatus = 'draft' | 'issued' | 'voided';

export interface SuperbillLine {
	lineId: string;
	visitId?: string;
	serviceDate: string;
	serviceType: ServiceType;
	procedureCode: string;
	modifier?: string;
	minutes?: number;
	units: number;
	placeOfService: string;
	diagnosisCode: string;
	chargeCents: number;
	staffId?: string;
	staffName?: string;
	staffNpi?: string;
	staffCertification?: string;
}

export interface SuperbillDraft {
	superbillId: string;
	engagementId: string;
	status: SuperbillStatus;
	reference?: string;
	createdAt: string;
	lines: SuperbillLine[];
	amountPaidCents: number;
	onLinesCents: number;
	onOtherSuperbillsCents: number;
	leftCents: number;
}

export interface SuperbillSummary {
	superbillId: string;
	status: SuperbillStatus;
	reference?: string;
	createdAt: string;
	issuedAt?: string;
	lineCount: number;
	totalCents: number;
}

export interface SuperbillList {
	items: SuperbillSummary[];
	hasMore: boolean;
	amountPaidCents: number;
}

export const SERVICE_TYPES: readonly { value: ServiceType; label: string }[] = [
	{ value: 'prenatal', label: 'Prenatal visit' },
	{ value: 'labor_and_birth', label: 'Labor and birth support' },
	{ value: 'postpartum', label: 'Postpartum visit' }
];

export const PLACES_OF_SERVICE: readonly { value: string; label: string }[] = [
	{ value: '12', label: '12 Home' },
	{ value: '21', label: '21 Inpatient hospital' },
	{ value: '25', label: '25 Birthing center' },
	{ value: '11', label: '11 Office' },
	{ value: '10', label: '10 Telehealth in the home' }
];

export const DIAGNOSIS_CODES: readonly { value: string; label: string }[] = [
	{ value: 'Z32.2', label: 'Z32.2 Childbirth instruction' },
	{ value: 'Z32.3', label: 'Z32.3 Childcare instruction' },
	{ value: 'Z33.1', label: 'Z33.1 Pregnant state, incidental' },
	{ value: 'Z39.2', label: 'Z39.2 Routine postpartum follow-up' }
];

export const SUGGESTED_PROCEDURE_CODES = ['T1032', 'T1033', 'S9445', '99600', '59899'];

export function superbillsPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/superbills`;
}

async function readJSON<Body>(response: Response): Promise<Body> {
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return response.json();
}

export async function loadSuperbills(practiceId: string, engagementId: string): Promise<SuperbillList> {
	return readJSON(await apiFetchWithSession(superbillsPath(practiceId, engagementId)));
}

export async function loadSuperbill(practiceId: string, engagementId: string, superbillId: string): Promise<SuperbillDraft> {
	return readJSON(
		await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}`)
	);
}

/**
The words a refused save is shown in: the first thing the refusal says about a field, else its message.
*/
export async function refusalText(response: Response): Promise<string> {
	const parsed = await parseRefusal(response, { opaque5xx: false });
	return Object.values(parsed.details ?? {})[0] ?? parsed.message ?? parsed.text;
}

/**
Whole dollars and cents, as typed, to cents. Undefined when the text is not an amount.
*/
export function dollarsToCents(text: string): number | undefined {
	const match = /^\$?(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text.trim());
	if (!match) return undefined;
	return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function centsToDollars(cents: number): string {
	return (cents / 100).toFixed(2);
}
