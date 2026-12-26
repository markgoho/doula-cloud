/**
 * The Engagement Request screen's own orchestration (#496, ADR-0017):
 * "Add care for her" -- the ask off the Client detail hub, wired to
 * api/internal/engagementrequest.RequestHandler. Decoupled from SvelteKit
 * and the DOM, the same seam client.ts and clientDetail.ts use.
 */

import type { Fetcher } from './fetcher.js';

import { refusalError } from './formErrors.js';
import type { FormError } from './formErrors.js';
import type {
	BffRoutes,
	EngagementrequestApproveResponse,
	EngagementrequestDetailResponse,
	EngagementrequestDoulasResponse,
	EngagementrequestListResponse,
	EngagementrequestMineItem,
	EngagementrequestMineResponse,
	EngagementrequestRequestDoula,
	EngagementrequestRequestResponse,
	EngagementrequestSameBirthResponse
} from './bff.generated.js';
import { readRoute, readRouteAlso, routePath, routeRequest } from './bffRoute.js';

const DOULAS = 'GET /api/practices/{practiceId}/engagement-request-doulas' as const;
const REQUEST = 'POST /api/practices/{practiceId}/clients/{clientId}/engagement-requests' as const;
const DETAIL = 'GET /api/practices/{practiceId}/engagement-requests/{requestId}' as const;
const APPROVE = 'POST /api/practices/{practiceId}/engagement-requests/{requestId}/approve' as const;
const LIST = 'GET /api/practices/{practiceId}/engagement-requests' as const;
const SEEN = 'PUT /api/practices/{practiceId}/my-engagement-requests/seen' as const;
const MINE = 'GET /api/practices/{practiceId}/my-engagement-requests' as const;

/** The body a new Request submits: the kind and due date the requester
 * states as part of the ask, an optional note, and who the Doula is --
 * ADR-0017's "the requester describes the work; the approver does not
 * amend it". Mirrors the Go BFF's RequestBody.
 *
 * `doulaStaffId` is the one Doula she names (#1596): an employee, or a
 * Doula who holds Owner or Admin under each Employment type (#1625). It
 * is left out for "No Doula", which the BFF reads as nobody named. The
 * form refuses the submit until she has answered, so leaving it out is
 * always her answer and never a question she skipped. */
export interface NewEngagementRequest {
	kind: 'birth' | 'postpartum';
	dueDate: string;
	note: string;
	doulaStaffId?: string;
	/**
	This care is for another birth than the one the Client already has care for, so it is its own Credit (ADR-0090).
	*/
	differentBirth?: boolean;
}

/** One answer the Start work form offers to "Who is the Doula?",
 * mirroring the Go BFF's engagementrequest.RequestDoula. */
export type RequestDoula = EngagementrequestRequestDoula;

/** The form's whole list (engagementrequest.DoulasResponse): each person
 * this reader may name, herself first, and whether she is the only Doula
 * at the Practice -- the one case in which her answer is selected when
 * the form opens (ADR-0017's amendment on #1515). The server computes
 * that fact, because a plain Doula's list holds herself alone at a
 * Practice of any size. */
export type RequestDoulas = EngagementrequestDoulasResponse;

/** Loads who this reader may name as the Doula on a new Request
 * (engagementrequest.DoulasHandler). Throws with the response body text
 * on a refusal, mirroring loadApprovalDetail. */
export async function loadRequestDoulas(fetcher: Fetcher, practiceId: string): Promise<RequestDoulas> {
	const response = await fetcher(...routeRequest(DOULAS, { practiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(DOULAS, response);
}

/** The value the "No Doula" option carries on the form. A staff id
 * is a UUID, so this can never be one. */
export const NO_DOULA_YET = 'none';

/** The label of the "No Doula" answer, on the form, on the approval
 * screen, and on the Clients list's line for an Engagement with no
 * Doula on it (#1597), so an Owner reads on the list what she answered
 * on the form. GLOSSARY.md lists "Assignment" under Avoid for an
 * Attachment, so it is never "No Doula assigned". */
export const NO_DOULA_YET_LABEL = 'No Doula';

/** The options of "Who is the Doula?", in the order ADR-0017 gives them:
 * the person at the form first, her label ending "(you)"; then the rest
 * in the order the server sent them; "No Doula" last. The server
 * already puts the reader first, so this marks her and reorders nothing. */
export function doulaOptions(doulas: RequestDoula[], selfStaffId: string): { value: string; label: string }[] {
	return [
		...doulas.map(({ staffId, name }) => ({
			value: staffId,
			label: staffId === selfStaffId ? `${name} (you)` : name
		})),
		{ value: NO_DOULA_YET, label: NO_DOULA_YET_LABEL }
	];
}

/**
 * The most Doulas "Who is the Doula?" asks as radios (#2034). Past it the
 * question is a select: the brief's Miller's Law and Choice Overload rule
 * is nothing past about seven before it is broken up, and GOV.UK's Radios
 * guidance sends a long list to a select. Fifteen radios, the typical
 * Practice, made the form a 2,000px page.
 */
export const DOULA_RADIOS_MAX = 7;

/**
 * Whether the roster is long enough for the select (#2034).
 */
export function isDoulaSelect(doulas: readonly unknown[]): boolean {
	return doulas.length > DOULA_RADIOS_MAX;
}

/**
 * The select's options (#2034): the person at the form, then "No Doula
 * yet", then everybody else. The radios keep "No Doula" last because
 * every radio is on screen; a select folds the list behind a control, so
 * the two answers the pre-selection departure rests on (her own name and
 * "No Doula", docs/design/govuk-alignment.md) come first, where the
 * list opens. An Admin who is not a Doula has no "(you)" row.
 */
export function doulaSelectOptions(doulas: RequestDoula[], selfStaffId: string): { value: string; label: string }[] {
	const options = doulaOptions(doulas, selfStaffId);
	const noDoula = options.at(-1)!;
	const people = options.slice(0, -1);
	const self = people.filter((option) => option.value === selfStaffId);
	const others = people.filter((option) => option.value !== selfStaffId);
	return [...self, noDoula, ...others];
}

/** The answer selected when the form opens: the reader herself where she
 * is the only Doula at the Practice, and nothing in every other case. */
export function initialDoulaAnswer(doulas: RequestDoulas, selfStaffId: string): string {
	return doulas.callerIsOnlyDoula ? selfStaffId : '';
}

/** RequestResponse, mirrored. `state` is "pending" for the ordinary path,
 * or "approved" with `engagementId` set when the requester already held
 * approval authority herself and ADR-0017's solo-Practice collapse fired.
 * `warning` carries the second-live-Engagement signal, ADR-0017's "warns,
 * never refuses". */
export type EngagementRequestOutcome = EngagementrequestRequestResponse;

/** The two shapes `requestEngagement` can settle to. A 402 -- an empty
 * balance on the collapsed Owner/Admin path, `billing.ErrNoCreditsRemaining`
 * -- is not a thrown error: it is an expected outcome this screen has a
 * real next step for (an inline Buy Credits path), the same discriminated-
 * union treatment client.ts's `EditClientResult` gives a 409 match
 * conflict. A 409 for a birth the Client already has care for is another:
 * its next step is the care that is there (ADR-0090). */
export type RequestEngagementResult = Settled<EngagementRequestOutcome>;

type Settled<Outcome> =
	| { noCredits: false; sameBirth?: undefined; outcome: Outcome }
	| { noCredits: false; sameBirth: SameBirth }
	| { noCredits: true };

export type SameBirth = EngagementrequestSameBirthResponse;

const SAME_BIRTH = 'SAME_BIRTH';

/**
The refusal of care for a birth that has care, as an entry that leads to it.
*/
export function sameBirthRefusal(care: SameBirth, name: string, href: string): FormError {
	const act = care.status === 'completed' ? 'Reopen it and add to it' : 'Add to it';
	return { message: `${name} already has care for this birth. ${act}, with no Credit.`, href };
}

async function outcomeOrNoCredits<R extends typeof REQUEST | typeof APPROVE>(
	route: R,
	response: Response
): Promise<Settled<BffRoutes[R]>> {
	if (response.status === 402) {
		return { noCredits: true };
	}
	if (!response.ok) {
		const refusal = await refusalError(response.clone());
		if (refusal.code === SAME_BIRTH) return { noCredits: false, sameBirth: await readRouteAlso(route, response) };
		throw refusal;
	}
	return { noCredits: false, outcome: await readRoute(route, response) };
}

/** Opens an Engagement Request for one Client
 * (api/internal/engagementrequest.RequestHandler). Throws with the response
 * body text on any refusal but an empty balance -- a contractor's 403, a
 * validation 400, or the one-pending-per-kind 409 -- mirroring
 * loadClientDetail's error-surfacing convention. A 402 decodes into
 * `{ noCredits: true }` instead. */
export async function requestEngagement(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	request: NewEngagementRequest
): Promise<RequestEngagementResult> {
	const [path, init] = routeRequest(REQUEST, { practiceId, clientId }, {
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(request)
	});
	return outcomeOrNoCredits(REQUEST, await fetcher(path, init));
}

/** The approval screen's read (#502), mirroring the Go BFF's
 * engagementrequest.DetailResponse. `balance` travels beside
 * `balanceAfter` so the screen can offer Buy Credits before an approval
 * that would fail; `balanceAfter` is honestly negative on an empty
 * balance. */
export type ApprovalDetail = EngagementrequestDetailResponse;

/** ApproveResponse, mirrored -- the Engagement approval created, and the
 * second-live-Engagement warning it carries at the approver's seat. */
export type ApprovalOutcome = EngagementrequestApproveResponse;

/** The two shapes `approveRequest` can settle to, the same discriminated
 * union `requestEngagement` gives a 402: an empty balance is an expected
 * outcome with a real next step (Buy Credits), not a thrown error. */
export type ApproveRequestResult = Settled<ApprovalOutcome>;

/** Loads one pending Request's full approval context
 * (engagementrequest.DetailHandler). Throws with the response body text
 * on any refusal -- a Doula's 403, an unknown id's 404, or the 409 a
 * Request somebody already decided answers with -- mirroring
 * loadClientDetail's error-surfacing convention. */
export async function loadApprovalDetail(
	fetcher: Fetcher,
	practiceId: string,
	requestId: string
): Promise<ApprovalDetail> {
	const response = await fetcher(...routeRequest(DETAIL, { practiceId, requestId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(DETAIL, response);
}

/** Approves a pending Request (engagementrequest.ApproveHandler): the one
 * act that creates an Engagement and spends the Credit. A 402 decodes
 * into `{ noCredits: true }` rather than throwing. */
export async function approveRequest(
	fetcher: Fetcher,
	practiceId: string,
	requestId: string
): Promise<ApproveRequestResult> {
	return outcomeOrNoCredits(APPROVE, await fetcher(...routeRequest(APPROVE, { practiceId, requestId })));
}

/** Refuses a pending Request (engagementrequest.RefuseHandler). The
 * reason is required -- the endpoint 400s without one and
 * engagement_requests_refusal_reason refuses the row -- so the screen
 * asks for it before it ever calls this. */
export async function refuseRequest(
	fetcher: Fetcher,
	practiceId: string,
	requestId: string,
	reason: string
): Promise<void> {
	const response = await fetcher(
		...routeRequest('POST /api/practices/{practiceId}/engagement-requests/{requestId}/refuse', { practiceId, requestId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason })
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
}

/** Withdraws the caller's own pending Request (engagementrequest.WithdrawHandler,
 * #504). ADR-0017: withdraw is the requester's own route out of a typo,
 * so the Client detail hub calls this only when she made the ask
 * herself -- the endpoint enforces that same rule server-side
 * (`requested_by = $1`) and 403s a requester mismatch it is asked to
 * trust anyway. Throws with the response body text on a refusal, the
 * same convention every other write in this module follows -- a 403 a
 * stale page still let through, or the 409 a Request somebody else
 * already decided answers with. */
export async function withdrawRequest(fetcher: Fetcher, practiceId: string, requestId: string): Promise<void> {
	const response = await fetcher(
		...routeRequest('POST /api/practices/{practiceId}/engagement-requests/{requestId}/withdraw', { practiceId, requestId })
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
}

/*
 * Where an approver was when she ran out of Credits. Stripe's Checkout
 * success and cancel URLs are hardcoded to the Billing page
 * (billing/stripe_api_client.go), so there is no server-side way to carry
 * a return-to URL through the purchase. sessionStorage carries it
 * instead: the approval screen remembers its own address the moment an
 * empty balance is discovered, the Billing page offers the way back, and
 * the approval screen forgets it again the next time it is opened. Every
 * access is wrapped, because sessionStorage throws in a private window
 * with site data blocked and losing the shortcut is far smaller than
 * losing the screen.
 *
 * Outside ADR-0059's guard (#1934), because it is an address of ours with two
 * ids in it and no Client field: `typedForms.ts` is for what a person typed.
 */
const APPROVAL_RETURN_KEY = 'engagement-request-approval-return';

/**
 * Remembers the approval screen to come back to after buying Credits.
 */
export function rememberApprovalReturn(href: string): void {
	try {
		sessionStorage.setItem(APPROVAL_RETURN_KEY, href);
	} catch {
		// Best effort: Buy Credits still works, she navigates back herself.
	}
}

/**
 * The approval screen waiting for a decision, if there is one.
 */
export function readApprovalReturn(): string {
	try {
		return sessionStorage.getItem(APPROVAL_RETURN_KEY) ?? '';
	} catch {
		return '';
	}
}

/** Forgets the remembered approval screen -- called by that screen itself
 * on its way in, so the way back is never offered to somebody who has
 * already taken it. */
export function forgetApprovalReturn(): void {
	try {
		sessionStorage.removeItem(APPROVAL_RETURN_KEY);
	} catch {
		// Nothing left to clean up if storage was never reachable.
	}
}

/** One row of the pending-Request inbox (#503), mirroring the Go BFF's
 * engagementrequest.ListItem. The Client's name arrives already resolved
 * -- the inbox names her, it does not print her record -- and `requestId`
 * is what the row links to, the approval screen being addressed by the
 * Request id alone. */
export type PendingRequestItem = EngagementrequestListResponse['items'][number];

/**
 * One page of the inbox, in docs/api-design.md section 4's envelope.
 */
export type PendingRequestPage = EngagementrequestListResponse;

/** Lists every pending Request at the Practice, oldest first
 * (engagementrequest.ListHandler) -- one page at a time, `cursor`
 * resuming where the last page stopped. Throws with the response body
 * text on a refusal, mirroring loadApprovalDetail. */
export async function loadPendingRequests(
	fetcher: Fetcher,
	practiceId: string,
	cursor = ''
): Promise<PendingRequestPage> {
	const response = await fetcher(routePath(LIST, { practiceId }, cursor ? new URLSearchParams({ cursor }) : undefined));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(LIST, response);
}

/*
 * The two screens either side of a Request -- the inbox and the approval
 * screen -- read a kind the same way, so the word it prints lives here
 * rather than in whichever of them was written first. The dates they
 * both print moved to `dates.ts` once the Client portal needed them too
 * (#505).
 */

/** The label a kind reads as, falling back to the raw enum value so an
 * enum this build has not met yet still prints something. */
export function kindLabel(kind: string): string {
	return { birth: 'Birth', postpartum: 'Postpartum' }[kind] ?? kind;
}

/**
 * One of each kind, birth first, so every screen lists two kinds in one order.
 */
export function kindsBirthFirst(kinds: readonly string[]): string[] {
	return [...new Set(kinds)].toSorted((a, b) => Number(b === 'birth') - Number(a === 'birth'));
}

/** One of the reader's own Requests on the Overview (#3157), mirroring the
 * Go BFF's engagementrequest.MineItem. */
export type MyRequest = EngagementrequestMineItem;

export type MyRequests = EngagementrequestMineResponse;

/** Loads the reader's own Requests, waiting and lately decided
 * (engagementrequest.MineHandler). Throws with the refusal text. */
export async function loadMyRequests(fetcher: Fetcher, practiceId: string): Promise<MyRequests> {
	const response = await fetcher(...routeRequest(MINE, { practiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(MINE, response);
}

/** Tells the BFF the reader has read her decisions up to the newest new one
 * shown, so none is marked new again. Best effort: a failure only means
 * the marks show once more. */
export async function markMyRequestsSeen(
	fetcher: Fetcher,
	practiceId: string,
	items: readonly MyRequest[]
): Promise<void> {
	const decided = items.filter((item) => item.isNew && Boolean(item.decidedAt)).map((item) => item.decidedAt!);
	if (decided.length === 0) return;
	const through = decided.toSorted((a, b) => Date.parse(b) - Date.parse(a))[0];
	await fetcher(
		...routeRequest(SEEN, { practiceId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ through }) })
	);
}
