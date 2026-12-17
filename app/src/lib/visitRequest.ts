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

import type { Fetcher } from './fetcher.js';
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
	askableDays: string[];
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

const requestPath = (engagementId: string) => `/api/portal/engagements/${engagementId}/visit-request`;

export async function loadVisitRequest(fetcher: Fetcher, engagementId: string): Promise<VisitRequestState> {
	const response = await fetcher(requestPath(engagementId));
	if (!response.ok) throw await refusalError(response);
	const state = (await response.json()) as VisitRequestState & { request?: VisitRequest | undefined };
	return { ...state, request: state.request ?? undefined };
}

/*
 * A key per act: the same act sent again while the last attempt has not
 * settled carries the same key, so a retry after a dropped connection replays
 * the first result on the BFF. `apiFetch` keys a POST by itself; a PUT and a
 * DELETE are keyed here. Settled on any answer below 500.
 */
const pendingKeys = new Map<string, string>();

async function send(fetcher: Fetcher, method: 'POST' | 'PUT' | 'DELETE', engagementId: string, input?: VisitRequestInput): Promise<Response> {
	const path = requestPath(engagementId);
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
		response = await fetcher(path, { method, headers, body });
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
	return (await response.json()) as VisitRequest;
}

export async function changeVisitRequest(fetcher: Fetcher, engagementId: string, input: VisitRequestInput): Promise<VisitRequest> {
	const response = await send(fetcher, 'PUT', engagementId, input);
	return (await response.json()) as VisitRequest;
}

export async function cancelVisitRequest(fetcher: Fetcher, engagementId: string): Promise<void> {
	await send(fetcher, 'DELETE', engagementId);
}

const DAY_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
A calendar day, `YYYY-MM-DD`, as "Fri Dec 18". It has no zone, so the reader's cannot move it.
*/
export function dayLabel(day: string): string {
	const [year, month, date] = day.split('-', 3).map(Number);
	const noon = new Date(Date.UTC(year!, month! - 1, date!, 12));
	const parts = Object.fromEntries(DAY_FORMAT.formatToParts(noon).map((part) => [part.type, part.value] as const));
	return `${parts.weekday} ${parts.month} ${parts.day}`;
}

const MONTH_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });

/**
A day as one box in the 14: "Thu 17", with its month under it on the first box and on a first of the month, so the run reads clearly in a narrow column.
*/
export function dayOption(day: string, index: number): { value: string; label: string; description?: string } {
	const [year, month, date] = day.split('-', 3).map(Number);
	const [weekday, , dayOfMonth] = dayLabel(day).split(' ', 3);
	const isMonthShown = index === 0 || date === 1;
	return {
		value: day,
		label: `${weekday} ${dayOfMonth}`,
		description: isMonthShown ? MONTH_FORMAT.format(new Date(Date.UTC(year!, month! - 1, 1, 12))) : undefined
	};
}

/**
A list the way a person says it: "a", "a or b", "a, b or c".
*/
export function orList(items: readonly string[]): string {
	if (items.length < 3) return items.join(' or ');
	return `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/**
What she asked for, in one line: "Fri Dec 18, Mon Dec 21 or Tue Dec 22, morning".
*/
export function askedWhen(request: Pick<VisitRequest, 'days' | 'timesOfDay'>): string {
	const days = orList(request.days.map((day) => dayLabel(day)));
	const times = orList(request.timesOfDay);
	return [days, times].filter(Boolean).join(', ');
}

/**
The days of a waiting request that the next 14 still offer: a day that has passed since she asked is dropped from the form, so it cannot ride along into a refusal she cannot fix.
*/
export function stillAskable(days: readonly string[], askableDays: readonly string[]): string[] {
	return days.filter((day) => askableDays.includes(day));
}
