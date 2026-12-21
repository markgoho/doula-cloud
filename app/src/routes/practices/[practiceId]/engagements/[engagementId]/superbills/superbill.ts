import { apiFetchWithSession } from '#lib/api.js';
import { formatAddress, type AddressParts } from '#lib/contactDetails.js';
import { refusalError } from '#lib/formErrors.js';
import { readRoute } from '#lib/bffRoute.js';
import type { BffRoutes } from '#lib/bff.generated.js';
import type {
	SuperbillDoulaOption,
	SuperbillDraftView,
	SuperbillLine,
	SuperbillListResponse,
	SuperbillPreviewResponse,
	SuperbillServiceType
} from '#lib/bff.generated.js';

export type {
	SuperbillClient,
	SuperbillLine,
	SuperbillOption,
	SuperbillOptions,
	SuperbillProvider,
	SuperbillStatus,
	SuperbillSummary
} from '#lib/bff.generated.js';

export type ServiceType = SuperbillServiceType;
export type SuperbillDoula = SuperbillDoulaOption;
export type SuperbillDraft = SuperbillDraftView;
export type SuperbillList = SuperbillListResponse;
export type SuperbillPreview = SuperbillPreviewResponse;

export const VOID_REASON_LIMIT = 500;

export function superbillsPath(practiceId: string, engagementId: string): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}/superbills`;
}

type SuperbillReadRoute =
	| 'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills'
	| 'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}'
	| 'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/check';

async function readSuperbill<R extends SuperbillReadRoute>(route: R, response: Response): Promise<BffRoutes[R]> {
	if (!response.ok) throw await refusalError(response);
	return readRoute(route, response);
}

export async function loadSuperbills(practiceId: string, engagementId: string): Promise<SuperbillList> {
	return readSuperbill(
		'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills',
		await apiFetchWithSession(superbillsPath(practiceId, engagementId))
	);
}

export async function loadSuperbill(practiceId: string, engagementId: string, superbillId: string): Promise<SuperbillDraft> {
	return readSuperbill(
		'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}',
		await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}`)
	);
}

export function voidReasonFault(reason: string): string | undefined {
	if (!reason.trim()) return 'Say why this Superbill is being voided';
	if ([...reason.trim()].length > VOID_REASON_LIMIT) return `Use ${VOID_REASON_LIMIT} characters or fewer for the reason`;
	return undefined;
}

export function dollarsToCents(text: string): number | undefined {
	const match = /^\$?(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text.trim());
	if (!match) return undefined;
	return Number(match[1]) * 100 + Number((match.at(2) ?? '').padEnd(2, '0'));
}

export function centsToDollars(cents: number): string {
	return (cents / 100).toFixed(2);
}

export const NOT_ENTERED = 'Not entered';

export const NPI_REFUSAL_LINE = 'An insurer is likely to refuse it.';

export async function loadPreview(practiceId: string, engagementId: string, superbillId: string): Promise<SuperbillPreview> {
	return readSuperbill(
		'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/check',
		await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}/check`)
	);
}

/**
The answer for an address: its lines joined, or NOT_ENTERED when every part is blank.
*/
export function addressAnswer(address: AddressParts): string {
	return formatAddress(address) || NOT_ENTERED;
}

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
