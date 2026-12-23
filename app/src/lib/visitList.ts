/**
 * The list a Client and a Doula keep for the next Visit (#3934), read and
 * written from both sides. The wire shapes are `api/internal/visitlist`.
 *
 * Every act needs a signal and queues nothing (ADR-0059, position 4): a
 * dropped connection reads as `CONNECTION_PROBLEM`, and what was typed stays.
 */

import type { ApierrCode, VisitlistItem, VisitlistPortalItem, VisitlistPortalList } from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import { formatInstantThisYear } from './dates.js';
import type { EngagementReference } from './engagementDetail.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { sendKeyed } from './keyedSend.js';

export const MAX_ITEM_TEXT = 200;
export const NO_ITEM_TEXT = 'Enter an item';
export const LONG_ITEM_TEXT = 'Use 200 characters or fewer';

export type PortalVisitList = VisitlistPortalList;

/**
One item as `VisitList` draws it. `facts` are the lines under its words: who added it, and who marked it done.
*/
export interface ListedItem {
	id: string;
	text: string;
	isDone: boolean;
	facts: string[];
	canChange: boolean;
	canMarkDone: boolean;
}

/**
Thrown when the item or the list is no longer as the screen shows it: it was changed, removed or marked done elsewhere, or no Visit is to come.
*/
export class ListMovedOn extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ListMovedOn';
	}
}

const LIST_MOVED_ON = new Set<string | undefined>(['NOT_FOUND', 'CONFLICT', 'FAILED_PRECONDITION'] satisfies ApierrCode[]);

async function send(fetcher: Fetcher, request: Parameters<Fetcher>, input?: unknown): Promise<Response> {
	const response = await sendKeyed(fetcher, request, input);
	if (response.ok) return response;
	const refusal = await refusalError(response);
	if (LIST_MOVED_ON.has(refusal.code)) throw new ListMovedOn(refusal.message);
	throw refusal;
}

const READ = 'GET /api/portal/engagements/{engagementId}/visit-list' as const;
const ADD = 'POST /api/portal/engagements/{engagementId}/visit-list' as const;
const CHANGE = 'PUT /api/portal/engagements/{engagementId}/visit-list/{itemId}' as const;
const REMOVE = 'DELETE /api/portal/engagements/{engagementId}/visit-list/{itemId}' as const;
const STAFF_ADD = 'POST /api/practices/{practiceId}/engagements/{engagementId}/visit-list' as const;
const STAFF_CHANGE = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/visit-list/{itemId}' as const;
const STAFF_REMOVE = 'DELETE /api/practices/{practiceId}/engagements/{engagementId}/visit-list/{itemId}' as const;
const STAFF_DONE = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/visit-list/{itemId}/done' as const;

export async function loadVisitList(fetcher: Fetcher, engagementId: string): Promise<PortalVisitList> {
	const response = await fetcher(routePath(READ, { engagementId }));
	if (!response.ok) throw await refusalError(response);
	return readRoute(READ, response);
}

export async function addPortalItem(fetcher: Fetcher, engagementId: string, text: string): Promise<VisitlistPortalItem> {
	const response = await send(fetcher, routeRequest(ADD, { engagementId }), { text });
	return readRoute(ADD, response);
}

export async function changePortalItem(
	fetcher: Fetcher,
	engagementId: string,
	itemId: string,
	words: { text: string; was: string }
): Promise<VisitlistPortalItem> {
	const response = await send(fetcher, routeRequest(CHANGE, { engagementId, itemId }), words);
	return readRoute(CHANGE, response);
}

export async function removePortalItem(fetcher: Fetcher, engagementId: string, itemId: string): Promise<void> {
	await send(fetcher, routeRequest(REMOVE, { engagementId, itemId }));
}

export async function addStaffItem(fetcher: Fetcher, reference: EngagementReference, text: string): Promise<void> {
	await send(fetcher, routeRequest(STAFF_ADD, reference), { text });
}

export async function changeStaffItem(
	fetcher: Fetcher,
	reference: EngagementReference,
	itemId: string,
	words: { text: string; was: string }
): Promise<void> {
	await send(fetcher, routeRequest(STAFF_CHANGE, { ...reference, itemId }), words);
}

export async function removeStaffItem(fetcher: Fetcher, reference: EngagementReference, itemId: string): Promise<void> {
	await send(fetcher, routeRequest(STAFF_REMOVE, { ...reference, itemId }));
}

export async function markItemDone(fetcher: Fetcher, reference: EngagementReference, itemId: string): Promise<void> {
	await send(fetcher, routeRequest(STAFF_DONE, { ...reference, itemId }));
}

/**
The Client's list. Only an open item the Client added can be changed or removed; `hasEnded` leaves removing alone.
*/
export function portalItems(list: PortalVisitList): ListedItem[] {
	return list.items.map((item) => ({
		id: item.itemId,
		text: item.text,
		isDone: item.isDone,
		facts: [`Added by ${item.isYours ? 'you' : item.addedBy}`],
		canChange: item.isYours && !item.isDone,
		canMarkDone: false
	}));
}

/**
The list as the signed-in Staff member reads it. Only an open item they added themselves can be changed or removed.
*/
export function staffItems(items: readonly VisitlistItem[], timeZone: string, readerStaffId: string): ListedItem[] {
	return items.map((item) => ({
		id: item.itemId,
		text: item.text,
		isDone: item.doneAt !== undefined,
		facts: [
			`Added by ${item.addedBy}, ${formatInstantThisYear(item.addedAt, timeZone)}`,
			...(item.doneAt ? [`Marked done by ${item.doneBy}, ${formatInstantThisYear(item.doneAt, timeZone)}`] : [])
		],
		canChange: item.addedByStaffId === readerStaffId && item.doneAt === undefined,
		canMarkDone: item.doneAt === undefined
	}));
}
