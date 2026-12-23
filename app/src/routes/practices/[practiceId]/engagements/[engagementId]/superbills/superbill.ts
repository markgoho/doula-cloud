import { apiFetchWithSession } from '#lib/api.js';
import { formatAddress, type AddressParts } from '#lib/contactDetails.js';
import { refusalError } from '#lib/formErrors.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { formatCalendarDay } from '#lib/dates.js';
import { formatMoney } from '#lib/money.js';
import { fetchBlob } from '#lib/blobDownload.js';
import { readRoute, routePath, routeRequest, type JsonRoute } from '#lib/bffRoute.js';
import type { BffRoutes } from '#lib/bff.generated.js';
import type {
	SuperbillDoulaOption,
	SuperbillDraftView,
	SuperbillLine,
	SuperbillListResponse,
	SuperbillPreviewResponse,
	SuperbillServiceType,
	SuperbillVisitLine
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
export type VisitLine = SuperbillVisitLine;
export type SuperbillList = SuperbillListResponse;
export type SuperbillPreview = SuperbillPreviewResponse;

export const VOID_REASON_LIMIT = 500;

const LIST = 'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills' as const;
const READ = 'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}' as const;
const CHECK = 'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/check' as const;
const PDF = 'GET /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/pdf' as const;
const START = 'POST /api/practices/{practiceId}/engagements/{engagementId}/superbills' as const;
const ISSUE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/issue' as const;
const VOID = 'POST /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/void' as const;
const SAVE_LINES = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/lines' as const;
const DELETE = 'DELETE /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}' as const;

const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function readSuperbill<R extends JsonRoute>(route: R, response: Response): Promise<BffRoutes[R]> {
	if (!response.ok) throw await refusalError(response);
	return readRoute(route, response);
}

export async function loadSuperbills(practiceId: string, engagementId: string): Promise<SuperbillList> {
	return readSuperbill(LIST, await apiFetchWithSession(routePath(LIST, { practiceId, engagementId })));
}

export async function loadSuperbill(practiceId: string, engagementId: string, superbillId: string): Promise<SuperbillDraft> {
	return readSuperbill(READ, await apiFetchWithSession(routePath(READ, { practiceId, engagementId, superbillId })));
}

export const downloadSuperbillPdf = (practiceId: string, engagementId: string, superbillId: string) =>
	fetchBlob(apiFetchWithSession, routePath(PDF, { practiceId, engagementId, superbillId }));

/**
Starts a draft Superbill; the new draft's id, or the refusal in words.
*/
export async function startSuperbill(
	practiceId: string,
	engagementId: string
): Promise<{ superbillId: string } | { refusal: string }> {
	const response = await apiFetchWithSession(...routeRequest(START, { practiceId, engagementId }));
	if (!response.ok) return { refusal: await apiErrorMessage(response) };
	return readRoute(START, response);
}

/**
Voids an issued Superbill; undefined when it went through, else the refusal in words.
*/
export async function voidSuperbill(
	practiceId: string,
	engagementId: string,
	superbillId: string,
	reason: string
): Promise<string | undefined> {
	const body = JSON.stringify({ reason: reason.trim() });
	const response = await apiFetchWithSession(
		...routeRequest(VOID, { practiceId, engagementId, superbillId }, { headers: JSON_HEADERS, body })
	);
	return response.ok ? undefined : apiErrorMessage(response);
}

/**
Removes a draft; undefined when it went through, else the refusal in words.
*/
export async function deleteSuperbillDraft(
	practiceId: string,
	engagementId: string,
	superbillId: string
): Promise<string | undefined> {
	const response = await apiFetchWithSession(...routeRequest(DELETE, { practiceId, engagementId, superbillId }));
	return response.ok ? undefined : apiErrorMessage(response);
}

export async function saveSuperbillLines(
	practiceId: string,
	engagementId: string,
	superbillId: string,
	lines: unknown
): Promise<SuperbillDraft> {
	const body = JSON.stringify(lines);
	const response = await apiFetchWithSession(
		...routeRequest(SAVE_LINES, { practiceId, engagementId, superbillId }, { headers: JSON_HEADERS, body })
	);
	return readSuperbill(SAVE_LINES, response);
}

export async function issueSuperbill(practiceId: string, engagementId: string, superbillId: string): Promise<SuperbillDraft> {
	const response = await apiFetchWithSession(...routeRequest(ISSUE, { practiceId, engagementId, superbillId }));
	return readSuperbill(ISSUE, response);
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
	return readSuperbill(CHECK, await apiFetchWithSession(routePath(CHECK, { practiceId, engagementId, superbillId })));
}

/**
The answer for an address: its lines joined, or NOT_ENTERED when every part is blank.
*/
export function addressAnswer(address: AddressParts): string {
	return formatAddress(address) || NOT_ENTERED;
}

/**
What the document will say about the Contract's price, or that it will not.
*/
export function contractPriceAnswers(draft: SuperbillDraft): { label: string; value: string }[] {
	const { contractPrice, contractPriceRefusal, includeContractPrice } = draft;
	const label = 'Contract price';
	if (!includeContractPrice) return contractPrice ? [{ label, value: 'Not included' }] : [];
	if (!contractPrice) return [{ label, value: contractPriceRefusal ?? 'Not included' }];
	return [
		{ label, value: formatMoney(contractPrice.priceCents, 'usd') },
		{ label: 'Contract price not paid', value: formatMoney(contractPrice.notPaidCents, 'usd') }
	];
}

export const HOURS_LABEL = 'Hours';
export const BIRTH_DATE_LABEL = 'Date of the birth';

const hasPostpartumLine = (draft: SuperbillDraft) => draft.lines.some((line) => line.serviceType === 'postpartum');

/**
What the document will say about the hours, or which lines have none. A row for a line with none names its Visit, so its Change can open it.
*/
export function hoursAnswers(draft: SuperbillDraft): { label: string; value: string; visitId?: string }[] {
	const { hours, includeHours } = draft;
	if (!includeHours) return hasPostpartumLine(draft) ? [{ label: HOURS_LABEL, value: 'Not included' }] : [];
	return [...hours.terms, ...hours.gaps.map((gap) => ({ label: `${HOURS_LABEL}, line ${gap.line + 1}`, value: gap.detail, visitId: gap.visitId }))];
}

/**
The date of the birth the document will print, or that it will not. Nothing at all where no live birth is recorded.
*/
export function birthDateAnswers(draft: SuperbillDraft): { label: string; value: string }[] {
	if (!draft.birthDate || !hasPostpartumLine(draft)) return [];
	return [{ label: BIRTH_DATE_LABEL, value: draft.includeBirthDate ? formatCalendarDay(draft.birthDate) : 'Not included' }];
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
