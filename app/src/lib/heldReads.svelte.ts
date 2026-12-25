/**
 * What pages read, held in memory for the life of the tab (#3603,
 * ADR-0078), so a page visited before draws its last data at once and
 * reads again behind it. `PageRead` and `Streamed` hold through here when a
 * page gives them a `hold` name; nothing is written to the device.
 *
 * Held reads are dropped together: at sign-out, when a session ends, on a
 * change of person or Practice (`holdScope`), and after any write that
 * succeeds (`noteWrite`), so a page never draws data from before a change
 * the person just made.
 */

import { untrack } from 'svelte';
import { page } from './appState.svelte.js';
import { forgetHeldReads, heldReadState, store } from './heldReadStore.svelte.js';

export { forgetHeldReads, heldReadState } from './heldReadStore.svelte.js';

/**
 * How many reads are held at once. The least recently drawn goes first.
 */
export const HELD_READS_LIMIT = 40;

/*
 * Requests sent as POST that change nothing another page draws: reads that
 * carry a name in their body rather than the address (a list, a search, a
 * lookup), the hours an Invoice would fill in from, this device's push registration, marks that something was seen,
 * a spreadsheet export and feedback to DoulaCloud. Every other write drops
 * what is held.
 */
const WRITES_THAT_CHANGE_NO_READ = [
	/\/(?:list|search|lookup)$/,
	/\/contract\/invoices\/hours$/,
	/\/push-subscriptions(?:\/|$)/,
	/\/seen$/,
	/\/export$/,
	/\/feedback$/,
	/\/client-drafts\/[^/]+$/
];

/**
 * The key a page's read is held under: its name and the address it was read
 * for. The whole query string counts, filters and pages included, unless the
 * page names the parameters its read depends on: a choice in the address
 * that the read does not depend on, such as the row open beside a list,
 * leaves it out.
 */
export function holdKey(name: string, search?: readonly string[]): string {
	const url = untrack((): typeof page.url | undefined => page.url) ?? location;
	if (search === undefined) return `${name} ${url.pathname}${url.search}`;
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- read once to build a key, never drawn
	const all = new URLSearchParams(url.search);
	const kept = [...search]
		.toSorted((first, second) => first.localeCompare(second))
		.flatMap((parameter) => all.getAll(parameter).map((value) => `${encodeURIComponent(parameter)}=${encodeURIComponent(value)}`));
	return `${name} ${url.pathname}?${kept.join('&')}`;
}

/**
 * What a page passes to hold its read (#3603, ADR-0078).
 */
export interface HoldOptions {
	/**
	 * Holds what the read returns, in memory, under this name and the page's
	 * address, so the page draws it at once when opened again and reads again
	 * behind it. Only for a read that returns everything the page draws.
	 */
	hold?: string;
	/**
	 * The query parameters the read depends on, when not all of them do.
	 */
	holdSearch?: readonly string[];
}

/**
 * Who and where the held reads belong to. A different scope drops them all.
 */
export function holdScope(scope: string): void {
	if (scope === store.scope) return;
	forgetHeldReads();
	store.scope = scope;
}

/**
 * The read held under `key`, wrapped so a held `undefined` is still found.
 */
export function heldRead<Value>(key: string): { value: Value } | undefined {
	if (!store.entries.has(key)) return undefined;
	const value = store.entries.get(key) as Value;
	store.entries.delete(key);
	store.entries.set(key, value);
	return { value };
}

/**
 * How many writes have landed so far; a read notes it when it starts.
 */
export function writesSoFar(): number {
	return store.writes;
}

/**
 * Holds what a read returned, unless a write landed after the read began:
 * its answer may predate that write.
 */
export function hold(key: string, value: unknown, writesAtStart: number): void {
	if (writesAtStart !== store.writes) return;
	store.entries.delete(key);
	store.entries.set(key, value);
	while (store.entries.size > HELD_READS_LIMIT) {
		store.entries.delete(store.entries.keys().next().value!);
	}
}

/**
 * Whether a read failed because the service refused it, signed out, not
 * allowed or gone, as against one that could not be made: its error carries
 * the response's status.
 */
export function isRefusedRead(error: unknown): boolean {
	const status = error instanceof Error && 'status' in error ? error.status : undefined;
	return [401, 403, 404].includes(status as number);
}

/**
 * Drops one held read: the service refused it.
 */
export function dropHeld(key: string): void {
	store.entries.delete(key);
	store.inFlight.delete(key);
}

/**
 * One read per key at a time: a page left and opened again while its read
 * is still running waits on that read rather than starting a second. The
 * answer is held when it lands, whether or not the page is still open.
 */
export function sharedRead<Value>(key: string, read: () => Promise<Value>): Promise<Value> {
	const running = store.inFlight.get(key);
	if (running !== undefined && running.writes === store.writes) return running.read as Promise<Value>;
	const writes = store.writes;
	const pending = read();
	store.inFlight.set(key, { read: pending, writes });
	const settle = () => {
		if (store.inFlight.get(key)?.read === pending) store.inFlight.delete(key);
	};
	void (async () => {
		try {
			const value = await pending;
			hold(key, value, writes);
		} catch {
			// The page that asked for the read reports its failure.
		} finally {
			settle();
		}
	})();
	return pending;
}

/**
 * Whether a request sent as a write changes nothing another page draws.
 */
export function isChangingNoRead(path: string): boolean {
	return WRITES_THAT_CHANGE_NO_READ.some((pattern) => pattern.test(path.split('?', 1).join('')));
}

/**
 * A write that succeeded: everything held may now be out of date.
 */
export function noteWrite(path: string): void {
	if (isChangingNoRead(path)) return;
	store.writes += 1;
	heldReadState.writes += 1;
	store.entries.clear();
	store.inFlight.clear();
}

/**
 * One refresh behind a held page; the returned function says how it ended,
 * once. A refresh that fails without a refusal says the page may be out of
 * date.
 */
export function beginRefresh(): (outcome: 'fresh' | 'failed' | 'gone') => void {
	let isOpen = true;
	return (outcome) => {
		if (!isOpen) return;
		isOpen = false;
		if (outcome !== 'gone') heldReadState.isOutOfDate = outcome === 'failed';
	};
}

/**
 * Whether a person is part way through something a redraw could disturb:
 * a dialog or drawer is open, or a field that takes typing has focus.
 */
export function isPersonBusy(): boolean {
	if (document.querySelector('dialog[open]') !== null) return true;
	const focused = document.activeElement;
	if (focused instanceof HTMLTextAreaElement || focused instanceof HTMLSelectElement) return true;
	if (focused instanceof HTMLInputElement) return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(focused.type);
	return focused instanceof HTMLElement && focused.isContentEditable;
}

/**
 * Runs `apply` now, or once the person has left the field or closed the
 * dialog they were in, so a refresh never redraws under them.
 */
export function whenAtRest(apply: () => void): void {
	if (!isPersonBusy()) {
		apply();
		return;
	}
	let isDone = false;
	const retry = () => {
		setTimeout(() => {
			if (isDone || isPersonBusy()) return;
			isDone = true;
			document.removeEventListener('focusout', retry, { capture: true });
			document.removeEventListener('close', retry, { capture: true });
			apply();
		}, 0);
	};
	document.addEventListener('focusout', retry, { capture: true });
	document.addEventListener('close', retry, { capture: true });
}
