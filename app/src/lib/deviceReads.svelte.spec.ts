import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from './api.js';
import { FOLLOW_MS, SILENCE_AFTER_LOSS_MS, SILENCE_MS, keepAnswers, keepWaiting } from './deviceReads.js';
import { PRACTICE_ROWS, readKept, replaceCopy } from './deviceStore.js';
import { CONNECTION_PROBLEM, RefusalError } from './formErrors.js';
import { forgetHeldReads } from './heldReads.svelte.js';
import { PageRead } from './pageRead.svelte.js';
import { SectionState } from './sectionState.svelte.js';
import { forgetSignal, noteNoSignal, noteSignal, readAgainWithSignal, signalState, turnPage } from './signalState.svelte.js';
import {
	PRACTICE,
	SECRET,
	allowed,
	emptyDevice,
	engagementsKept,
	everythingOnDisk,
	expireSecret,
	giveSecret,
	rawRows,
	signedInWith
} from '#testing/deviceStore.js';

const AT = `/api/practices/${PRACTICE}`;
const RECORD = `${AT}/engagements/e-1`;
const VISITS = `${RECORD}/visits`;
const CLIENT = `${AT}/clients/client-1`;
const LIST = `${AT}/clients`;
const jsonResponse = (body: unknown, status = 200) => Response.json(body, { status });
const address = location.href;

const unreachable = () => Promise.reject(new TypeError('Failed to fetch'));

/**
The service, answering every request the same way, and what it was asked.
*/
function service(answer: (path: string, init: RequestInit) => Response | Promise<Response>) {
	const asked: string[] = [];
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
		asked.push(input as string);
		return answer(input as string, init!);
	});
	return asked;
}

/**
Reads each path once with the service there, waits until the device has it, then
takes the service away.
*/
async function setupRead(answers: Record<string, unknown>, { status = 200 } = {}) {
	await signedInWith(allowed('staff-1', 'e-1', 'e-2'));
	service((path) => jsonResponse(answers[path], status));
	const { length: before } = await rawRows('kept');
	for (const path of Object.keys(answers)) await apiFetch(path);
	await vi.waitFor(async () => {
		const rows = await rawRows('kept');
		expect(rows.length).toBeGreaterThanOrEqual(before + Object.keys(answers).length);
	});
	service(unreachable);
}

const bodyOf = async (path: string) => {
	const response = await apiFetch(path);
	return response.json() as Promise<unknown>;
};

/*
 * Keeping is not waited for by the read, so a spec that expects nothing kept
 * gives it the time it would have taken.
 */
const settled = () => new Promise<void>((resolve) => {
		setTimeout(resolve, 60);
	});

beforeEach(emptyDevice);

afterEach(async () => {
	vi.restoreAllMocks();
	vi.useRealTimers();
	forgetSignal();
	forgetHeldReads();
	history.replaceState(history.state, '', address);
	await emptyDevice();
});

describe('a read with no signal', () => {
	it('is answered with what the device had, and says when that was', async () => {
		const before = Date.now();
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' } });

		expect(await bodyOf(RECORD)).toEqual({ clientName: 'Millie Boyd' });

		expect(signalState.isLost).toBe(true);
		expect(signalState.savedAt).toBeGreaterThanOrEqual(before);
	});

	it('of what the device does not hold says the connection was lost', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		service(unreachable);

		await expect(apiFetch(RECORD)).rejects.toThrow(CONNECTION_PROBLEM);
		await expect(apiFetch(`${RECORD}/invoices`)).rejects.toThrow(CONNECTION_PROBLEM);

		expect(signalState).toMatchObject({ isLost: true, savedAt: undefined });
	});

	it('is not one the person gave up on', async () => {
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' } });
		service(() => Promise.reject(new DOMException('left', 'AbortError')));

		await expect(apiFetch(RECORD)).rejects.toThrow('left');
	});

	it('answers that no plan has been started, where none had been', async () => {
		await setupRead({ [`${RECORD}/plans/birth_plan`]: { message: 'none' } }, { status: 404 });

		const response = await apiFetch(`${RECORD}/plans/birth_plan`);

		expect(response.status).toBe(404);
	});

	it('is answered for a Client from any of their Engagements', async () => {
		await setupRead({ [CLIENT]: { id: 'client-1', phone: '(585) 555-0142' } });

		expect(await bodyOf(CLIENT)).toMatchObject({ id: 'client-1' });
		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-2'));

		expect(await bodyOf(CLIENT)).toEqual({ id: 'client-1', phone: '(585) 555-0142' });
	});

	it('is a connection problem on the Client portal, which keeps nothing', async () => {
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' } });
		history.replaceState(history.state, '', '/portal');

		await expect(apiFetch(RECORD)).rejects.toThrow(CONNECTION_PROBLEM);
		expect(signalState.isLost).toBe(false);
	});
});

const listed = (clientId: string, more = {}) => ({ clientId, name: clientId, ...more });

describe('the Clients list with no signal', () => {
	it('holds only the Clients the device does, in the order they were listed, and no amount', async () => {
		await signedInWith({
			...allowed('staff-1'),
			engagements: ['client-2', 'client-1'].map((clientId, index) => ({ engagementId: `e-${index + 1}`, clientId }))
		});
		service(() => jsonResponse({ items: [listed('client-9'), listed('client-1', { owedCents: 500 }), listed('client-2')], hasMore: true, clientCount: 40 }));
		await apiFetch(LIST);
		await vi.waitFor(async () => expect(await rawRows('kept')).toHaveLength(4));
		service(unreachable);

		expect(await bodyOf(`${LIST}?mine=true`)).toEqual({ items: [listed('client-1'), listed('client-2')], hasMore: false, clientCount: 2 });
		expect(await everythingOnDisk()).not.toContain('client-9');
	});

	it('is a connection problem when it was never read, and for a filter', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		service(unreachable);

		await expect(apiFetch(LIST)).rejects.toThrow(CONNECTION_PROBLEM);
		await expect(apiFetch(`${LIST}?owes=true`)).rejects.toThrow(CONNECTION_PROBLEM);
	});
});

const membership = (practiceId: string) => ({ practiceId, practiceName: practiceId, roles: ['doula'] });

describe('who is signed in, with no signal', () => {
	const STAFF = { staffId: 'staff-1', firstName: 'Lena', npi: '1', memberships: [membership(PRACTICE), membership('practice-9')] };

	it.each([
		['/api/staff/session', STAFF],
		['/api/session', { signedInAs: 'staff', staff: STAFF }]
	])('is answered to both reads after %s, with the Practices the device holds', async (path, body) => {
		await setupRead({ [path]: body });

		const staff = { staffId: 'staff-1', firstName: 'Lena', memberships: [membership(PRACTICE)] };
		expect(await bodyOf('/api/staff/session')).toEqual(staff);
		expect(await bodyOf('/api/session')).toEqual({ signedInAs: 'staff', staff });
		expect(signalState.savedAt).toBeUndefined();
	});

	it('is nobody the device knows when nothing was kept, or a Client is signed in', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		service(() => jsonResponse({ signedInAs: 'client' }));
		await apiFetch('/api/session');
		await settled();
		service(unreachable);

		await expect(apiFetch('/api/session')).rejects.toThrow(CONNECTION_PROBLEM);
	});

	it('keeps the Practice session, without what it says of money', async () => {
		await setupRead({ [`${AT}/session`]: { practiceName: 'Riverside', clientsCanPay: true, billingMode: 'stripe' } });

		expect(await bodyOf(`${AT}/session`)).toEqual({ practiceName: 'Riverside' });
	});
});

describe('an answer of the service', () => {
	it.each([401, 500, 503])('of %i is never replaced by the device, which keeps what it has', async (status) => {
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' } });
		service(() => jsonResponse({ message: 'refused' }, status));

		const response = await apiFetch(RECORD);
		await settled();

		expect(response.status).toBe(status);
		expect(await readKept(PRACTICE, 'e-1', 'record')).toBeDefined();
	});

	it.each([403, 404, 410])('of %i for the record deletes the Engagement from the device', async (status) => {
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' }, [VISITS]: { items: [] } });
		service(() => jsonResponse({ message: 'gone' }, status));

		const response = await apiFetch(RECORD);

		expect(response.status).toBe(status);
		await vi.waitFor(async () => expect(await engagementsKept()).toEqual(['e-2']));
		expect(await readKept(PRACTICE, 'e-1', 'visits')).toBeUndefined();
	});

	it('that refuses one part, or a Client, deletes that', async () => {
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' }, [VISITS]: { items: [] }, [CLIENT]: { id: 'client-1' } });
		await settled();
		service(() => jsonResponse({ message: 'gone' }, 404));

		await apiFetch(VISITS);
		await apiFetch(CLIENT);
		await apiFetch(LIST);

		await vi.waitFor(async () => expect(await readKept(PRACTICE, 'e-1', 'client')).toBeUndefined());
		expect(await readKept(PRACTICE, 'e-1', 'visits')).toBeUndefined();
		expect(await readKept(PRACTICE, 'e-1', 'record')).toBeDefined();
	});

	it('keeps its headers, and an empty one stays empty', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		service(() => new Response(undefined, { status: 204, headers: { 'X-Test': 'yes' } }));

		const response = await apiFetch(RECORD);

		expect(response.headers.get('X-Test')).toBe('yes');
		expect(await response.text()).toBe('');
	});

	it('that is not JSON is given on, and not kept', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		service(() => new Response('<html>'));

		const response = await apiFetch(RECORD);
		await settled();

		expect(await response.text()).toBe('<html>');
		expect(await readKept(PRACTICE, 'e-1', 'record')).toBeUndefined();
	});

	it('is not kept for an Engagement that is not on the device, nor from a route that is not named', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		const answers = [RECORD, `${AT}/engagements/e-9`, `${RECORD}/invoices`].map((path) => ({ path, status: 200, body: { path } }));

		await keepAnswers(answers, { at: Date.now(), secret: SECRET });
		await keepWaiting();

		expect(await readKept(PRACTICE, 'e-1', 'record')).toMatchObject({ value: { body: { path: RECORD } } });
		const disk = await everythingOnDisk();
		expect(disk).not.toContain('e-9');
		expect(await rawRows('kept')).toHaveLength(2);
	});

	it('is kept once the BFF has named the Engagement, when it came first', async () => {
		giveSecret(SECRET);
		service((path) => jsonResponse(path === '/api/staff/session' ? { staffId: 'staff-1', memberships: [] } : { id: 'client-1', items: [] }));
		await Promise.all([RECORD, CLIENT, `${AT}/session`, '/api/staff/session'].map((path) => apiFetch(path)));
		await settled();
		expect(await rawRows('kept')).toEqual([]);

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-1'));
		await keepWaiting();

		for (const [id, name] of [['e-1', 'record'], ['e-1', 'client'], [PRACTICE_ROWS, 'session'], [PRACTICE_ROWS, 'person']] as const) {
			expect(await readKept(PRACTICE, id, name)).toBeDefined();
		}
	});
});

/**
A service that sends one piece of its answer, then nothing until it is given up on.
*/
function stalled(_: string, { signal }: RequestInit): Response {
	return new Response(
		new ReadableStream({
			start(controller) {
				controller.enqueue(new TextEncoder().encode('{"clientName":'));
				signal!.addEventListener('abort', () => controller.error(signal!.reason));
			}
		})
	);
}

const silent = (_: string, { signal }: RequestInit) =>
	new Promise<Response>((_resolve, reject) => {
		signal!.addEventListener('abort', () => reject(signal!.reason as Error));
	});

describe('a service that goes silent', () => {
	it.each([
		['before it answers', silent],
		['part way through its answer', stalled]
	])('%s is given up on, and the device answers', async (_, answer) => {
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' } });
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		service(answer);

		const read = bodyOf(RECORD);
		await vi.advanceTimersByTimeAsync(SILENCE_MS + 1);

		expect(await read).toEqual({ clientName: 'Millie Boyd' });
	});

	it('is waited for longer when the device cannot answer', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		service(silent);
		const failed = vi.fn();
		const ask = async () => {
			try {
				await apiFetch(RECORD);
			} catch (error) {
				failed(error);
			}
		};

		const read = ask();
		await vi.advanceTimersByTimeAsync(SILENCE_MS + 1);
		expect(failed).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(SILENCE_MS);
		await read;

		expect(failed).toHaveBeenCalledWith(expect.objectContaining({ message: CONNECTION_PROBLEM }));
	});

	it('is waited for less right after a loss', async () => {
		await setupRead({ [RECORD]: { clientName: 'Millie Boyd' } });
		noteNoSignal();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		service(silent);

		const read = bodyOf(RECORD);
		await vi.advanceTimersByTimeAsync(SILENCE_AFTER_LOSS_MS + 1);

		expect(await read).toEqual({ clientName: 'Millie Boyd' });
	});
});

async function setupWrite(answer: () => Response | Promise<Response> = () => jsonResponse({ items: ['new'] })) {
	await setupRead({ [`${RECORD}/messages`]: { items: ['old'] } });
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const asked = service((_, { method }) => (method === 'POST' ? jsonResponse({}) : answer()));
	return { asked, write: (path = `${RECORD}/messages`) => apiFetch(path, { method: 'POST' }) };
}

describe('after a write', () => {
	it('the read it changed is made again, once, for the device', async () => {
		const { asked, write } = await setupWrite();

		await write();
		await write();
		await vi.advanceTimersByTimeAsync(FOLLOW_MS);
		vi.useRealTimers();

		await vi.waitFor(async () =>
			expect(await readKept(PRACTICE, 'e-1', 'messages')).toMatchObject({ value: { body: { items: ['new'] } } })
		);
		expect(asked).toHaveLength(3);
	});

	it('is read again for the device when the screen had asked before the write', async () => {
		const { asked, write } = await setupWrite();
		const { promise, resolve } = Promise.withResolvers<Response>();
		vi.mocked(fetch).mockImplementationOnce(() => promise);

		const screen = apiFetch(`${RECORD}/messages`);
		await vi.advanceTimersByTimeAsync(5);
		await write();
		resolve(jsonResponse({ items: ['old'] }));
		await screen;
		await vi.advanceTimersByTimeAsync(FOLLOW_MS);
		vi.useRealTimers();

		await vi.waitFor(() => expect(asked).toHaveLength(2));
	});

	it('nothing is asked when the screen has read it again', async () => {
		const { asked, write } = await setupWrite();

		await write();
		await apiFetch(`${RECORD}/messages`);
		await vi.advanceTimersByTimeAsync(FOLLOW_MS);
		await settledWithin();

		expect(asked).toHaveLength(2);
	});

	it('nothing is asked for what the device does not hold, or a mark that something was seen', async () => {
		const { asked, write } = await setupWrite();

		await write(`${AT}/engagements/e-9/messages`);
		await write(`${RECORD}/messages/seen`);
		await write(`${AT}/settings`);
		await vi.advanceTimersByTimeAsync(FOLLOW_MS);
		await settledWithin();

		expect(asked).toHaveLength(3);
	});

	it('the copy stays as it is when the signal goes', async () => {
		const { write } = await setupWrite(unreachable);

		await write();
		await vi.advanceTimersByTimeAsync(FOLLOW_MS);
		await settledWithin();

		expect(await readKept(PRACTICE, 'e-1', 'messages')).toMatchObject({ value: { body: { items: ['old'] } } });
	});
});

async function settledWithin() {
	vi.useRealTimers();
	await settled();
}

describe('when the page is turned', () => {
	it.each([
		['an Engagement', RECORD, '/practices/practice-1/engagements/e-1'],
		['a Client', CLIENT, '/practices/practice-1/clients/client-1'],
		['the Clients list', LIST, '/practices/practice-1/clients']
	])('what was read of %s is on its own page and no other', async (_, path, own) => {
		await setupRead({ [path]: { items: [listed('client-1')] } });
		await apiFetch(path);

		turnPage(own);
		expect(signalState.savedAt).toBeDefined();

		turnPage('/practices/practice-1/settings');
		expect(signalState.savedAt).toBeUndefined();
	});

	it('the time stays only for what is on the new page', () => {
		noteNoSignal(1000);
		noteNoSignal(2000, (pathname) => pathname === '/practices/practice-1/clients');
		expect(signalState.savedAt).toBe(1000);

		turnPage('/practices/practice-1/clients');
		expect(signalState.savedAt).toBe(2000);

		turnPage('/practices/practice-1');
		expect(signalState).toMatchObject({ isLost: true, hasAnswered: true, savedAt: undefined });
	});
});

describe('when the signal returns', () => {
	it('every read of the screen is made again, once', async () => {
		const page = new PageRead<string>();
		const failed = new PageRead<string>();
		const section = new SectionState<string[]>([]);
		const missing = new SectionState<string[]>([]);
		const answer = { text: 'from the device' };
		noteNoSignal(1000);
		await page.load(async () => answer.text, 'Failed');
		await section.load(async () => [answer.text], 'Failed');
		await failed.load(() => (signalState.isLost ? Promise.reject(new Error('lost')) : Promise.resolve('fresh')), 'Failed');
		await missing.load(() => (signalState.isLost ? Promise.reject(new Error('lost')) : Promise.resolve(['fresh'])), 'Failed');

		answer.text = 'fresh';
		noteSignal();

		await vi.waitFor(() => expect([page.value, failed.value, section.value, missing.value]).toEqual(['fresh', 'fresh', ['fresh'], ['fresh']]));
		expect(signalState).toMatchObject({ isLost: false, savedAt: undefined });
	});

	it('a section drawn from what was held is read again too, when that read is what found the signal gone', async () => {
		const answer = { text: 'held' };
		const read = async () => {
			if (answer.text === 'held again') noteNoSignal(1000);
			return [answer.text];
		};
		await new SectionState<string[]>([]).load(read, 'Failed', { hold: 'visits' });
		answer.text = 'held again';
		const section = new SectionState<string[]>([]);
		await section.load(read, 'Failed', { hold: 'visits' });
		await vi.waitFor(() => expect(section.value).toEqual(['held again']));

		noteSignal();
		await vi.waitFor(() => expect(signalState.isLost).toBe(true));
		await settled();

		answer.text = 'fresh';
		noteSignal();

		await vi.waitFor(() => expect(section.value).toEqual(['fresh']));
	});

	it('a section whose read is refused then says so', async () => {
		const section = new SectionState<string[]>([]);
		noteNoSignal(1000);
		await section.load(
			async () => {
				if (!signalState.isLost) throw new RefusalError('Gone', undefined, 404);
				return ['from the device'];
			},
			'Failed'
		);

		noteSignal();

		await vi.waitFor(() => expect(section.error).toBe('Gone'));
	});

	it('only the last read of a screen is made again, though an earlier one ended after it', async () => {
		noteNoSignal(1000);
		const first = Promise.withResolvers<string>();
		const page = new PageRead<string>();
		const section = new SectionState<string>('');
		const pageFirst = page.load(() => first.promise, 'Failed');
		const sectionFirst = section.load(() => first.promise, 'Failed');
		await page.load(async () => 'second', 'Failed');
		await section.load(async () => 'second', 'Failed');
		first.resolve('first');
		await Promise.all([pageFirst, sectionFirst]);
		await section.load(async () => 'second', 'Failed');

		noteSignal();
		await settled();

		expect([page.value, section.value]).toEqual(['second', 'second']);
	});

	it('a read of a screen the person has left is not', async () => {
		const read = vi.fn();
		noteNoSignal(1000);
		readAgainWithSignal({}, read);
		history.replaceState(history.state, '', '/somewhere-else');

		noteSignal();

		expect(read).not.toHaveBeenCalled();
	});

	it('nothing is read under a person who is typing, nor if it is lost again by then', async () => {
		const read = vi.fn();
		const field = document.createElement('textarea');
		document.body.append(field);
		field.focus();
		noteNoSignal(1000);
		readAgainWithSignal({}, read);

		noteSignal();
		expect(read).not.toHaveBeenCalled();
		expect(signalState.savedAt).toBe(1000);
		noteNoSignal(500);
		field.blur();
		await settled();
		expect(read).not.toHaveBeenCalled();
		expect(signalState.savedAt).toBe(500);

		noteSignal();
		expect(read).toHaveBeenCalledOnce();
		field.remove();
	});

	it('nothing is said to have returned that was not lost', () => {
		const { returns } = signalState;
		noteSignal();
		expect(signalState.returns).toBe(returns);
	});
});

it('a session that ended reads nothing from the device', async () => {
	await setupRead({ [RECORD]: { clientName: 'Millie Boyd' } });
	expireSecret();

	await expect(apiFetch(RECORD)).rejects.toThrow(CONNECTION_PROBLEM);
});
