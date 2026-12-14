import { apiFetchWithSession } from '#lib/api.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { formatAddress, type AddressParts } from '#lib/contactDetails.js';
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
	voidedAt?: string;
	voidReason?: string;
	lineCount: number;
	totalCents: number;
}

export interface SuperbillList {
	items: SuperbillSummary[];
	hasMore: boolean;
	amountPaidCents: number;
	issuedChargesCents: number;
	outOfDate: boolean;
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
	{ value: '10', label: "10 Telehealth provided in patient's home" }
];

export const DIAGNOSIS_CODES: readonly { value: string; label: string }[] = [
	{ value: 'Z32.2', label: 'Z32.2 Childbirth instruction' },
	{ value: 'Z32.3', label: 'Z32.3 Childcare instruction' },
	{ value: 'Z33.1', label: 'Z33.1 Pregnant state, incidental' },
	{ value: 'Z39.2', label: 'Z39.2 Routine postpartum follow-up' }
];

export const VOID_REASON_LIMIT = 500;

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
What a void asks of the reason before it is sent, or nothing when it is fit to send.
*/
export function voidReasonFault(reason: string): string | undefined {
	if (!reason.trim()) return 'Say why this Superbill is being voided';
	if ([...reason.trim()].length > VOID_REASON_LIMIT) return `Use ${VOID_REASON_LIMIT} characters or fewer for the reason`;
	return undefined;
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

export interface SuperbillClient {
	givenName: string;
	familyName?: string;
	dateOfBirth?: string;
	addressLine1?: string;
	addressLine2?: string;
	addressLocality?: string;
	addressRegion?: string;
	addressPostalCode?: string;
}

export interface SuperbillProvider {
	billingName?: string;
	addressLine1?: string;
	addressLine2?: string;
	addressLocality?: string;
	addressRegion?: string;
	addressPostalCode?: string;
	phone?: string;
	ein?: string;
	npi?: string;
}

export interface SuperbillPreview {
	draft: SuperbillDraft;
	client: SuperbillClient;
	provider: SuperbillProvider;
}

export const NOT_ENTERED = 'Not entered';

export const NPI_REFUSAL_LINE = 'An insurer is likely to refuse it.';

export async function loadPreview(practiceId: string, engagementId: string, superbillId: string): Promise<SuperbillPreview> {
	return readJSON(await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}/check`));
}

/**
The answer for an address: its lines joined, or NOT_ENTERED when every part is blank.
*/
export function addressAnswer(address: AddressParts): string {
	return formatAddress(address) || NOT_ENTERED;
}

/**
Each doula named on a draft, once, in the order the lines name them.
*/
export function namedDoulas(lines: SuperbillLine[]): { staffId: string; name: string; npi?: string }[] {
	const seen = new Map<string, { staffId: string; name: string; npi?: string }>();
	for (const line of lines) {
		if (line.staffId && !seen.has(line.staffId)) {
			seen.set(line.staffId, { staffId: line.staffId, name: line.staffName ?? 'A doula', npi: line.staffNpi });
		}
	}
	return seen.values().toArray();
}

/**
Everything the document will lack, in words. None of it blocks issuing.
*/
export function missingItems(preview: SuperbillPreview): string[] {
	const items: string[] = [];
	for (const doula of namedDoulas(preview.draft.lines)) {
		if (!doula.npi) items.push(`${doula.name} has no NPI. ${NPI_REFUSAL_LINE}`);
	}
	if (!preview.client.dateOfBirth) items.push("The Client's date of birth is missing.");
	if (formatAddress(preview.client) === '') {
		items.push("The Client's address is missing.");
	}
	const { provider } = preview;
	const billing: [string | undefined, string][] = [
		[provider.billingName, 'name'],
		[provider.addressLine1, 'address'],
		[provider.phone, 'phone number'],
		[provider.ein, 'EIN']
	];
	for (const [value, word] of billing) {
		if (!value) items.push(`The Practice's billing ${word} is missing.`);
	}
	return items;
}

/**
What an issue that was refused says: the refusal's own sentence.
*/
export async function refusalMessage(response: Response): Promise<string> {
	const parsed = await parseRefusal(response, { opaque5xx: false });
	return parsed.message ?? parsed.text;
}
