/*
 * What a Staff member writes with no signal (#1933, ADR-0059, position 3): a
 * Visit, what a Visit says, and a Message in words. `apiFetch` asks here before a
 * write and after one that got no answer, so no form does. The write is kept in
 * `deviceStore.ts`, under the person's own key, and sent in the order it was made
 * once the service answers again.
 *
 * Every other write, all of money's first, is not named in `KINDS`, so it is
 * refused with no signal and nothing of it is kept.
 */
import { SvelteMap } from 'svelte/reactivity';
import { answerWithin } from './answerWithin.js';
import type { ApierrCode, Message, VisitValues } from './bff.generated.js';
import { deviceSecret, didKeepUnsent, forgetUnsent, readUnsent, unsentIds } from './deviceStore.js';
import { CONNECTION_PROBLEM, refusalError } from './formErrors.js';
import { IDEMPOTENCY_KEY_HEADER, newIdempotencyKey } from './idempotencyKey.js';
import { noteNoSignal, signalState } from './signalState.svelte.js';

/**
The header that says when a held write was made, on the device's own clock.
*/
export const WRITTEN_AT_HEADER = 'Written-At';

/**
What a screen says in place of "saved" or "sent".
*/
export const KEPT_NOT_SENT = 'Kept on this device, not sent yet';

export type UnsentKind = 'visit' | 'message' | 'notes' | 'timing' | 'type' | 'place' | 'schedule';

/**
Why the service did not take a write that reached it, which the person settles.
`now` is what the field holds; `canAllow` a warning that can be saved over;
`maybe` a write whose first try may have landed, too long ago to be told apart.
*/
export type UnsentProblem =
	| { kind: 'changed'; now: VisitValues }
	| { kind: 'refused'; words: string; canAllow: boolean }
	| { kind: 'maybe' };

interface StoredWrite {
	kind: UnsentKind;
	practiceId: string;
	engagementId: string;
	/**
	 * The Visit a change is to; for one added here, what it is called until it is sent.
	 */
	visitId?: string;
	path: string;
	method: string;
	/**
	 * The request's own text, sent as it is: the BFF compares it with the first try's.
	 */
	body: string;
	key?: string;
	at: string;
	isTried?: true;
	problem?: UnsentProblem | undefined;
}

export interface UnsentWrite extends StoredWrite {
	id: string;
	/**
	 * The service took it. It stays in memory until its list is read again, so what
	 * it wrote does not leave the screen in between.
	 */
	sent?: { turn: number; answer: unknown };
}

const KIND = 'write:';
const TEMPORARY = 'unsent-';
const LOCK = 'doulacloud-unsent-writes';

/**
How long the service remembers a key, less an hour (`docs/api-design.md` section 3).
Past it, a Visit or a Message that was tried is not sent by itself: it could be there twice.
*/
export const KEY_STANDS_MS = 47 * 60 * 60 * 1000;

const SEND_LIMIT_MS = 15_000;

/**
How long what a Visit says waits for its answer before the form is let go (#4763): the write is kept here, and says
"Not sent yet", until the answer comes.
*/
export const SLOW_MS = 200;

const SAID_OF_A_VISIT: ReadonlySet<UnsentKind> = new Set(['notes', 'timing', 'type', 'place']);

const CARE = '^/api/practices/(?<practiceId>[^/]+)/engagements/(?<engagementId>[^/]+)';
const VISIT = `${CARE}/visits/(?<visitId>[^/]+)`;
const KINDS: readonly { method: string; pattern: RegExp; kind: UnsentKind }[] = [
	{ method: 'POST', pattern: new RegExp(`${CARE}/visits$`), kind: 'visit' },
	{ method: 'POST', pattern: new RegExp(`${CARE}/messages$`), kind: 'message' },
	{ method: 'PATCH', pattern: new RegExp(`${VISIT}/notes$`), kind: 'notes' },
	{ method: 'PATCH', pattern: new RegExp(`${VISIT}/timing$`), kind: 'timing' },
	{ method: 'PATCH', pattern: new RegExp(`${VISIT}/place$`), kind: 'place' },
	{ method: 'PATCH', pattern: new RegExp(`${VISIT}/schedule$`), kind: 'schedule' },
	{ method: 'PUT', pattern: new RegExp(`${VISIT}/type$`), kind: 'type' }
];

// An answer to a Visit request also closes it, and another person may have by now.
const ANSWERS_A_REQUEST = new Set(['visitRequestId', 'closesVisitRequestId']);

class Unsent {
	writes = $state.raw<readonly UnsentWrite[]>([]);
	/**
	 * How many writes this tab has kept, and how many it has sent.
	 */
	kept = $state(0);
	sent = $state(0);
	writer = $state.raw<{ staffId: string; name: string }>();
	readonly count = $derived(this.writes.filter((write) => write.sent === undefined).length);
	readonly hasWaiting = $derived(this.writes.some((write) => isWaiting(write)));
}

export const unsentState = new Unsent();

function isWaiting(write: UnsentWrite): boolean {
	return write.sent === undefined && write.problem === undefined;
}

/**
Whether a write is one of what a Visit says.
*/
export function isSaidOf(write: UnsentWrite, visitId: string): boolean {
	return write.visitId === visitId && SAID_OF_A_VISIT.has(write.kind);
}

/**
Whether the service has answered a write, one way or the other.
*/
export function isUnsettledOrSent(write: UnsentWrite): boolean {
	return !isWaiting(write);
}

/**
Runs a write, and answers whether the device kept it for later in place of the
service taking it.
*/
export async function wasKept(write: () => Promise<unknown>): Promise<boolean> {
	const before = unsentState.kept;
	await write();
	return unsentState.kept > before;
}

/**
Whether an id is this device's own name for something not sent yet.
*/
export function isUnsentId(id: string): boolean {
	return id.startsWith(TEMPORARY);
}

/**
What a write says.
*/
export function bodyOf(write: Pick<StoredWrite, 'body'>): Record<string, unknown> {
	return JSON.parse(write.body) as Record<string, unknown>;
}

const last = { at: 0 };
function nextId(): { id: string; name: string } {
	// Two made in one millisecond still have an order.
	last.at = Math.max(Date.now(), last.at + 1);
	const name = crypto.randomUUID();
	return { id: `${KIND}${String(last.at).padStart(15, '0')}-${name}`, name: `${TEMPORARY}${name}` };
}

const inOrder = (writes: readonly UnsentWrite[]) => writes.toSorted((first, second) => first.id.localeCompare(second.id));

function put(write: UnsentWrite): void {
	unsentState.writes = inOrder([...unsentState.writes.filter(({ id }) => id !== write.id), write]);
}

function drop(ids: readonly string[]): void {
	unsentState.writes = unsentState.writes.filter(({ id }) => !ids.includes(id));
}

async function didStore({ id, ...write }: UnsentWrite): Promise<boolean> {
	const stored: StoredWrite & Pick<UnsentWrite, 'sent'> = write;
	delete stored.sent;
	return didKeepUnsent(id, stored);
}

async function didChange(write: UnsentWrite, change: Partial<StoredWrite>): Promise<boolean> {
	const changed = { ...write, ...change };
	if (!(await didStore(changed))) return false;
	put(changed);
	return true;
}

/**
Opens what this person's device holds unsent.
*/
export async function loadUnsent(): Promise<void> {
	let before: number;
	do {
		before = unsentState.kept;
		const ids = await unsentIds(KIND);
		const opened = await Promise.all(
			ids.map(async (id): Promise<UnsentWrite | undefined> => {
				const row = await readUnsent<StoredWrite>(id);
				return row && { ...row.value, id };
			})
		);
		if (before !== unsentState.kept) continue;
		const sent = unsentState.writes.filter((write) => write.sent !== undefined);
		const rows = opened.filter((write) => write !== undefined).filter(({ id }) => sent.every((each) => each.id !== id));
		unsentState.writes = inOrder([...rows, ...sent]);
	} while (before !== unsentState.kept);
}

/**
Forgets, in memory, what the last person wrote.
*/
export function forgetUnsentWrites(): void {
	unsentState.writes = [];
	unsentState.writer = undefined;
	named.clear();
	onItsWay.clear();
}

type NewWrite = Omit<StoredWrite, 'at' | 'isTried' | 'problem'>;

// What the service calls each Visit added here, for a form still open on the old name.
const named = new SvelteMap<string, string>();

function writeOf(path: string, init: RequestInit): NewWrite | undefined {
	if (typeof init.body !== 'string') return undefined;
	const headers = new Headers(init.headers);
	if (headers.has(WRITTEN_AT_HEADER)) return undefined;
	for (const { method, pattern, kind } of KINDS) {
		const { practiceId, engagementId, visitId } = pattern.exec(path)?.groups ?? {};
		if (practiceId === undefined || engagementId === undefined || method !== init.method) continue;
		if (Object.keys(bodyOf({ body: init.body })).some((field) => ANSWERS_A_REQUEST.has(field))) return undefined;
		const key = headers.get(IDEMPOTENCY_KEY_HEADER);
		const own = visitId && (named.get(visitId) ?? visitId);
		return {
			kind,
			practiceId,
			engagementId,
			path: own ? path.replace(visitId, () => own) : path,
			method,
			...(own && { visitId: own }),
			...(key && { key }),
			body: init.body
		};
	}
	return undefined;
}

/*
 * A start and a length are two fields, and another person may have changed one.
 */
function oneFieldEach(write: NewWrite): NewWrite[] {
	const { was, ...fields } = bodyOf(write);
	const names = Object.keys(fields);
	if (write.kind !== 'timing' || names.length < 2) return [write];
	return names.map((name) => ({ ...write, body: JSON.stringify({ [name]: fields[name], was }) }));
}

async function keep(write: NewWrite, isTried: boolean, answer?: Promise<Outcome>): Promise<readonly [UnsentWrite, ...UnsentWrite[]] | undefined> {
	const at = new Date().toISOString();
	const kept: UnsentWrite[] = [];
	for (const each of oneFieldEach(write)) {
		const { id, name } = nextId();
		const made = { ...each, ...(each.kind === 'visit' && { visitId: name }), ...(isTried && { isTried }), id, at };
		if (!(await didStore(made))) return undefined;
		if (answer) onItsWay.set(id, answer);
		put(made);
		unsentState.kept += 1;
		kept.push(made);
	}
	return kept as [UnsentWrite, ...UnsentWrite[]];
}

/*
 * What is kept while its first send still waits for an answer, by its id: nothing
 * sends it a second time, or sends what was written after it, until that is known.
 */
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- awaited, never drawn
const onItsWay = new Map<string, Promise<Outcome>>();

async function hasAnsweredWithin(ms: number, sending: Promise<unknown>): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const slow = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), ms);
	});
	const answered = await Promise.race([Promise.allSettled([sending]), slow]);
	clearTimeout(timer);
	return answered !== undefined;
}

async function keepWhileSent(write: NewWrite, sending: Promise<Response>, onAnswer: (response: Response) => void): Promise<UnsentWrite | undefined> {
	const outcome = Promise.withResolvers<Outcome>();
	const kept = await keep(write, true, outcome.promise);
	if (kept === undefined) return undefined;
	async function follow(written: readonly UnsentWrite[]) {
		const settled = await settle(written, sending, onAnswer);
		for (const { id } of written) onItsWay.delete(id);
		outcome.resolve(settled);
	}
	void follow(kept);
	return kept[0];
}

async function settle(kept: readonly UnsentWrite[], sending: Promise<Response>, onAnswer: (response: Response) => void): Promise<Outcome> {
	let response: Response;
	try {
		response = await sending;
	} catch {
		noteNoSignal();
		return 'unreached';
	}
	if (isForLater(response)) return 'later';
	onAnswer(response);
	for (const write of kept) await (response.ok ? noteSent(write, response.clone()) : noteRefused(write, response.clone()));
	return 'done';
}

const nameOf = ({ id }: UnsentWrite) => `${TEMPORARY}${id.slice(id.indexOf('-') + 1)}`;

function writerNow(): { staffId: string; name: string } {
	return unsentState.writer ?? { staffId: '', name: 'You' };
}

/**
The Message a held write will be.
*/
export function heldMessage(write: UnsentWrite): Message {
	const { staffId, name } = writerNow();
	return {
		messageId: nameOf(write),
		senderType: 'staff',
		senderId: staffId,
		senderName: name,
		body: String(bodyOf(write).body),
		createdAt: write.at
	};
}

/*
 * What the form that wrote it reads, in the shape of the BFF's own answer.
 */
function answerFor(write: UnsentWrite): Response {
	if (write.kind === 'message') return Response.json(heldMessage(write), { status: 201 });
	if (write.kind !== 'visit') return Response.json({ clientEmailed: false });
	const { staffId = writerNow().staffId } = bodyOf(write);
	return Response.json({ visitId: write.visitId, staffId, notifiedStaffIds: [], clientEmailed: false }, { status: 201 });
}

/**
A write the device may keep.
*/
export interface HeldWrite {
	/**
	 * Sends it, or keeps it where the service gives no answer. Throws as `fetch` does
	 * where neither can be done. `onAnswer` is given the service's own answer to a write
	 * that was kept because it was slow to come.
	 */
	ask(
		send: (signal: AbortSignal) => Promise<Response>,
		onAnswer: (response: Response) => void
	): Promise<{ response: Response; isKept: boolean }>;
}

/**
The write as one the device may keep, or undefined: its route is not one, or no
Staff session is live here.
*/
export function heldWrite(path: string, init: RequestInit): HeldWrite | undefined {
	const write = deviceSecret() === undefined ? undefined : writeOf(path, init);
	if (write === undefined) return undefined;
	return {
		async ask(send, onAnswer) {
			// Behind what is waiting for the same piece of care, so the order stands.
			const isBehind = unsentState.writes.some((each) => isWaiting(each) && each.engagementId === write.engagementId);
			if (isBehind || signalState.isLost || path.includes(TEMPORARY)) {
				const kept = await keep(write, false);
				if (kept) return { response: answerFor(kept[0]), isKept: true };
			}
			const sending = answerWithin(SEND_LIMIT_MS, new TypeError(CONNECTION_PROBLEM), send);
			if (SAID_OF_A_VISIT.has(write.kind) && !(await hasAnsweredWithin(SLOW_MS, sending))) {
				const kept = await keepWhileSent(write, sending, onAnswer);
				if (kept) return { response: answerFor(kept), isKept: true };
			}
			try {
				return { response: await sending, isKept: false };
			} catch (error) {
				if (!(error instanceof TypeError)) throw error;
				noteNoSignal();
				const kept = await keep(write, true);
				if (kept === undefined) throw error;
				return { response: answerFor(kept[0]), isKept: true };
			}
		}
	};
}

type Outcome = 'done' | 'later' | 'unreached';

type Send = (path: string, init: RequestInit) => Promise<Response>;

const inTurn = <T>(work: () => Promise<T>): Promise<T> => navigator.locks.request(LOCK, work);

const isAboutUnsent = (write: UnsentWrite) => write.kind !== 'visit' && write.visitId !== undefined && isUnsentId(write.visitId);

/**
Sends what waits, in the order it was made, one tab at a time. Answers whether the
service was reached. A write it refuses waits for the person, and the rest go on.
*/
export async function didSendUnsent(send: Send): Promise<boolean> {
	return inTurn(async () => {
		await loadUnsent();
		for (const { id } of unsentState.writes) {
			const write = unsentState.writes.find((each) => each.id === id);
			if (write === undefined || !isWaiting(write) || isAboutUnsent(write)) continue;
			const outcome = await (onItsWay.get(id) ?? sendOne(write, send));
			if (outcome !== 'done') return outcome === 'later';
		}
		return true;
	});
}

const isForLater = ({ status, headers }: Response) =>
	status === 401 || status === 429 || status >= 500 || (status === 409 && headers.has('Retry-After'));

async function sendOne(write: UnsentWrite, send: Send): Promise<Outcome> {
	if (write.isTried && write.key !== undefined && Date.now() - Date.parse(write.at) > KEY_STANDS_MS) {
		await didChange(write, { problem: { kind: 'maybe' } });
		return 'done';
	}
	if (!write.isTried && !(await didChange(write, { isTried: true }))) return 'later';
	const { path, method, body, key, at } = write;
	const headers = { ...(key && { [IDEMPOTENCY_KEY_HEADER]: key }), 'Content-Type': 'application/json', [WRITTEN_AT_HEADER]: at };
	let response: Response;
	try {
		response = await answerWithin(SEND_LIMIT_MS, new TypeError(CONNECTION_PROBLEM), (signal) =>
			send(path, { method, body, headers, signal })
		);
	} catch {
		noteNoSignal();
		return 'unreached';
	}
	if (isForLater(response)) return 'later';
	await (response.ok ? noteSent(write, response) : noteRefused(write, response));
	return 'done';
}

async function answerOf(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		return undefined;
	}
}

async function noteSent(write: UnsentWrite, response: Response): Promise<void> {
	const answer = await answerOf(response);
	if (write.kind === 'visit') await nameVisit(write.visitId!, (answer as { visitId: string }).visitId);
	await forgetUnsent([write.id]);
	unsentState.sent += 1;
	put({ ...write, isTried: true, sent: { turn: unsentState.sent, answer } });
}

/*
 * What was written of a Visit added here is sent to the Visit the service made. It
 * is stored before the Visit's own row goes, so stopping in between loses nothing.
 */
async function nameVisit(temporary: string, visitId: string): Promise<void> {
	named.set(temporary, visitId);
	for (const write of unsentState.writes) {
		if (write.kind !== 'visit' && write.visitId === temporary) await didChange(write, { visitId, path: write.path.replace(temporary, () => visitId) });
	}
}

const fieldOf = (write: UnsentWrite) => `${write.path} ${write.kind === 'timing' ? Object.keys(bodyOf(write))[0] : write.kind}`;

async function noteRefused(write: UnsentWrite, response: Response): Promise<void> {
	const body = ((await answerOf(response.clone())) ?? {}) as { code?: ApierrCode; now?: VisitValues; overlaps?: unknown };
	if (body.code !== 'CHANGED_SINCE') {
		const { message: words } = await refusalError(response);
		await didChange(write, { problem: { kind: 'refused', words, canAllow: body.overlaps !== undefined } });
		return;
	}
	// The last thing written of a field is the one to choose, not each on the way to it.
	const later = unsentState.writes.filter((each) => isWaiting(each) && each.id > write.id && fieldOf(each) === fieldOf(write));
	const latest = later.at(-1) ?? write;
	const { was } = bodyOf(write);
	await didChange(write, { body: JSON.stringify({ ...bodyOf(latest), was }), at: latest.at, problem: { kind: 'changed', now: body.now ?? {} } });
	await forget(later);
}

async function forget(writes: readonly UnsentWrite[]): Promise<void> {
	const ids = writes.map(({ id }) => id);
	await forgetUnsent(ids);
	drop(ids);
}

const find = (id: string) => unsentState.writes.find((write) => write.id === id);

/**
Deletes a write that was not sent, and what was written of a Visit that goes with it.
*/
export function deleteUnsent(id: string): Promise<void> {
	return inTurn(async () => {
		const write = find(id);
		if (write === undefined) return;
		const about = write.kind === 'visit' ? unsentState.writes.filter((each) => each.visitId === write.visitId) : [write];
		await forget(about);
	});
}

/**
Takes back what the service would not have of a Visit, for the form that wrote it to be opened again, and
answers with why. Undefined where it refused nothing, or somebody else's change is to be chosen between.
*/
export async function takeRefused(visitId: string): Promise<string | undefined> {
	const refused = unsentState.writes.filter((write) => write.visitId === visitId && refusalOf(write) !== undefined);
	const words = refused.map((write) => refusalOf(write)).at(-1);
	await inTurn(() => forget(refused));
	return words;
}

/**
Why the service would not have what a Visit says, in its own words.
*/
export function refusalOf(write: UnsentWrite): string | undefined {
	return SAID_OF_A_VISIT.has(write.kind) && write.problem?.kind === 'refused' ? write.problem.words : undefined;
}

/**
The person has read why a write was not taken, and it is to be sent all the same:
over what the field holds now, over the warning, or once more.
*/
export function sendAllTheSame(id: string): Promise<void> {
	return inTurn(async () => {
		const write = find(id);
		if (write?.problem === undefined) return;
		const { problem } = write;
		const body = bodyOf(write);
		if (problem.kind === 'changed') body.was = problem.now;
		if (problem.kind === 'refused' && problem.canAllow) body.allowOverlap = true;
		await didChange(write, {
			...(write.key && { key: newIdempotencyKey() }),
			body: JSON.stringify(body),
			problem: undefined,
			isTried: undefined
		});
	});
}

/**
Drops, from memory, what was sent before a list that holds it was read.
*/
export function noteListRead(engagementId: string, list: 'visits' | 'messages', sentBefore: number): void {
	const read = unsentState.writes.filter(
		(write) =>
			write.sent !== undefined &&
			write.sent.turn <= sentBefore &&
			write.engagementId === engagementId &&
			(write.kind === 'message') === (list === 'messages')
	);
	if (read.length > 0) drop(read.map(({ id }) => id));
}
