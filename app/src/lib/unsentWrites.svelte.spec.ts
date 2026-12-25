import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from './api.js';
import { replaceCopy } from './deviceStore.js';
import { CONNECTION_PROBLEM } from './formErrors.js';
import { noteNoSignal, noteSignal, forgetSignal, signalState } from './signalState.svelte.js';
import {
	KEY_STANDS_MS,
	WRITTEN_AT_HEADER,
	bodyOf,
	deleteUnsent,
	didSendUnsent,
	forgetUnsentWrites,
	loadUnsent,
	noteListRead,
	SLOW_MS,
	sendAllTheSame,
	takeRefused,
	unsentState,
	wasKept
} from './unsentWrites.svelte.js';
import {
	LATER_SECRET,
	PRACTICE,
	allowed,
	emptyDevice,
	everythingOnDisk,
	expireSecret,
	giveSecret,
	rawRows,
	signedInWith
} from '#testing/deviceStore.js';
import { defined } from '#testing/defined.js';
import { endOffline } from '#testing/offlineEnd.js';

const CARE = `/api/practices/${PRACTICE}/engagements/e-1`;
const VISITS = `${CARE}/visits`;
const MESSAGES = `${CARE}/messages`;
const NOTES = `${VISITS}/v-1/notes`;

interface Asked {
	path: string;
	method: string;
	key: string | null;
	writtenAt: string | null;
	body: Record<string, unknown>;
}

/**
The service, and what reached it. It takes a write once for each key, as the BFF does.
*/
function service(answer: (asked: Asked, count: number) => Response | Promise<Response>): Asked[] {
	const asked: Asked[] = [];
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
		const headers = new Headers(defined(init).headers);
		const request = {
			path: input as string,
			method: defined(defined(init).method),
			key: headers.get('Idempotency-Key'),
			writtenAt: headers.get(WRITTEN_AT_HEADER),
			body: JSON.parse(defined(init).body as string) as Record<string, unknown>
		};
		asked.push(request);
		return answer(request, asked.length);
	});
	return asked;
}

const unreachable = () => Promise.reject(new TypeError('Failed to fetch'));
const taken = ({ path }: Asked) =>
	Response.json(path === VISITS ? { visitId: 'v-new', staffId: 'staff-1', notifiedStaffIds: [] } : { messageId: 'm-new', body: 'sent' }, { status: 201 });

const write = (path: string, method: string, body: object) => apiFetch(path, { method, body: JSON.stringify(body) });
const writeMessage = (body: string) => write(MESSAGES, 'POST', { body });
const writeNotes = (notes: string, was: object = {}) => write(NOTES, 'PATCH', { notes, was });

const waiting = () => unsentState.writes.filter((each) => each.sent === undefined);
const first = () => defined(unsentState.writes[0]);

/**
What a reload of the tab does to the module.
*/
async function reload(): Promise<void> {
	forgetUnsentWrites();
	await loadUnsent();
}

async function addVisitWithNotes(): Promise<string> {
	noteNoSignal();
	const added = await write(VISITS, 'POST', {});
	const { visitId } = (await added.json()) as { visitId: string };
	await write(`${VISITS}/${visitId}/notes`, 'PATCH', { notes: 'Slept well' });
	return visitId;
}

beforeEach(async () => {
	await emptyDevice();
	forgetUnsentWrites();
	forgetSignal();
	await signedInWith(allowed('staff-1', 'e-1'));
});

afterEach(endOffline);

describe('a write made with no signal', () => {
	it('is kept encrypted, and sent in the order it was made', async () => {
		service(unreachable);
		await write(VISITS, 'POST', { scheduledAt: '2027-01-04T15:00:00Z' });
		await writeNotes('Slept well');
		await writeMessage('On my way');

		expect(signalState.isLost).toBe(true);
		expect(await rawRows('unsent')).toHaveLength(3);
		const disk = await everythingOnDisk();
		for (const words of ['Slept well', 'On my way', '2027-01-04']) expect(disk).not.toContain(words);

		await reload();
		expect(unsentState.count).toBe(3);
		const asked = service(taken);

		expect(await didSendUnsent(apiFetch)).toBe(true);

		expect(asked.map(({ path }) => path)).toEqual([VISITS, NOTES, MESSAGES]);
		expect(asked.every(({ writtenAt }) => !Number.isNaN(Date.parse(writtenAt ?? '')))).toBe(true);
		expect(unsentState.count).toBe(0);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it('keeps its key from the moment it is made, so one that was taken with no answer is made once', async () => {
		const made = new Set<string | null>();
		const asked = service((request, count) => {
			made.add(request.key);
			return count === 1 ? unreachable() : taken(request);
		});
		await writeMessage('On my way');
		await reload();

		await didSendUnsent(apiFetch);
		await didSendUnsent(apiFetch);

		expect(asked).toHaveLength(2);
		expect(made.size).toBe(1);
		expect([...made][0]).toEqual(expect.any(String));
	});

	it('is not tried at all while the signal is known to be gone', async () => {
		const asked = service(taken);
		noteNoSignal();

		const response = await writeMessage('On my way');

		expect(asked).toEqual([]);
		expect(response.status).toBe(201);
		expect(await response.json()).toMatchObject({ body: 'On my way', senderName: 'You' });
	});

	it('waits behind one for the same Client, and not for another', async () => {
		noteNoSignal();
		const asked = service(taken);
		await writeMessage('First');
		noteSignal();

		await writeMessage('Second');
		await write(`/api/practices/${PRACTICE}/engagements/e-2/messages`, 'POST', { body: 'Another' });

		expect(asked.map(({ body }) => body.body)).toEqual(['Another']);
		expect(waiting().map((each) => bodyOf(each).body)).toEqual(['First', 'Second']);
	});

	it('says who added the Visit, for the form that added it', async () => {
		noteNoSignal();
		unsentState.writer = { staffId: 'staff-1', name: 'Priya Raman' };

		const own = await write(VISITS, 'POST', {});
		const forAnother = await write(VISITS, 'POST', { staffId: 'staff-2' });

		expect(await own.json()).toMatchObject({ staffId: 'staff-1', notifiedStaffIds: [] });
		expect(await forAnother.json()).toMatchObject({ staffId: 'staff-2' });
	});

	it('sends what was written of a Visit added here to the Visit the service made', async () => {
		const visitId = await addVisitWithNotes();
		await writeNotes('Of another Visit');
		noteSignal();
		const asked = service(taken);

		await didSendUnsent(apiFetch);

		expect(asked.map(({ path }) => path)).toEqual([VISITS, `${VISITS}/v-new/notes`, NOTES]);

		// A form still open on the name the device gave it.
		await write(`${VISITS}/${visitId}/place`, 'PATCH', { place: 'home' });
		await didSendUnsent(apiFetch);
		expect(asked.at(-1)?.path).toBe(`${VISITS}/v-new/place`);
	});

	it('leaves what was written of a Visit that was not taken until the Visit is', async () => {
		await addVisitWithNotes();
		noteSignal();
		const asked = service(() => Response.json({ code: 'VALIDATION', message: 'No' }, { status: 400 }));

		await didSendUnsent(apiFetch);
		expect(asked).toHaveLength(1);
		expect(unsentState.count).toBe(2);

		await deleteUnsent(first().id);
		expect(unsentState.writes).toEqual([]);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it('is two where a start and a length were both written', async () => {
		noteNoSignal();
		await write(`${VISITS}/v-1/timing`, 'PATCH', { startedAt: 'a', durationMinutes: 45, was: { durationMinutes: 30 } });

		expect(waiting().map((each) => bodyOf(each))).toEqual([
			{ startedAt: 'a', was: { durationMinutes: 30 } },
			{ durationMinutes: 45, was: { durationMinutes: 30 } }
		]);
	});

	it('says whether a write was kept', async () => {
		service(taken);
		expect(await wasKept(() => writeMessage('Sent'))).toBe(false);
		noteNoSignal();
		expect(await wasKept(() => writeMessage('Kept'))).toBe(true);
	});
});

/**
A service that has the write and takes its time to say so.
*/
function slowService() {
	const answer = Promise.withResolvers<Response>();
	const asked = service((_, count) => (count === 1 ? answer.promise : Response.json({})));
	return { asked, answer };
}

describe('what a Visit says, on a slow connection (#4763)', () => {
	it('is let go as not sent yet, then sent once the answer comes, and never sent twice', async () => {
		const { asked, answer } = slowService();

		expect(await wasKept(() => write(`${VISITS}/v-1/timing`, 'PATCH', { startedAt: '2027-01-04T15:00:00Z', durationMinutes: 480 }))).toBe(true);
		expect(unsentState.count).toBe(2);
		expect(await rawRows('unsent')).toHaveLength(2);

		const sending = didSendUnsent(apiFetch);
		answer.resolve(Response.json({}));
		expect(await sending).toBe(true);

		expect(asked).toHaveLength(1);
		expect(unsentState.count).toBe(0);
		expect(unsentState.sent).toBeGreaterThan(0);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it('is not kept where the answer comes in time', async () => {
		service(() => Response.json({}));

		expect(await wasKept(() => writeNotes('Slept well'))).toBe(false);
	});

	it('holds what is written after it until its own answer comes', async () => {
		const { asked, answer } = slowService();
		await writeNotes('First');
		await writeNotes('Second', { notes: 'First' });
		const sending = didSendUnsent(apiFetch);
		await new Promise((resolve) => { setTimeout(resolve, 20); });
		expect(asked).toHaveLength(1);

		answer.resolve(Response.json({}));
		await sending;

		expect(asked.map(({ body }) => body.notes)).toEqual(['First', 'Second']);
	});

	it('is given back, with why, where the service would not have it', async () => {
		const { answer } = slowService();
		await writeNotes('Slept well');
		expect(await takeRefused('v-1')).toBeUndefined();

		answer.resolve(Response.json({ code: 'INVALID_ARGUMENT', message: 'That is too long.' }, { status: 400 }));
		await vi.waitFor(() => expect(first().problem).toMatchObject({ kind: 'refused' }));

		expect(await takeRefused('v-1')).toBe('That is too long.');
		expect(unsentState.writes).toEqual([]);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it('waits to be sent again where the service has no answer yet', async () => {
		const { asked, answer } = slowService();
		await writeNotes('Slept well');
		answer.resolve(new Response('', { status: 503 }));
		await new Promise((resolve) => { setTimeout(resolve, 20); });

		expect(unsentState.count).toBe(1);
		await didSendUnsent(apiFetch);
		expect(asked).toHaveLength(2);
		expect(unsentState.count).toBe(0);
	});

	it('waits for the signal where the connection goes in the end', async () => {
		const { answer } = slowService();
		await writeNotes('Slept well');
		answer.reject(new TypeError('Failed to fetch'));

		await vi.waitFor(() => expect(signalState.isLost).toBe(true));
		expect(unsentState.count).toBe(1);
	});

	it('waits for its answer where the device cannot store it', async () => {
		const { answer } = slowService();
		await emptyDevice();
		giveSecret(LATER_SECRET);
		setTimeout(() => answer.resolve(Response.json({})), SLOW_MS * 5);

		expect(await wasKept(() => writeNotes('Slept well'))).toBe(false);
	});

	it('makes a Message wait for its answer, slow or not', async () => {
		const { answer } = slowService();
		setTimeout(() => answer.resolve(Response.json({ messageId: 'm-1' }, { status: 201 })), SLOW_MS * 2);

		expect(await wasKept(() => writeMessage('On my way'))).toBe(false);
	});
});

describe('what is never kept', () => {
	it.each([
		['a payment', `/api/practices/${PRACTICE}/invoices/i-1/payments`, 'POST', { amountCents: 100 }],
		['an Invoice', `${CARE}/invoices`, 'POST', { amountCents: 100 }],
		['an Engagement status change and its note', `${CARE}/status`, 'PUT', { status: 'ended', endingNote: 'Moved away' }],
		['several Visits at once', `${VISITS}/batch`, 'POST', { visits: [] }],
		['a Visit that answers a request', VISITS, 'POST', { visitRequestId: 'r-1' }],
		['a Message that closes a request', MESSAGES, 'POST', { body: 'Yes', closesVisitRequestId: 'r-1' }]
	])('refuses %s with no signal, in the words of a dropped connection', async (_, path, method, body) => {
		service(unreachable);

		await expect(write(path, method, body)).rejects.toThrow(CONNECTION_PROBLEM);

		expect(await rawRows('unsent')).toEqual([]);
		expect(unsentState.count).toBe(0);
	});

	it('refuses a Message with a photo', async () => {
		service(unreachable);
		vi.mocked(fetch).mockImplementation(unreachable);
		await expect(apiFetch(MESSAGES, { method: 'POST', body: new FormData() })).rejects.toThrow(CONNECTION_PROBLEM);
		expect(unsentState.count).toBe(0);
	});

	it('refuses where no Staff session holds the device', async () => {
		expireSecret();
		service(unreachable);
		await expect(writeMessage('On my way')).rejects.toThrow(CONNECTION_PROBLEM);
	});

	it('refuses where the device cannot store it, and still sends it with a signal', async () => {
		await emptyDevice();
		giveSecret(LATER_SECRET);
		service(unreachable);
		await expect(writeMessage('On my way')).rejects.toThrow(CONNECTION_PROBLEM);

		const asked = service(taken);
		await writeMessage('On my way');
		expect(asked).toHaveLength(1);
		expect(unsentState.count).toBe(0);
	});

	it('throws what is not a lost connection as it is', async () => {
		service(() => Promise.reject(new DOMException('stopped', 'AbortError')));
		await expect(writeMessage('On my way')).rejects.toThrow('stopped');
		expect(unsentState.count).toBe(0);
	});
});

describe('the person who wrote it', () => {
	it('sends it after signing in again, once the session has timed out', async () => {
		noteNoSignal();
		await writeMessage('On my way');
		expireSecret();
		forgetUnsentWrites();
		await loadUnsent();
		expect(unsentState.count).toBe(0);
		expect(await rawRows('unsent')).toHaveLength(1);

		giveSecret(LATER_SECRET);
		await replaceCopy(PRACTICE, LATER_SECRET, allowed('staff-1', 'e-1'));
		noteSignal();
		const asked = service(taken);
		await didSendUnsent(apiFetch);

		expect(asked.map(({ body }) => body.body)).toEqual(['On my way']);
	});

	it('is the only one who sends or reads it on the same device', async () => {
		noteNoSignal();
		await writeMessage('On my way');
		expireSecret();
		forgetUnsentWrites();

		giveSecret(LATER_SECRET);
		await replaceCopy(PRACTICE, LATER_SECRET, allowed('staff-2', 'e-1'));
		noteSignal();
		const asked = service(taken);
		await didSendUnsent(apiFetch);

		expect(asked).toEqual([]);
		expect(unsentState.writes).toEqual([]);
	});
});

async function refusedWith(body: object, status: number): Promise<void> {
	service(() => Response.json(body, { status }));
	await didSendUnsent(apiFetch);
}

describe('a write the service did not take', () => {
	it('waits while the service is not there, or asks for it later', async () => {
		noteNoSignal();
		await writeMessage('On my way');
		service(unreachable);
		expect(await didSendUnsent(apiFetch)).toBe(false);

		for (const answer of [
			new Response(undefined, { status: 503 }),
			new Response(undefined, { status: 429 }),
			new Response(undefined, { status: 409, headers: { 'Retry-After': '1' } })
		]) {
			service(() => answer);
			expect(await didSendUnsent(apiFetch)).toBe(true);
			expect(unsentState.hasWaiting).toBe(true);
		}
	});

	it('stands with what the record holds now, and saves over it when that is the choice', async () => {
		noteNoSignal();
		await writeNotes('Mine', { notes: 'Before' });
		await writeNotes('Mine, finished', { notes: 'Mine' });
		await refusedWith({ code: 'CHANGED_SINCE', message: 'changed', now: { notes: 'Theirs' } }, 409);

		expect(unsentState.writes).toHaveLength(1);
		expect(first().problem).toEqual({ kind: 'changed', now: { notes: 'Theirs' } });
		expect(bodyOf(first())).toEqual({ notes: 'Mine, finished', was: { notes: 'Before' } });
		expect(unsentState.hasWaiting).toBe(false);
		await reload();
		expect(first().problem).toBeDefined();

		const asked = service(taken);
		await didSendUnsent(apiFetch);
		expect(asked).toEqual([]);
		await sendAllTheSame(first().id);
		await didSendUnsent(apiFetch);
		expect(asked.map(({ body }) => body)).toEqual([{ notes: 'Mine, finished', was: { notes: 'Theirs' } }]);
		expect(unsentState.count).toBe(0);
	});

	it('asks about one field and leaves the Visit’s others alone', async () => {
		noteNoSignal();
		await write(`${VISITS}/v-1/timing`, 'PATCH', { startedAt: 'a', durationMinutes: 45 });
		service(({ body }) =>
			'startedAt' in body ? Response.json({ code: 'CHANGED_SINCE', message: 'changed' }, { status: 409 }) : Response.json({})
		);

		await didSendUnsent(apiFetch);

		expect(waiting().map((each) => [bodyOf(each).startedAt, each.problem])).toEqual([['a', { kind: 'changed', now: {} }]]);
	});

	it('keeps the refusal’s words, and allows an overlap once it was read', async () => {
		noteNoSignal();
		await write(VISITS, 'POST', { scheduledAt: 'a' });
		const { key } = first();
		await refusedWith({ code: 'CONFLICT', message: 'You already have a Visit then', overlaps: [] }, 409);
		expect(first().problem).toEqual({ kind: 'refused', words: 'You already have a Visit then', canAllow: true });

		const asked = service(taken);
		await sendAllTheSame(first().id);
		await didSendUnsent(apiFetch);

		expect(asked[0]?.body).toEqual({ scheduledAt: 'a', allowOverlap: true });
		expect(asked[0]?.key).not.toBe(key);
	});

	it('is refused in plain words where the answer cannot be read, and goes again as it was', async () => {
		noteNoSignal();
		await writeMessage('On my way');
		service(() => new Response('not JSON', { status: 400 }));
		await didSendUnsent(apiFetch);
		expect(first().problem).toMatchObject({ kind: 'refused', canAllow: false });

		const asked = service(() => new Response('not JSON', { status: 201 }));
		await sendAllTheSame(first().id);
		await didSendUnsent(apiFetch);
		expect(asked[0]?.body).toEqual({ body: 'On my way' });
	});

	it('is asked about when it was tried too long ago to be told apart', async () => {
		service(unreachable);
		await writeMessage('On my way');
		await writeNotes('Slept well');
		const later = Date.now() + KEY_STANDS_MS + 1000;
		vi.spyOn(Date, 'now').mockReturnValue(later);
		const asked = service(taken);

		await didSendUnsent(apiFetch);

		// Notes written twice say the same thing.
		expect(asked.map(({ path }) => path)).toEqual([NOTES]);
		expect(waiting().map(({ problem }) => problem)).toEqual([{ kind: 'maybe' }]);
		await sendAllTheSame(defined(waiting()[0]).id);
		await didSendUnsent(apiFetch);
		expect(asked.at(-1)?.path).toBe(MESSAGES);
	});

	it('does nothing for one that is gone or has nothing to settle', async () => {
		noteNoSignal();
		await writeMessage('On my way');
		const { id } = first();
		await sendAllTheSame(id);
		expect(first().problem).toBeUndefined();
		await deleteUnsent(id);
		await deleteUnsent(id);
		await sendAllTheSame(id);
		expect(unsentState.writes).toEqual([]);
	});

	it('goes no further where the device can no longer store what happened', async () => {
		noteNoSignal();
		await writeMessage('On my way');
		noteSignal();
		const asked = service(() => {
			throw new Error('nothing is sent');
		});
		vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
			throw new DOMException('full', 'QuotaExceededError');
		});

		expect(await didSendUnsent(apiFetch)).toBe(true);
		expect(asked).toEqual([]);
		expect(unsentState.count).toBe(1);
	});
});

describe('what was sent', () => {
	it('stays until its own list is read again', async () => {
		noteNoSignal();
		await writeMessage('On my way');
		await writeNotes('Slept well');
		noteSignal();
		const before = unsentState.sent;
		service(taken);
		await didSendUnsent(apiFetch);
		await loadUnsent();
		expect(unsentState.writes).toHaveLength(2);

		noteListRead('e-1', 'messages', before);
		noteListRead('e-2', 'messages', unsentState.sent);
		expect(unsentState.writes).toHaveLength(2);
		noteListRead('e-1', 'messages', unsentState.sent);
		expect(unsentState.writes.map(({ kind }) => kind)).toEqual(['notes']);
		noteListRead('e-1', 'visits', unsentState.sent);
		expect(unsentState.writes).toEqual([]);
	});

	it('reads again what was written while it was opening', async () => {
		noteNoSignal();
		await writeMessage('First');
		const opening = loadUnsent();
		await writeMessage('Second');
		await opening;
		expect(waiting().map((each) => bodyOf(each).body)).toEqual(['First', 'Second']);
	});
});
