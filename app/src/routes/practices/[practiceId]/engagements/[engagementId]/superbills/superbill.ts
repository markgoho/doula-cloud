import { apiFetchWithSession } from '#lib/api.js';
import { formatAddress, type AddressParts } from '#lib/contactDetails.js';
import { refusalError } from '#lib/formErrors.js';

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

export interface SuperbillOption {
	value: string;
	label: string;
}

export interface SuperbillDoula {
	staffId: string;
	name: string;
}

/**
Everything the prepare screen offers and starts a new line from, as the API sends it.
*/
export interface SuperbillOptions {
	serviceTypes: SuperbillOption[];
	placesOfService: SuperbillOption[];
	diagnosisCodes: SuperbillOption[];
	procedureCodes: string[];
	doulas: SuperbillDoula[];
	defaults: { serviceType: ServiceType; procedureCode: string; placeOfService: string; diagnosisCode: string };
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
	options: SuperbillOptions;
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
	amountPaidCents: number;
	issuedChargesCents: number;
	outOfDate: boolean;
}

export const VOID_REASON_LIMIT = 500;

export function superbillsPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/superbills`;
}

async function readJSON<Body>(response: Response): Promise<Body> {
	if (!response.ok) throw await refusalError(response);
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

export interface SuperbillClient extends AddressParts {
	givenName: string;
	familyName?: string;
	dateOfBirth?: string;
}

export interface SuperbillProvider extends AddressParts {
	billingName?: string;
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
