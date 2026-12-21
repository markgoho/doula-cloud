/**
 * A Client asks for a Visit from "Your care" (#3686, ADR-0079): one request
 * waits per Engagement, she changes or cancels it, and Staff answer it. The
 * wire shape is `api/internal/visitrequest/portal.go`.
 *
 * The days are the Practice's own calendar days, sent with the read as
 * `askableDays`, so nothing here works out "today" in the browser's zone.
 * Asking needs a signal and queues nothing (ADR-0059, position 4): a dropped
 * connection reads as `CONNECTION_PROBLEM`, and the caller keeps what was typed.
 */

import { dayParts } from './dayParts.js';
import { nonEmptyOf, type NonEmpty } from './nonEmpty.js';
import type { Fetcher } from './fetcher.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import { CONNECTION_PROBLEM, refusalError } from './formErrors.js';
import { IDEMPOTENCY_KEY_HEADER, newIdempotencyKey } from './idempotencyKey.js';

export type TimeOfDay = 'morning' | 'afternoon' | 'evening';

export const TIMES_OF_DAY: readonly { value: TimeOfDay; label: string }[] = [
	{ value: 'morning', label: 'Morning' },
	{ value: 'afternoon', label: 'Afternoon' },
	{ value: 'evening', label: 'Evening' }
];

export const MAX_NOTE_LENGTH = 500;
export const PICK_A_DAY = 'Pick at least one day';

export interface VisitRequest {
	id: string;
	days: string[];
	timesOfDay: TimeOfDay[];
	note: string;
	requestedAt: string;
	changedAt?: string;
}

export interface VisitRequestState {
	request?: VisitRequest;
	canAsk: boolean;
	askableDays: NonEmpty<string>;
}

export interface VisitRequestInput {
	days: string[];
	timesOfDay: TimeOfDay[];
	note: string;
}

/**
Thrown when a person answered the request, or care ended, while her form was open: the screen reads the request again and says so.
*/
export class RequestMovedOn extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'RequestMovedOn';
	}
}

const READ = 'GET /api/portal/engagements/{engagementId}/visit-request' as const;
const SEND = {
	POST: 'POST /api/portal/engagements/{engagementId}/visit-request',
	PUT: 'PUT /api/portal/engagements/{engagementId}/visit-request',
	DELETE: 'DELETE /api/portal/engagements/{engagementId}/visit-request'
} as const;

export async function loadVisitRequest(fetcher: Fetcher, engagementId: string): Promise<VisitRequestState> {
	const response = await fetcher(routePath(READ, { engagementId }));
	if (!response.ok) throw await refusalError(response);
	const state = (await readRoute(READ, response)) as Omit<VisitRequestState, 'askableDays'> & { askableDays: string[]; request?: VisitRequest | undefined };
	const askableDays = nonEmptyOf(state.askableDays);
	if (askableDays === undefined) throw new Error('The Visit request listed no day to ask for');
	return { ...state, askableDays, request: state.request ?? undefined };
}

/*
 * A key per act: the same act sent again while the last attempt has not
 * settled carries the same key, so a retry after a dropped connection replays
 * the first result on the BFF. `apiFetch` keys a POST by itself; a PUT and a
 * DELETE are keyed here. Settled on any answer below 500.
 */
const pendingKeys = new Map<string, string>();

async function send(fetcher: Fetcher, method: 'POST' | 'PUT' | 'DELETE', engagementId: string, input?: VisitRequestInput): Promise<Response> {
	const [path, init] = routeRequest(SEND[method], { engagementId });
	const body = input ? JSON.stringify(input) : undefined;
	const identity = `${method} ${path} ${body ?? ''}`;
	const headers: Record<string, string> = {};
	if (body) headers['Content-Type'] = 'application/json';
	if (method !== 'POST') {
		const key = pendingKeys.get(identity) ?? newIdempotencyKey();
		pendingKeys.set(identity, key);
		headers[IDEMPOTENCY_KEY_HEADER] = key;
	}
	let response: Response;
	try {
		response = await fetcher(path, { ...init, headers, body });
	} catch {
		throw new Error(CONNECTION_PROBLEM);
	}
	if (response.status < 500) pendingKeys.delete(identity);
	if (response.status === 409) {
		const refusal = await refusalError(response);
		throw new RequestMovedOn(refusal.message);
	}
	if (!response.ok) throw await refusalError(response);
	return response;
}

export async function askForVisit(fetcher: Fetcher, engagementId: string, input: VisitRequestInput): Promise<VisitRequest> {
	const response = await send(fetcher, 'POST', engagementId, input);
	return (await readRoute(SEND.POST, response)) as VisitRequest;
}

export async function changeVisitRequest(fetcher: Fetcher, engagementId: string, input: VisitRequestInput): Promise<VisitRequest> {
	const response = await send(fetcher, 'PUT', engagementId, input);
	return (await readRoute(SEND.PUT, response)) as VisitRequest;
}

export async function cancelVisitRequest(fetcher: Fetcher, engagementId: string): Promise<void> {
	await send(fetcher, 'DELETE', engagementId);
}

const DAY_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
A calendar day, `YYYY-MM-DD`, as "Fri Dec 18". It has no zone, so the reader's cannot move it.
*/
export function dayLabel(day: string): string {
	const [year, month, date] = dayParts(day);
	const noon = new Date(Date.UTC(year, month - 1, date, 12));
	const parts = Object.fromEntries(DAY_FORMAT.formatToParts(noon).map((part) => [part.type, part.value] as const));
	return `${parts.weekday} ${parts.month} ${parts.day}`;
}

/**
A day as one box in the 14, whole: "Thu Dec 17", so every box is one height and no month needs a second line.
*/
export function dayOption(day: string): { value: string; label: string } {
	return { value: day, label: dayLabel(day) };
}

/**
A list the way a person says it: "a", "a or b", "a, b or c".
*/
export function orList(items: readonly string[]): string {
	if (items.length < 3) return items.join(' or ');
	return `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

const MS_PER_DAY = 86_400_000;

function dayNumber(day: string): number {
	return Date.parse(`${day}T00:00:00Z`) / MS_PER_DAY;
}

/**
The days as a person says them: days that run together, three or more, are one range ("Thu Dec 17 to Wed Dec 30"); one or two stay named ("Sat Dec 19, Sun Dec 20 or Tue Dec 22").
*/
export function daysSaid(days: readonly string[]): string {
	const runs: { days: NonEmpty<string>; last: string }[] = [];
	for (const day of days) {
		const run = runs.at(-1);
		if (run && dayNumber(day) - dayNumber(run.last) === 1) {
			run.days.push(day);
			run.last = day;
		} else runs.push({ days: [day], last: day });
	}
	return orList(runs.flatMap((run) => (run.days.length < 3 ? run.days.map((day) => dayLabel(day)) : [`${dayLabel(run.days[0])} to ${dayLabel(run.last)}`])));
}

/**
What she asked for, in one line: "Fri Dec 18, Mon Dec 21 or Tue Dec 22, morning".
*/
export function askedWhen(request: Pick<VisitRequest, 'days' | 'timesOfDay'>): string {
	const days = daysSaid(request.days);
	const times = orList(request.timesOfDay);
	return [days, times].filter(Boolean).join(', ');
}

/**
The days of a waiting request that the next 14 still offer: a day that has passed since she asked is dropped from the form, so it cannot ride along into a refusal she cannot fix.
*/
export function stillAskable(days: readonly string[], askableDays: readonly string[]): string[] {
	return days.filter((day) => askableDays.includes(day));
}
