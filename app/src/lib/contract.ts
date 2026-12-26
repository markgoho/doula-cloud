/**
 * A Client's Draft/Sent/Signed/Voided Contract for an Engagement -- a
 * snapshot of the Practice's Contract Template prose taken at creation,
 * plus whatever merge field values Staff has filled in. This module holds
 * the load/create/save orchestration for the Engagement view's Contract
 * section, decoupled from SvelteKit and the DOM so it can be
 * unit-tested directly -- mirrors planInstance.ts.
 */
import { dayParts } from './dayParts.js';
import type { Fetcher } from './fetcher.js';

import { DATE_MERGE_FIELDS, MERGE_FIELDS } from './contractTemplate.js';
import { dueParts, type DueParts } from './client.js';
import { formatCalendarDay } from './dates.js';
import { setDoulaNarrowing, type DoulaNarrowing } from './doulaNarrowing.js';
import { refusalError, RefusalError } from './formErrors.js';
import { fetchBlob } from './blobDownload.js';
import type { ContractTerms } from './contractTerms.js';
import type { SentDays } from './sentPeriod.js';
import { readRoute, readRouteAlso, routePath, routeRequest } from './bffRoute.js';
import type {
	ContractSoldAs,
	ApierrCode,
	ContractListItem as BffContractListItem,
	ContractReminder as BffContractReminder,
	ContractResponse as BffContractResponse,
	ContractsInvoicesChangedConflict,
	ContractsEarlierContract,
	ContractsListResponse,
	ContractsVoidRequestAwaitingItem,
	ContractsVoidRequestsAwaitingResponse,
	ContractsVoidRequestSummary,
	ReminderDelivery as BffReminderDelivery,
	ReminderWithheld
} from './bff.generated.js';

export type ReminderDelivery = BffReminderDelivery;
export type RemindWithheld = ReminderWithheld;
export type ContractReminder = BffContractReminder;
export type Contract = BffContractResponse;
export type EarlierContract = ContractsEarlierContract;
export type VoidRequestSummary = ContractsVoidRequestSummary;
export type ContractListItem = BffContractListItem;
export type ContractsPage = ContractsListResponse;

/** The "price" merge field key is reserved: the Go BFF resolves it from
 * the Practice's rate card at creation time and never accepts it back
 * through PutContractHandler (#967's AC -- "never a value a person fills
 * in on the Contract form"). ContractForm renders every other merge
 * field as an editable input; the filled prose (ContractView, fillProse)
 * still shows price wherever the Practice's own template asks for it. */
const RESERVED_MERGE_FIELD_KEY = 'price';

/** mergeFields with the reserved price key removed, for ContractForm's
 * own editable-field list -- price has nothing to edit. */
export function editableMergeFields(mergeFields: string[]): string[] {
	return mergeFields.filter((key) => key !== RESERVED_MERGE_FIELD_KEY);
}

/** values with the reserved price key removed, for a PUT request body --
 * PutContractHandler refuses a request that carries price at all (#967),
 * so a caller building a full-replacement Values map from a Contract
 * already loaded (whose values always carry price resolved, per
 * withResolvedPrice) must strip it back out before saving, or the whole
 * save 400s. */
export function editableValues(values: Record<string, string>): Record<string, string> {
	return Object.fromEntries(Object.entries(values).filter(([key]) => key !== RESERVED_MERGE_FIELD_KEY));
}

/** Merge field keys among mergeFields whose entry in values is absent,
 * empty, or whitespace-only -- mirrors the Go BFF's own Send precondition
 * (contracts.missingMergeFieldKeys, #258). Used to block the Staff-side
 * Send control before a round trip and to name which fields still need
 * filling in. */
export function missingMergeFieldKeys(mergeFields: string[], values: Record<string, string>): string[] {
	return mergeFields.filter((key) => (values[key] ?? '').trim() === '');
}

/** Maps a merge field key (e.g. "client_name") to its display label (e.g.
 * "Client name"), sourced from contractTemplate.ts's MERGE_FIELDS list.
 * Falls back to the raw key for a placeholder not in that list -- prose
 * is free text, so a Practice Owner can put in an ad hoc token. */
export function mergeFieldLabel(key: string): string {
	const entry = MERGE_FIELDS.find((f) => f.token === `{{${key}}}`);
	return entry?.label ?? key;
}

/** Matches a {{merge_field_key}} placeholder in Contract prose -- mirrors
 * the Go BFF's mergeFieldPattern (api/internal/contracts/contract.go). */
export const mergeFieldPattern = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Substitutes every {{merge_field_key}} placeholder in prose with its
 * filled value, leaving an unfilled placeholder blank -- the read-only
 * Client-portal Contract view's "filled Contract text" is this, not the
 * raw prose. */
export function fillProse(prose: string, values: Record<string, string>): string {
	return prose.replaceAll(mergeFieldPattern, (_match, key: string) => fillValue(key, values[key] ?? ''));
}

const isoDay = /^\d{4}-\d{2}-\d{2}$/;

/** What one merge field prints as -- mirrors the BFF's fillValue
 * (api/internal/contracts/pdf.go) so the signed PDF says the same: a date
 * field holding a real YYYY-MM-DD day reads as a calendar day ("Oct 27,
 * 2026", #2222), and anything else prints as it was entered. */
function fillValue(key: string, value: string): string {
	if (!DATE_MERGE_FIELDS.has(key) || !isoDay.test(value)) return value;
	const [year, month, day] = dayParts(value);
	const date = new Date(year, month - 1, day);
	if (date.getMonth() !== month - 1 || date.getDate() !== day) return value;
	return formatCalendarDay(value);
}

const CLIENT_READ = 'GET /api/portal/engagements/{engagementId}/contract' as const;
const CLIENT_PDF = 'GET /api/portal/engagements/{engagementId}/contract/pdf' as const;
const CLIENT_OPEN = 'POST /api/portal/engagements/{engagementId}/contract/open' as const;
const CLIENT_SIGN = 'POST /api/portal/engagements/{engagementId}/contract/sign' as const;
const READ = 'GET /api/practices/{practiceId}/engagements/{engagementId}/contract' as const;
const SOLD_AS = 'GET /api/practices/{practiceId}/engagements/{engagementId}/contract/sold-as' as const;
const PDF = 'GET /api/practices/{practiceId}/engagements/{engagementId}/contract/pdf' as const;
const CREATE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract' as const;
const SAVE = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/contract' as const;
const SEND = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/send' as const;
const REMIND = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/remind' as const;
const TAKE_BACK = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/take-back' as const;
const VOID = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void' as const;
const VOID_REQUEST = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void-request' as const;
const DECLINE_VOID_REQUEST =
	'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void-request/{requestId}/decline' as const;
const LIST = 'GET /api/practices/{practiceId}/contracts' as const;
const SEARCH = 'POST /api/practices/{practiceId}/contracts/list' as const;
const VOID_REQUESTS = 'GET /api/practices/{practiceId}/contracts/void-requests' as const;
const VOID_REQUESTS_SEARCH = 'POST /api/practices/{practiceId}/contracts/void-requests/list' as const;

/** Loads the sent/signed/voided Contract for engagementId from the
 * Client-portal route, or null if none has been sent yet (a 404 from
 * ClientGetContractHandler -- a Draft Contract 404s the same way, since
 * it's unreachable from this role) -- mirrors planInstance.ts's
 * loadClientBirthPlan, distinguishing "not yet sent" (null) from the
 * caller's own "not yet loaded" (undefined) state. Throws with the
 * response body text on any other non-2xx response. */
export async function loadClientContract(fetcher: Fetcher, engagementId: string): Promise<Contract | null> {
	const response = await fetcher(routePath(CLIENT_READ, { engagementId }));
	if (response.status === 404) {
		// eslint-disable-next-line unicorn/no-null
		return null;
	}
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(CLIENT_READ, response);
}

/** Loads the Contract for engagementId, or undefined if none has been
 * created yet (a 404 from GetContractHandler) -- callers use that to show
 * a "Create" control instead of the fill-out form. Throws with the
 * response body text on any other non-2xx response. */
export async function loadContract(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<Contract | undefined> {
	const response = await fetcher(routePath(READ, { practiceId, engagementId }));
	if (response.status === 404) {
		return undefined;
	}
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(READ, response);
}

/** Which ways the Practice sells the care on engagementId, with no rate and
 * no price: what a contractor reads instead of the rate card (#4389). */
export async function loadContractSoldAs(fetcher: Fetcher, practiceId: string, engagementId: string): Promise<ContractSoldAs> {
	const response = await fetcher(routePath(SOLD_AS, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SOLD_AS, response);
}

/** Downloads the Signed PDF for engagementId's Contract from the
 * Client-portal route (#302) -- a Blob, not JSON, so the caller turns it
 * into an object URL and drives the browser's own download, mirroring
 * engagementDetail.ts's downloadAttachment. Throws with the response
 * body text on a non-2xx response (e.g. not yet signed). */
export async function downloadClientSignedContractPdf(fetcher: Fetcher, engagementId: string): Promise<Blob> {
	return fetchBlob(fetcher, routePath(CLIENT_PDF, { engagementId }));
}

/** Downloads the Signed PDF for engagementId's Contract from the Practice
 * route (#302) -- Owner, Admin, and an employed Doula per ADR-0008's
 * money row as amended by #282, refused for a contractor. Mirrors
 * downloadClientSignedContractPdf above. Throws with the response body
 * text on a non-2xx response. */
export async function downloadSignedContractPdf(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<Blob> {
	return fetchBlob(fetcher, routePath(PDF, { practiceId, engagementId }));
}

/** Creates the Draft Contract for engagementId, snapshotting the
 * Practice's current Contract Template prose server-side. Throws with the
 * response body text on a non-2xx response (e.g. the Practice has no
 * template yet, or a Contract already exists for this Engagement). */
export async function createContract(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	terms?: ContractTerms
): Promise<Contract> {
	const response = await fetcher(
		...routeRequest(
			CREATE,
			{ practiceId, engagementId },
			terms && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ terms }) }
		)
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(CREATE, response);
}

/**
The code a save or a signature is refused with where the Contract moved after it was read.
*/
export const CONTRACT_CHANGED: ApierrCode = 'CONTRACT_CHANGED';

export interface ContractChange {
	values: Record<string, string>;
	terms?: ContractTerms;
	/**
	The Draft's `revision` as it was read, so a save never undoes one it did not see.
	*/
	revision?: string;
}

/** Replaces the full merge field Values map of the Contract for
 * engagementId -- PUT is a full replacement, not a merge, so callers must
 * pass every value they want kept, not just the one that changed -- and,
 * where they are given, how its care is sold. Only succeeds while the
 * Contract is still a Draft. */
export async function saveContractValues(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	change: ContractChange
): Promise<Contract> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId, engagementId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(change)
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SAVE, response);
}

/** Transitions the Contract for engagementId from Draft to Sent --
 * one-way, and only while it's still a Draft (a non-Draft Contract 409s).
 * Triggers a content-free push notification to the Client server-side.
 * Throws with the response body text on a non-2xx response. */
export async function sendContract(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<Contract> {
	const response = await fetcher(...routeRequest(SEND, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SEND, response);
}

/** Tells the BFF the Client has her Sent Contract on screen. A GET is
 * preloaded, so only this POST records the open. Throws on a non-2xx. */
export async function openContract(fetcher: Fetcher, engagementId: string): Promise<void> {
	const response = await fetcher(...routeRequest(CLIENT_OPEN, { engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
}

/** Emails the Client of the Sent Contract for engagementId a reminder
 * (#2951), leaving it Sent. The BFF refuses, in a sentence to print as it
 * is, a Contract that is not Sent, a Client the reminder cannot reach, and
 * a Client already emailed about a Contract today. Throws with that
 * message on a non-2xx response. */
export async function remindContract(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<Contract> {
	const response = await fetcher(...routeRequest(REMIND, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(REMIND, response);
}

/**
Turns a Sent Contract back into a Draft (#4718), Owner and Admin only.
Throws with the refusal on a non-2xx response, a Contract the Client has just signed among them.
*/
export async function takeBackContract(fetcher: Fetcher, practiceId: string, engagementId: string): Promise<Contract> {
	const response = await fetcher(...routeRequest(TAKE_BACK, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(TAKE_BACK, response);
}

/** What became of a reminder's mail, in the words a Staff reader gets
 * after the time (#2978). A sent one needs none. */
export function reminderDeliveryWords(delivery: ReminderDelivery): string {
	if (delivery === 'queued') return 'on its way';
	return delivery === 'not_delivered' ? "didn't arrive" : '';
}

/** What held today's mail, which the day Remind returns (canRemindOn)
 * completes (#2986): a reminder, or the Contract being sent (#4045). */
export const EMAILED_TODAY_SENTENCES: Record<Extract<RemindWithheld, 'emailed_today' | 'reminded_today'>, string> = {
	emailed_today: 'The Client was emailed about a Contract today.',
	reminded_today: 'The Client was emailed a reminder today.'
};

/** Why Remind is not offered, in a few words for a table cell and as the
 * sentence a record or a card has room for (#2981). A reminder held only
 * for today's mail says the day instead, which the caller knows. */
export const REMIND_WITHHELD_WORDS: Record<Exclude<RemindWithheld, keyof typeof EMAILED_TODAY_SENTENCES>, { label: string; sentence: string; toEngagement?: true }> = {
	on_its_way: { label: 'Sending', sentence: 'A reminder is already on its way to the Client.' },
	not_invited: {
		label: 'Invite',
		toEngagement: true,
		sentence: "The Client hasn't set up Client sign-in yet, so a reminder has nowhere to go. Invite the Client to sign in first."
	},
	invite_lost: {
		label: 'Re-invite',
		toEngagement: true,
		sentence: 'The Client’s invitation to sign in is no longer open, so a reminder has nowhere to go. Invite the Client to sign in again first.'
	},
	// An Invoice's reason alone: a Contract's reminder carries the invitation.
	not_joined: { label: 'Invited', toEngagement: true, sentence: "The Client hasn't accepted the invitation to sign in yet, so a reminder has nowhere to go." },
	no_access: {
		label: 'No access',
		toEngagement: true,
		sentence: "The Client can't sign in, so a reminder has nowhere to go. Client sign-in on the Engagement says why."
	},
	merged: { label: 'Joined', sentence: 'This Client record was joined with another, so there is nobody to remind here.' }
};

/** A signature either went through, or was refused because the Contract is
 * not the one that was on the screen (#4240); `contract` is then the one to
 * read again. */
export interface SignResult {
	hasChanged: boolean;
	contract: Contract;
}

/** Signs the sent Contract for engagementId -- transitions it to signed,
 * one-way, and only while it's still sent (a non-sent Contract 409s).
 * `shown` is the Contract on the screen, which the signature names; the BFF
 * derives signed_at and the signer's IP itself. Throws with the response
 * body text on any other non-2xx response. */
export async function signContract(
	fetcher: Fetcher,
	engagementId: string,
	shown: Pick<Contract, 'id' | 'version'>,
	fullLegalName: string,
	isAttestation: boolean
): Promise<SignResult> {
	const response = await fetcher(
		...routeRequest(CLIENT_SIGN, { engagementId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				fullLegalName,
				attestation: isAttestation,
				contractId: shown.id,
				version: shown.version
			})
		})
	);
	if (!response.ok) {
		const refusal = await refusalError(response.clone());
		if (refusal.code !== CONTRACT_CHANGED) throw refusal;
		const { conflict } = await readRouteAlso(CLIENT_SIGN, response);
		return { hasChanged: true, contract: conflict };
	}
	return { hasChanged: false, contract: await readRoute(CLIENT_SIGN, response) };
}

export function contractVersionKey(contract: Pick<Contract, 'id' | 'version'>): string {
	return `${contract.id}:${contract.version}`;
}

/** Transitions the Contract for engagementId from Signed to Voided --
 * one-way and terminal, and only while it's still signed (a non-signed
 * Contract 409s). Staff create a fresh Draft afterward via createContract
 * to capture updated terms; there is no amendment/addendum entity. Throws
 * with the response body text on a non-2xx response. */
export async function voidContract(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	invoiceIds: readonly string[] = []
): Promise<Contract> {
	const chosen = invoiceIds.length > 0 ? jsonInit({ invoiceIds }) : {};
	const response = await fetcher(...routeRequest(VOID, { practiceId, engagementId }, chosen));
	if (!response.ok) {
		const refusal = await refusalError(response.clone());
		if (refusal.code !== INVOICES_CHANGED) throw refusal;
		const { conflict } = await readRouteAlso(VOID, response);
		throw new InvoicesChangedRefusal(refusal, conflict);
	}
	return readRoute(VOID, response);
}

const INVOICES_CHANGED: ApierrCode = 'INVOICES_CHANGED';

/**
 * A void refused because an Invoice it named was paid, voided or written off,
 * or has a payment on its way, since the list was read (#4433).
 */
export class InvoicesChangedRefusal extends RefusalError {
	readonly conflict: ContractsInvoicesChangedConflict;

	constructor(refusal: RefusalError, conflict: ContractsInvoicesChangedConflict) {
		super(refusal.message, refusal.details, refusal.status, refusal.code);
		this.conflict = conflict;
	}
}

const jsonInit = (body: unknown): RequestInit => ({
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify(body)
});

async function postReason(
	fetcher: Fetcher,
	request: [path: string, init?: RequestInit],
	route: typeof VOID_REQUEST | typeof DECLINE_VOID_REQUEST
): Promise<Contract> {
	const response = await fetcher(...request);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(route, response);
}

/** Asks for engagementId's Signed Contract to be voided (#971) -- what a
 * Doula does instead of voiding it herself, which #970 refuses her.
 * Only succeeds while the Contract is signed, and only once per
 * requester at a time (a second ask while the first is still open
 * 409s). Throws with the response body text on a non-2xx response. */
export async function requestContractVoid(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	reason: string
): Promise<Contract> {
	return postReason(fetcher, routeRequest(VOID_REQUEST, { practiceId, engagementId }, jsonInit({ reason })), VOID_REQUEST);
}

/** Declines one open void request against engagementId's Contract (#971)
 * -- an Owner or an Admin's other answer to a Doula's ask, distinct from
 * granting it (voidContract above). Only succeeds while requestId names
 * a still-open request. Throws with the response body text on a non-2xx
 * response. */
export async function declineContractVoidRequest(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	requestId: string,
	reason: string
): Promise<Contract> {
	return postReason(
		fetcher,
		routeRequest(DECLINE_VOID_REQUEST, { practiceId, engagementId, requestId }, jsonInit({ reason })),
		DECLINE_VOID_REQUEST
	);
}

export type ContractsView = 'not-signed' | 'draft' | 'sent' | 'signed' | 'voided' | 'billable' | 'current' | 'all';
export type ContractOrder = '' | 'oldest' | 'newest' | 'client';


export interface ContractsQuery {
	view: ContractsView;
	order: ContractOrder;
	isMine: boolean;
	doula: string;
	search?: string;
	days?: SentDays;
}

export type AwaitingVoidRequest = ContractsVoidRequestAwaitingItem;
export type VoidRequestsPage = ContractsVoidRequestsAwaitingResponse;

/**
 * The first page of the void requests, with the narrowing it was read under,
 * which every later page asks for again.
 */
export type VoidRequestsData = VoidRequestsPage & DoulaNarrowing;

export const CONTRACTS_READ = 'app:contracts';

/**
 * The groups the Contracts screen draws, in the order it draws them: what
 * still needs doing, then what is done, then what was undone. Each is its own
 * read, so a later page of one never lands inside another.
 */
export const CONTRACT_GROUPS = ['not-signed', 'signed', 'voided'] as const;
export type ContractGroup = (typeof CONTRACT_GROUPS)[number];

export const contractGroupLabels: Readonly<Record<ContractGroup, string>> = {
	'not-signed': 'Not signed',
	signed: 'Signed',
	voided: 'Voided'
};

export type ContractGroupPages = Record<ContractGroup, ContractsPage>;

/**
 * The first page of every group, read together, with the narrowing the
 * address named (Mine, one Doula), which every later page asks for again.
 */
export interface ContractGroupsData {
	groups: ContractGroupPages;
	isMine: boolean;
	doula: string;
}

export interface ContractGroupsScope {
	isMine: boolean;
	doula: string;
	search?: string;
}

export async function loadContractGroups(fetcher: Fetcher, practiceId: string, scope: ContractGroupsScope): Promise<ContractGroupPages> {
	const pages = await Promise.all(
		CONTRACT_GROUPS.map((view) => loadPracticeContracts(fetcher, practiceId, { view, order: '', ...scope }))
	);
	return Object.fromEntries(CONTRACT_GROUPS.map((group, index) => [group, pages[index]])) as ContractGroupPages;
}

/**
 * The short line under a name in the list: how long a Contract has waited,
 * or the day it was signed or voided.
 */
export function contractRowLine(
	contract: Pick<ContractListItem, 'status' | 'daysWaiting' | 'steppedOn' | 'voidRequested'>,
	formatDay: (day: string) => string
): string {
	if (contract.status === 'draft') return 'Draft';
	if (contract.status === 'sent') return contract.daysWaiting !== undefined && contract.daysWaiting > 0 ? `Waiting ${daysWaitingWords(contract.daysWaiting)}` : 'Sent today';
	if (contract.voidRequested) return 'Void requested';
	return `${contractStatusWord(contract.status)} ${formatDay(contract.steppedOn)}`;
}

/**
Who took the Contract's current step, and the verb for it (#2958): a Draft was made, a Sent or Signed one was sent, a Voided one voided.
*/
export function contractStepper(
	contract: Pick<ContractListItem, 'status' | 'madeByName' | 'sentByName' | 'voidedByName'>
): { verb: 'Made' | 'Sent' | 'Voided'; name: string } | undefined {
	const [verb, name] =
		contract.status === 'draft'
			? (['Made', contract.madeByName] as const)
			: (contract.status === 'voided'
				? (['Voided', contract.voidedByName] as const)
				: (['Sent', contract.sentByName] as const));
	return name ? { verb, name } : undefined;
}

export const ERASURE_VOID_WORDS = 'Voided because the Client was erased';

export function contractsSearch(query: ContractsQuery): URLSearchParams {
	const search = new URLSearchParams();
	if (query.view !== 'not-signed') search.set('view', query.view);
	if (query.order) search.set('order', query.order);
	if (query.isMine) search.set('mine', 'true');
	if (query.doula) search.set('doula', query.doula);
	if (query.days) {
		search.set('sentFrom', query.days.from);
		search.set('sentTo', query.days.to);
	}
	return search;
}

/**
The signed Contracts with something left to bill, by Client (#4728). A search by name finds every
Contract that is not voided, so a Client who can't be billed yet is found with the reason.
*/
export function loadBillableContracts(fetcher: Fetcher, practiceId: string, search = ''): Promise<ContractsPage> {
	return loadPracticeContracts(fetcher, practiceId, { view: search ? 'current' : 'billable', order: '', isMine: false, doula: '', search });
}

/**
One page of the Contracts list. A search or a cursor goes in the body of a POST: either can hold a Client's name, and a URL is logged (#2954, #4011).
*/
export async function loadPracticeContracts(
	fetcher: Fetcher,
	practiceId: string,
	query: ContractsQuery,
	cursor?: string
): Promise<ContractsPage> {
	const search = query.search ?? '';
	const isInBody = Boolean(search || cursor);
	const response = isInBody
		? await fetcher(
				...routeRequest(SEARCH, { practiceId }, {
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						view: query.view === 'not-signed' ? '' : query.view,
						order: query.order,
						doula: query.doula,
						mine: query.isMine,
						search,
						...(query.days && { sentFrom: query.days.from, sentTo: query.days.to }),
						cursor: cursor ?? ''
					})
				})
			)
		: await fetcher(routePath(LIST, { practiceId }, contractsSearch(query)));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(isInBody ? SEARCH : LIST, response);
}

export function voidRequestsSearch(narrowing: DoulaNarrowing): URLSearchParams {
	const query = new URLSearchParams();
	setDoulaNarrowing(query, narrowing);
	return query;
}

export async function loadPracticeVoidRequests(
	fetcher: Fetcher,
	practiceId: string,
	narrowing: DoulaNarrowing,
	cursor?: string,
	search = ''
): Promise<VoidRequestsPage> {
	const query = voidRequestsSearch(narrowing);
	if (cursor) query.set('cursor', cursor);
	const response = search
		? await fetcher(
				...routeRequest(VOID_REQUESTS_SEARCH, { practiceId }, {
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ doula: narrowing.doula, mine: narrowing.isMine, search, cursor: cursor ?? '' })
				})
			)
		: await fetcher(routePath(VOID_REQUESTS, { practiceId }, query));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(search ? VOID_REQUESTS_SEARCH : VOID_REQUESTS, response);
}

// api/internal/contracts.MaxVoidRequestReasonRunes, counted in characters: a void
// request's reason and its decline reason.
export const VOID_REQUEST_REASON_LIMIT = 120;

export function isVoidRequestReasonTooLong(reason: string): boolean {
	return [...reason.trim()].length > VOID_REQUEST_REASON_LIMIT;
}

export function daysAgoWords(daysAgo: number): string {
	if (daysAgo <= 0) return 'today';
	return `${daysAgo}\u{A0}${daysAgo === 1 ? 'day' : 'days'}\u{A0}ago`;
}

const STATUS_WORDS = { draft: 'Draft', sent: 'Sent', signed: 'Signed', voided: 'Voided' } as const;

export function contractStatusWord(status: ContractListItem['status']): string {
	return STATUS_WORDS[status];
}

export function signedContractFilename(clientName: string): string {
	const slug = clientName
		.normalize('NFD')
		.replaceAll(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-+|-+$/g, '');
	return slug ? `signed-contract-${slug}.pdf` : 'signed-contract.pdf';
}

export function signedPdfDownloadedWords(clientName: string): string {
	return `Downloaded the Signed PDF for ${clientName}.`;
}

export function careWhen(line: Parameters<typeof dueParts>[0], timeZone: string, formatDay: (day: string) => string): DueParts {
	const parts = dueParts(line, timeZone, formatDay);
	return parts.postpartum ? { ...parts, lead: 'Born', postpartum: '' } : parts;
}

export function daysWaitingWords(days: number): string {
	return `${days} ${days === 1 ? 'day' : 'days'}`;
}

