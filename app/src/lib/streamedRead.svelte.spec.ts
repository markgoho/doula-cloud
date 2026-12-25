import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import { jsonResponse } from './testResponse.js';

const apiFetch = vi.hoisted(() => vi.fn());
const didFollowSessionRefusal = vi.hoisted(() => vi.fn(async () => false));
// Own mock: asserts apiFetch's three arguments and defaults didFollowSessionRefusal to false; no other spec shares that.
vi.mock('./api.js', () => ({ apiFetch, didFollowSessionRefusal }));
const page = vi.hoisted(() => ({ url: new URL('http://localhost/practices/p-1/invoices') }));
vi.mock('./appState.svelte.js', () => ({ page }));

const { Streamed, mapRead, streamRead } = await import('./streamedRead.svelte.js');
type StreamedRead<Value> = import('./streamedRead.svelte.js').StreamedRead<Value>;
const { heldRead, heldReadState, hold, holdKey, noteWrite, writesSoFar } = await import('./heldReads.svelte.js');

afterEach(() => {
	apiFetch.mockReset();
	didFollowSessionRefusal.mockReset();
	didFollowSessionRefusal.mockImplementation(async () => false);
});

describe('streamRead', () => {
	it('reads the body of a response that landed', async () => {
		apiFetch.mockResolvedValue(jsonResponse({ balance: 3 }));

		await expect(streamRead('GET /api/practices/{practiceId}/billing', { practiceId: 'practice-1' })).resolves.toEqual({
			isLoaded: true,
			value: { balance: 3 }
		});
		expect(apiFetch).toHaveBeenCalledWith('/api/practices/practice-1/billing', {}, undefined);
	});

	it("reads through the load's own fetch when given one", async () => {
		const loadFetch = vi.fn();
		apiFetch.mockImplementation(async () => Response.json({ balance: 3 }));

		await streamRead('GET /api/practices/{practiceId}/billing', { practiceId: 'practice-1' }, { fetcher: loadFetch });

		expect(apiFetch).toHaveBeenCalledWith('/api/practices/practice-1/billing', {}, loadFetch);
	});

	it('puts the query after the path the route builds', async () => {
		apiFetch.mockImplementation(async () => Response.json({ balance: 3 }));

		await streamRead('GET /api/practices/{practiceId}/billing', { practiceId: 'practice-1' }, { query: new URLSearchParams({ cursor: 'a b' }) });

		expect(apiFetch).toHaveBeenCalledWith('/api/practices/practice-1/billing?cursor=a+b', {}, undefined);
	});

	it('carries a refused response through unread', async () => {
		const response = jsonResponse('no', 403);
		apiFetch.mockResolvedValue(response);

		await expect(streamRead('GET /api/practices/{practiceId}/billing', { practiceId: 'practice-1' })).resolves.toEqual({ isLoaded: false, response });
	});

	// A hovered link that was never clicked leaves its read unconsumed, so
	// a fetch that throws must not reject.
	it('reads a fetch that threw as a failure with no response', async () => {
		apiFetch.mockRejectedValue(new TypeError('offline'));

		await expect(streamRead('GET /api/practices/{practiceId}/billing', { practiceId: 'practice-1' })).resolves.toEqual({ isLoaded: false });
	});
});

function landed<Value>(value: Value): Promise<StreamedRead<Value>> {
	return Promise.resolve({ isLoaded: true, value });
}

function refused(status: number): Promise<StreamedRead<never>> {
	return Promise.resolve({ isLoaded: false, response: jsonResponse('no', status) });
}

describe('mapRead', () => {
	it('shapes a value that landed', async () => {
		await expect(mapRead(landed(2), (value) => value * 2)).resolves.toEqual({
			isLoaded: true,
			value: 4
		});
	});

	it('passes a failure through', async () => {
		const failed = { isLoaded: false } as const;

		await expect(mapRead(Promise.resolve(failed), () => 'never')).resolves.toBe(failed);
	});
});

/**
A `Streamed` following whatever read `current` holds, as a screen's would.
*/
function follow<Value>(first: Promise<StreamedRead<Value>>) {
	const source = $state({ current: first });
	let streamed!: InstanceType<typeof Streamed<Value>>;
	const stop = $effect.root(() => {
		streamed = new Streamed(() => source.current);
	});
	flushSync();
	return {
		streamed,
		next: (read: Promise<StreamedRead<Value>>) => {
			source.current = read;
			flushSync();
		},
		stop
	};
}

describe('Streamed', () => {
	it('holds nothing while the read runs, then the value it lands', async () => {
		const read = Promise.withResolvers<StreamedRead<number>>();
		const { streamed, stop } = follow(read.promise);

		expect(streamed.value).toBeUndefined();
		expect(streamed.failure).toBeUndefined();

		read.resolve({ isLoaded: true, value: 7 });
		await vi.waitFor(() => expect(streamed.value).toBe(7));
		stop();
	});

	// A narrowing or an invalidation runs `load` again: the screen keeps
	// its rows until the next read lands, rather than dropping back to its
	// loading state.
	it('keeps the last value while a later read runs', async () => {
		const { streamed, next, stop } = follow(Promise.resolve({ isLoaded: true as const, value: 1 }));
		await vi.waitFor(() => expect(streamed.value).toBe(1));

		const later = Promise.withResolvers<StreamedRead<number>>();
		next(later.promise);
		expect(streamed.value).toBe(1);

		later.resolve({ isLoaded: true, value: 2 });
		await vi.waitFor(() => expect(streamed.value).toBe(2));
		stop();
	});

	// The Invoices list holds a Back's place until the read it came back to lands (#2746).
	it('says a read is running until it settles, landed or failed', async () => {
		const { streamed, next, stop } = follow(Promise.resolve({ isLoaded: true as const, value: 1 }));
		await vi.waitFor(() => expect(streamed.isPending).toBe(false));

		const later = Promise.withResolvers<StreamedRead<number>>();
		next(later.promise);
		expect(streamed.isPending).toBe(true);

		later.resolve({ isLoaded: false });
		await vi.waitFor(() => expect(streamed.isPending).toBe(false));
		stop();
	});

	it('ignores a read that was overtaken', async () => {
		const overtaken = Promise.withResolvers<StreamedRead<number>>();
		const { streamed, next, stop } = follow(overtaken.promise);
		next(Promise.resolve({ isLoaded: true, value: 2 }));
		await vi.waitFor(() => expect(streamed.value).toBe(2));

		overtaken.resolve({ isLoaded: true, value: 1 });
		await Promise.resolve();
		expect(streamed.value).toBe(2);
		stop();
	});

	it('draws a refusal as the ErrorPage kind its reason names', async () => {
		const { streamed, stop } = follow<number>(
			Promise.resolve({ isLoaded: false, response: Response.json({ code: 'PRACTICE_PENDING_DELETION' }, { status: 403 }) })
		);

		await vi.waitFor(() => expect(streamed.failure).toBe('practiceLocked'));
		stop();
	});

	it.each([
		[404, 'notFound'],
		[500, 'problem']
	])('draws a %i as %s', async (status, kind) => {
		const { streamed, stop } = follow<number>(Promise.resolve({ isLoaded: false, response: new Response('', { status }) }));

		await vi.waitFor(() => expect(streamed.failure).toBe(kind));
		stop();
	});

	it("keeps the refusal's own code and sentence beside its kind (#2270)", async () => {
		const { streamed, stop } = follow<number>(
			Promise.resolve({
				isLoaded: false,
				response: Response.json({ code: 'ATTACHMENT_ENDED', message: 'Your work ended.' }, { status: 410 })
			})
		);

		await vi.waitFor(() => expect(streamed.refusal).toEqual({ code: 'ATTACHMENT_ENDED', message: 'Your work ended.' }));
		stop();
	});

	it('draws a read that never reached the server as unreachable, not a problem on our end (ADR-0059)', async () => {
		const { streamed, stop } = follow<number>(Promise.resolve({ isLoaded: false }));

		await vi.waitFor(() => expect(streamed.failure).toBe('unreachable'));
		stop();
	});

	it('drops the rows it held when a later read fails', async () => {
		const { streamed, next, stop } = follow(Promise.resolve({ isLoaded: true as const, value: 1 }));
		await vi.waitFor(() => expect(streamed.value).toBe(1));

		next(Promise.resolve({ isLoaded: false }));

		await vi.waitFor(() => expect(streamed.failure).toBe('unreachable'));
		expect(streamed.value).toBeUndefined();
		stop();
	});

	it('clears a failure once a later read lands', async () => {
		const { streamed, next, stop } = follow<number>(Promise.resolve({ isLoaded: false }));
		await vi.waitFor(() => expect(streamed.failure).toBe('unreachable'));

		next(Promise.resolve({ isLoaded: true, value: 3 }));

		await vi.waitFor(() => expect(streamed.value).toBe(3));
		expect(streamed.failure).toBeUndefined();
		stop();
	});

	// An ended session, a second factor, a Terms agreement: the browser is
	// leaving, so the screen keeps its loading state rather than drawing
	// the refusal for a frame.
	it('stays loading while a session refusal sends the browser elsewhere', async () => {
		didFollowSessionRefusal.mockImplementation(async () => true);
		const response = new Response('', { status: 401 });
		const { streamed, stop } = follow<number>(Promise.resolve({ isLoaded: false, response }));

		await vi.waitFor(() => expect(didFollowSessionRefusal).toHaveBeenCalledWith(response));
		await Promise.resolve();
		expect(streamed.failure).toBeUndefined();
		expect(streamed.value).toBeUndefined();
		stop();
	});

	it('draws nothing for a failure that was overtaken while it was read', async () => {
		const refusal = Promise.withResolvers<boolean>();
		didFollowSessionRefusal.mockImplementationOnce(() => refusal.promise);
		const { streamed, next, stop } = follow<number>(
			Promise.resolve({ isLoaded: false, response: new Response('', { status: 403 }) })
		);
		await vi.waitFor(() => expect(didFollowSessionRefusal).toHaveBeenCalledOnce());

		next(Promise.resolve({ isLoaded: true, value: 4 }));
		await vi.waitFor(() => expect(streamed.value).toBe(4));
		refusal.resolve(false);
		await new Promise((resolve) => { setTimeout(resolve, 0); });

		expect(streamed.failure).toBeUndefined();
		expect(streamed.value).toBe(4);
		stop();
	});
});

/**
A held `Streamed` (#3603), as a screen opened again would build one.
*/
function followHeld<Value>(read: Promise<StreamedRead<Value>>) {
	let streamed!: InstanceType<typeof Streamed<Value>>;
	const stop = $effect.root(() => {
		streamed = new Streamed(() => read, { hold: 'list', holdSearch: [] });
	});
	flushSync();
	return { streamed, stop };
}

describe('a held Streamed (#3603)', () => {
	it('holds what its read lands', async () => {
		const { streamed, stop } = followHeld(landed(1));
		await vi.waitFor(() => expect(streamed.value).toBe(1));

		expect(heldRead(holdKey('list', []))).toEqual({ value: 1 });
		stop();
	});

	it('does not hold a read again after a write, when an invalidation of something else hands it over again (#4628)', async () => {
		let given = $state.raw({ read: landed(1) });
		const stop = $effect.root(() => {
			new Streamed(() => given.read, { hold: 'list', holdSearch: [] });
		});
		flushSync();
		await vi.waitFor(() => expect(heldRead(holdKey('list', []))).toEqual({ value: 1 }));

		noteWrite('/api/practices/practice-1/clients');
		given = { ...given };
		flushSync();
		await given.read;
		await Promise.resolve();

		expect(heldRead(holdKey('list', []))).toBeUndefined();
		stop();
	});

	it('draws what was held at once, then the read behind it', async () => {
		hold(holdKey('list', []), 1, writesSoFar());
		const behind = Promise.withResolvers<StreamedRead<number>>();

		const { streamed, stop } = followHeld(behind.promise);

		expect(streamed.value).toBe(1);
		behind.resolve({ isLoaded: true, value: 2 });
		await vi.waitFor(() => expect(streamed.value).toBe(2));
		expect(streamed.isPending).toBe(false);
		stop();
	});

	it('draws nothing behind a person typing once the screen has closed', async () => {
		hold(holdKey('list', []), 1, writesSoFar());
		const field = document.createElement('textarea');
		document.body.append(field);
		field.focus();
		const { streamed, stop } = followHeld(landed(2));
		await vi.waitFor(() => expect(heldRead(holdKey('list', []))).toEqual({ value: 2 }));

		stop();
		field.blur();
		await new Promise((settled) => { setTimeout(settled, 20); });

		expect(streamed.value).toBe(1);
		field.remove();
	});

	it('keeps what was held when the read behind it fails, and says it may be out of date', async () => {
		hold(holdKey('list', []), 1, writesSoFar());

		const { streamed, stop } = followHeld<number>(Promise.resolve({ isLoaded: false }));

		await vi.waitFor(() => expect(heldReadState.isOutOfDate).toBe(true));
		expect(streamed.value).toBe(1);
		expect(streamed.failure).toBeUndefined();
		stop();
	});

	it('drops what was held when the read behind it is refused', async () => {
		hold(holdKey('list', []), 1, writesSoFar());

		const { streamed, stop } = followHeld<number>(refused(403));

		await vi.waitFor(() => expect(streamed.failure).toBe('refused'));
		expect(streamed.value).toBeUndefined();
		expect(heldRead(holdKey('list', []))).toBeUndefined();
		stop();
	});

	it('starts from what another page holds of the same thing, and drops both when refused (#4762)', async () => {
		hold('record /1?', 1, writesSoFar());
		const behind = Promise.withResolvers<StreamedRead<number>>();
		let streamed!: InstanceType<typeof Streamed<number>>;
		const stop = $effect.root(() => {
			streamed = new Streamed(() => behind.promise, { hold: 'part', holdSearch: [], startsFrom: () => 'record /1?' });
		});
		flushSync();
		expect(streamed.value).toBe(1);

		behind.resolve(refused(403));
		await vi.waitFor(() => expect(streamed.failure).toBe('refused'));

		expect(streamed.value).toBeUndefined();
		expect(heldRead('record /1?')).toBeUndefined();
		stop();
	});

	it('does not call the page out of date when the screen closes first, or while the browser is sent elsewhere', async () => {
		hold(holdKey('list', []), 1, writesSoFar());
		didFollowSessionRefusal.mockImplementation(async () => true);

		const { stop } = followHeld<number>(Promise.resolve({ isLoaded: false, response: new Response('', { status: 401 }) }));
		await vi.waitFor(() => expect(didFollowSessionRefusal).toHaveBeenCalled());
		expect(heldReadState.isOutOfDate).toBe(false);
		stop();

		const { stop: close } = followHeld<number>(new Promise(() => {}));
		close();
		expect(heldReadState.isOutOfDate).toBe(false);
	});
});
