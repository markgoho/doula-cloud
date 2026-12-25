import type {
	ClientListItem,
	ClientListResponse,
	SessionCurrentResponse,
	StaffauthSessionResponse
} from './bff.generated.js';
import {
	ENGAGEMENT_ROW,
	PRACTICE_ROWS,
	deviceSecret,
	forgetRows,
	keepRows,
	practicesKept,
	readKept,
	readRows,
	type NewRow
} from './deviceStore.js';
import { routePath } from './bffRoute.js';
import { CONNECTION_PROBLEM } from './formErrors.js';
import { keptPlace, placeChangedBy, withoutMoney, type KeptPlace } from './keptRoutes.js';
import { fromDevice, isSignalJustLost, noteNoSignal } from './signalState.svelte.js';

/*
 * The one place that keeps an answer on the device and answers from it when the
 * service cannot be reached (#1931, ADR-0059). `apiFetch` asks here, so no screen
 * does, and a screen reads the same answer either way.
 *
 * Only a request that got no answer is answered from the device: one that failed,
 * one that never began, and one that began and stalled. Any status is an answer,
 * a 5xx included: the service said it, so "No signal" would not be true.
 */

/**
One answer of the BFF's to a GET.
*/
export interface Answer {
	path: string;
	status: number;
	body?: unknown;
}

interface KeptAnswer {
	status: number;
	body: unknown;
}

interface Listed {
	item: ClientListItem;
	place: number;
}

interface OnDevice extends KeptAnswer {
	at: number;
}

interface KeptEngagement {
	engagementId: string;
	clientId: string;
}

/**
How long a read may be silent before an answer the device holds is given in its
place, and how long when the read before it was not answered either.
*/
export const SILENCE_MS = 8000;
export const SILENCE_AFTER_LOSS_MS = 2000;

const GONE = new Set([403, 404, 410]);

async function engagementsOf(practiceId: string, clientId: string): Promise<string[]> {
	const rows = await readRows<KeptEngagement>(practiceId, ENGAGEMENT_ROW);
	return rows.filter(({ value }) => value.clientId === clientId).map(({ engagementId }) => engagementId);
}

function newest<T extends { at: number }>(found: readonly (T | undefined)[]): T | undefined {
	return found.filter((each) => each !== undefined).toSorted((first, second) => second.at - first.at)[0];
}

async function listOnDevice(practiceId: string, row: string): Promise<OnDevice | undefined> {
	const rows = await readRows<Listed>(practiceId, row);
	if (rows.length === 0) return undefined;
	const items = new Map(
		rows
			.toSorted((first, second) => first.value.place - second.value.place)
			.map(({ value }) => [value.item.clientId, value.item])
	);
	const body: ClientListResponse = { items: items.values().toArray(), hasMore: false, clientCount: items.size };
	return { status: 200, body, at: Math.min(...rows.map(({ at }) => at)) };
}

async function personOnDevice(path: string): Promise<OnDevice | undefined> {
	const practices = await practicesKept();
	const read = await Promise.all(
		practices.map((practiceId) => readKept<StaffauthSessionResponse>(practiceId, PRACTICE_ROWS, 'person'))
	);
	const found = read.filter((each) => each !== undefined);
	const latest = newest(found);
	if (latest === undefined) return undefined;
	const staff = { ...latest.value, memberships: found.flatMap((each) => each.value.memberships) };
	const body = path === routePath('GET /api/session', {}) ? ({ signedInAs: 'staff', staff } satisfies SessionCurrentResponse) : staff;
	return { status: 200, body, at: latest.at };
}

async function onDevice(place: KeptPlace): Promise<OnDevice | undefined> {
	const { practiceId, row } = place;
	if (place.for === 'person') return personOnDevice(place.path);
	if (place.for === 'clients') return listOnDevice(practiceId, row);
	const holders =
		place.for === 'client'
			? await engagementsOf(practiceId, place.clientId)
			: [place.for === 'practice' ? PRACTICE_ROWS : place.engagementId];
	const found = newest(await Promise.all(holders.map((id) => readKept<KeptAnswer>(practiceId, id, row))));
	return found && { ...found.value, at: found.at };
}

async function rowsFor(place: KeptPlace, { status, body }: KeptAnswer): Promise<NewRow[]> {
	const { practiceId, row: name } = place;
	if (place.for === 'clients') {
		const { items } = body as ClientListResponse;
		const kept = await readRows<KeptEngagement>(practiceId, ENGAGEMENT_ROW);
		return items.flatMap((item, index) =>
			kept
				.filter(({ value }) => value.clientId === item.clientId)
				.map(({ engagementId }) => ({ engagementId, name, value: { item, place: index } satisfies Listed }))
		);
	}
	const value: KeptAnswer = { status, body };
	if (place.for === 'client') {
		const holders = await engagementsOf(practiceId, place.clientId);
		return holders.map((engagementId) => ({ engagementId, name, value }));
	}
	return [{ engagementId: place.for === 'practice' ? PRACTICE_ROWS : place.engagementId, name, value }];
}

async function didKeepPerson(body: unknown, asked: Asked): Promise<boolean> {
	const staff = 'signedInAs' in (body as object) ? (body as SessionCurrentResponse).staff : (body as StaffauthSessionResponse);
	if (staff === undefined) return true;
	const practices = await practicesKept();
	for (const practiceId of practices) {
		const memberships = staff.memberships.filter((each) => each.practiceId === practiceId);
		await keepRows(practiceId, [{ engagementId: PRACTICE_ROWS, name: 'person', value: { ...staff, memberships } }], asked);
	}
	return practices.length > 0;
}

/**
When a request was sent, and the session it was sent in.
*/
export interface Asked {
	at: number;
	secret: string;
}

const isKeepable = (place: KeptPlace, status: number) => status === 200 || (status === 404 && place.hasNone);

// The reads a write has changed, by when in the order of requests it was made.
const changed = new Map<string, number>();
const order = { last: 0 };
const nextTurn = () => (order.last += 1);

/*
 * Answers that came before the BFF said which Engagements the device may keep, as
 * the first screen's do. They are tried once more when it has.
 */
const waiting = new Map<string, { answer: Answer; asked: Asked }>();

/**
Keeps what may be kept of the BFF's answers to one or more reads, each only where
it is newer than what the device has.
*/
export async function keepAnswers(answers: readonly Answer[], asked: Asked): Promise<void> {
	const byPractice = new Map<string, NewRow[]>();
	for (const answer of answers) {
		const place = keptPlace(answer.path);
		if (place === undefined || !isKeepable(place, answer.status)) continue;
		const body = withoutMoney(answer.body);
		if (place.for === 'person') {
			const didKeep = await didKeepPerson(body, asked);
			if (!didKeep) waiting.set(answer.path, { answer, asked });
			continue;
		}
		const rows = await rowsFor(place, { status: answer.status, body });
		if (rows.length === 0) waiting.set(answer.path, { answer, asked });
		byPractice.set(place.practiceId, [...(byPractice.get(place.practiceId) ?? []), ...rows]);
	}
	for (const [practiceId, rows] of byPractice) {
		const refused = await keepRows(practiceId, rows, asked);
		if (refused.length === 0) continue;
		const [only, another] = answers;
		if (only && !another) waiting.set(only.path, { answer: only, asked });
	}
}

/**
Tries again to keep what came before the BFF named the Engagements it may.
*/
export async function keepWaiting(): Promise<void> {
	const held = waiting.values().toArray();
	for (const { answer, asked } of held) await keepAnswers([answer], asked);
	waiting.clear();
}

/**
Drops what is waiting to be kept: the session ended, or a spec did.
*/
export function forgetWaiting(): void {
	waiting.clear();
	changed.clear();
}

/*
 * The BFF refused it, so the device drops it now and not at the next sync. The
 * record itself refused is the whole Engagement gone.
 */
async function forgetRefused(place: KeptPlace): Promise<void> {
	const { practiceId, engagementId, row } = place;
	if (place.for === 'engagement') {
		await forgetRows(practiceId, engagementId, row === 'record' ? undefined : row);
		return;
	}
	if (place.for !== 'client') return;
	const holders = await engagementsOf(practiceId, place.clientId);
	for (const id of holders) await forgetRows(practiceId, id, row);
}

async function wholeBody(response: Response, noteProgress: () => void): Promise<Uint8Array<ArrayBuffer>> {
	const chunks: Uint8Array<ArrayBuffer>[] = [];
	const reader = response.body?.getReader();
	for (let next = await reader?.read(); next && !next.done; next = await reader?.read()) {
		noteProgress();
		chunks.push(next.value);
	}
	return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

interface Whole {
	response: Response;
	text: string;
}

/*
 * The whole answer, or a connection error once the service has been silent for
 * `limitMs`, and sooner when `hasCopy` finds that the device can answer instead.
 * Each piece of the body starts the wait again.
 */
async function wholeAnswer(
	send: (signal: AbortSignal) => Promise<Response>,
	{ limitMs, silenceMs, hasCopy }: { limitMs: number; silenceMs: number; hasCopy: () => Promise<boolean> }
): Promise<Whole> {
	const controller = new AbortController();
	const giveUp = () => controller.abort(new TypeError(CONNECTION_PROBLEM));
	const timers: { soft?: ReturnType<typeof setTimeout>; hard?: ReturnType<typeof setTimeout>; wait: number } = { wait: 0 };
	const stop = () => {
		timers.wait += 1;
		clearTimeout(timers.soft);
		clearTimeout(timers.hard);
	};
	const start = () => {
		stop();
		const { wait } = timers;
		const giveUpForTheCopy = async () => {
			if ((await hasCopy()) && wait === timers.wait) giveUp();
		};
		timers.soft = setTimeout(() => void giveUpForTheCopy(), silenceMs);
		timers.hard = setTimeout(giveUp, limitMs);
	};
	start();
	try {
		const response = await send(controller.signal);
		start();
		const bytes = await wholeBody(response, start);
		const { status, statusText, headers } = response;
		return {
			response: new Response(bytes.length === 0 ? undefined : bytes, { status, statusText, headers }),
			text: new TextDecoder().decode(bytes)
		};
	} finally {
		stop();
	}
}

/**
A read the device may keep and answer.
*/
export interface KeptRead {
	/**
	 * Sends it, and answers with the service's answer, or the device's when the
	 * service gave none. Throws as `fetch` does when neither has one.
	 */
	ask(
		send: (signal: AbortSignal) => Promise<Response>,
		limitMs: number
	): Promise<{ response: Response; isFromDevice: boolean }>;
}

function isPageOf({ for: whose, engagementId, clientId }: KeptPlace, pathname: string): boolean {
	return whose === 'clients' ? pathname.endsWith('/clients') : pathname.split('/').includes(engagementId || clientId);
}

/**
The read of `path` as one the device keeps, or undefined: the route is not one, or
no Staff session is live in this browser, as on the Client portal.
*/
export function keptRead(path: string): KeptRead | undefined {
	const secret = deviceSecret();
	const place = secret === undefined ? undefined : keptPlace(path);
	if (secret === undefined || place === undefined) return undefined;
	return {
		async ask(send, limitMs) {
			const asked = { at: Date.now(), secret };
			const turn = nextTurn();
			try {
				const { response, text } = await wholeAnswer(send, {
					limitMs,
					silenceMs: isSignalJustLost() ? SILENCE_AFTER_LOSS_MS : SILENCE_MS,
					hasCopy: async () => (await onDevice(place)) !== undefined
				});
				if ((changed.get(path) ?? order.last) < turn) changed.delete(path);
				if (isKeepable(place, response.status)) void keepText(path, response.status, text, asked);
				else if (GONE.has(response.status)) void forgetRefused(place);
				return { response, isFromDevice: false };
			} catch (error) {
				if (!(error instanceof TypeError)) throw error;
				const copy = await onDevice(place);
				if (copy === undefined) throw error;
				noteNoSignal(place.for === 'person' || place.for === 'practice' ? undefined : copy.at, (pathname) => isPageOf(place, pathname));
				return { response: fromDevice(Response.json(copy.body, { status: copy.status })), isFromDevice: true };
			}
		}
	};
}

async function keepText(path: string, status: number, text: string, asked: Asked): Promise<void> {
	try {
		await keepAnswers([{ path, status, body: JSON.parse(text) as unknown }], asked);
	} catch {
		// Not an answer of the BFF's: the screen that asked says so.
	}
}


/**
How long after a write its read is made again, for the device's copy. A screen that
reads it again itself has done so by then.
*/
export const FOLLOW_MS = 2000;

/**
A write landed: what the device holds of it is read again, unless the screen does
that itself. One request a write at most, and none for what the device does not
hold.
*/
export function followWrite(path: string, read: (path: string) => Promise<unknown>): void {
	const place = deviceSecret() === undefined ? undefined : placeChangedBy(path);
	if (place === undefined || changed.has(place.path)) return;
	changed.set(place.path, nextTurn());
	const readChanged = async () => {
		if (!changed.delete(place.path)) return;
		const copy = await onDevice(place);
		if (copy === undefined) return;
		try {
			await read(place.path);
		} catch {
			// With no signal the copy stays as it is.
		}
	};
	setTimeout(() => void readChanged(), FOLLOW_MS);
}
