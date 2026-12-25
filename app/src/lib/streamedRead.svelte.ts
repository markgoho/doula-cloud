import { untrack } from 'svelte';
import type { BffRoutes } from './bff.generated.js';
import { readRoute, routePath, type GetRoute, type JsonRoute, type RouteParameters } from './bffRoute.js';
import { apiFetch, didFollowSessionRefusal } from './api.js';
import { errorKindForStatus, type ErrorKind } from './errorPage.js';
import { parseRefusal } from './formErrors.js';
import {
	beginRefresh,
	dropHeld,
	heldRead,
	hold,
	holdKey,
	whenAtRest,
	writesSoFar,
	type HoldOptions
} from './heldReads.svelte.js';

/**
What a route's `load` hands its screen in place of the data itself
(#2249): the read, still running. A `load` that awaited its read held the
old screen up for the whole request after a click; one that returns the
read changes screen on the click, and the screen draws its loading state
until the read lands.

A read that failed carries its response, unread, so the screen can follow
an ended session the way `apiFetchWithSession` does. A read that never
reached the server carries none.
*/
export type StreamedRead<Value> =
	| { isLoaded: true; value: Value }
	| { isLoaded: false; response?: Response };

/**
Reads an API path for a route's `load`, through plain `apiFetch`: a `load`
also runs for a hovered link, which must not navigate anywhere. `route` is
the BFF route (ADR-0081) and `parameters` fill its wildcards, so the path and
the type of what lands come from the one string. `query` is the cursor and the
filters. Never rejects, so a read nobody consumes -- the hovered link that was
never clicked -- leaves no unhandled rejection behind. `fetcher` is the
`load`'s own `fetch`.
*/
export async function streamRead<R extends GetRoute & JsonRoute>(
	route: R,
	parameters: RouteParameters<R>,
	{ fetcher, query }: { fetcher?: typeof globalThis.fetch; query?: URLSearchParams } = {}
): Promise<StreamedRead<BffRoutes[R]>> {
	try {
		const response = await apiFetch(routePath(route, parameters, query), {}, fetcher);
		if (!response.ok) return { isLoaded: false, response };
		return { isLoaded: true, value: await readRoute(route, response) };
	} catch {
		return { isLoaded: false };
	}
}

/**
The value of a read that landed, shaped for the screen.
*/
export async function mapRead<Value, Mapped>(
	read: Promise<StreamedRead<Value>>,
	map: (value: Value) => Mapped
): Promise<StreamedRead<Mapped>> {
	const settled = await read;
	return settled.isLoaded ? { isLoaded: true, value: map(settled.value) } : settled;
}

/**
A screen's side of a `StreamedRead`. Construct it while the component
initializes: it follows the read it is given, and the next one whenever
`load` runs again (a narrowing, an invalidation).

`value` stays on the last read that landed while a later one runs, so a
screen that has drawn its rows keeps them rather than dropping back to
its loading state. A failure is the `ErrorPage` kind `practices/
+error.svelte` would have drawn for the same response, so a refused,
missing or broken read reads the same as it did when `load` threw it.
*/
export class Streamed<Value> {
	value = $state.raw<Value>();
	failure = $state<ErrorKind>();
	/** The refusal's own code and sentence, for a screen that says more
	 * than its `failure` kind can (#2270's ended Attachment). */
	refusal = $state.raw<{ code?: string; message?: string }>();
	/**
	 * A read is running whose result `value` does not hold yet.
	 */
	isPending = $state(false);

	/**
	 * `hold` holds what the read returns, in memory, under that name and the
	 * page's address (#3603, ADR-0078): the screen draws it at once when
	 * opened again, and the read runs behind it. `startsFrom` is the key
	 * another page holds the same thing under, drawn first where it is held.
	 */
	constructor(
		read: () => Promise<StreamedRead<Value>>,
		{ hold: name, holdSearch, startsFrom }: HoldOptions & { startsFrom?: () => string } = {}
	) {
		const borrowedKey = startsFrom?.();
		const borrowed = borrowedKey === undefined ? undefined : heldRead<Value>(borrowedKey);
		const held = borrowed ?? (name === undefined ? undefined : heldRead<Value>(holdKey(name, holdSearch)));
		if (held !== undefined) this.value = held.value;
		let last: { read: Promise<StreamedRead<Value>>; writes: number } | undefined;
		$effect(() => {
			const pending = read();
			// An invalidation of something else hands over the same read again, which is as old as it was (#4628).
			if (last?.read !== pending) last = { read: pending, writes: writesSoFar() };
			const { writes } = last;
			let isCurrent = true;
			this.isPending = true;
			const key = name === undefined ? undefined : holdKey(name, holdSearch);
			const endRefresh = held !== undefined && untrack(() => this.value) === held.value ? beginRefresh() : undefined;
			void this.#settle(pending, () => isCurrent, { key, borrowedKey, writes, endRefresh });
			return () => {
				isCurrent = false;
				endRefresh?.('gone');
			};
		});
	}

	async #settle(
		pending: Promise<StreamedRead<Value>>,
		isCurrent: () => boolean,
		{
			key,
			borrowedKey,
			writes,
			endRefresh
		}: { key?: string; borrowedKey?: string; writes: number; endRefresh?: (outcome: 'fresh' | 'failed' | 'gone') => void }
	): Promise<void> {
		const read = await pending;
		if (!isCurrent()) return;
		if (endRefresh === undefined) this.isPending = false;
		if (read.isLoaded) {
			if (key !== undefined) hold(key, read.value, writes);
			endRefresh?.('fresh');
			const draw = () => {
				if (!isCurrent()) return;
				this.isPending = false;
				this.failure = undefined;
				this.refusal = undefined;
				this.value = read.value;
			};
			if (endRefresh === undefined) draw();
			else whenAtRest(draw);
			return;
		}
		const failure = await failureOf(read.response);
		if (failure === undefined || !isCurrent()) {
			endRefresh?.('gone');
			return;
		}
		this.isPending = false;
		if (endRefresh !== undefined && NOT_REFUSALS.has(failure.kind)) {
			endRefresh('failed');
			return;
		}
		endRefresh?.('gone');
		for (const refused of [key, borrowedKey]) if (refused !== undefined) dropHeld(refused);
		this.value = undefined;
		this.refusal = failure.refusal;
		this.failure = failure.kind;
	}
}

const NOT_REFUSALS = new Set<ErrorKind>(['unavailable', 'unreachable', 'problem']);

async function failureOf(
	response: Response | undefined
): Promise<{ kind: ErrorKind; refusal?: { code?: string; message?: string } } | undefined> {
	if (response === undefined) return { kind: 'unreachable' };
	if (await didFollowSessionRefusal(response)) return undefined;
	const { code, message } = await parseRefusal(response, { opaque5xx: false });
	return { kind: errorKindForStatus(response.status, code), refusal: { code, message } };
}
