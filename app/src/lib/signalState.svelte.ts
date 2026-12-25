import { CONNECTION_PROBLEM } from './formErrors.js';
import { whenAtRest } from './heldReads.svelte.js';

/*
 * What the app knows of the signal (#1931): not what the browser says of the
 * network, which is wrong in a hospital basement, but whether a read just failed
 * to reach the service.
 */

/**
`savedAt` is when the oldest answer the device gave was asked for, while any is on
the screen. `returns` counts the times the signal came back.
*/
export const signalState = $state<{ isLost: boolean; savedAt?: number; returns: number }>({
	isLost: false,
	returns: 0
});

const last = { lostAt: -Infinity };

// Never drawn: only the reads to make again.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const again = new Map<object, { pathname: string; read: () => void }>();

/**
A read did not reach the service. `savedAt` is given when the device answered it.
*/
export function noteNoSignal(savedAt?: number): void {
	last.lostAt = Date.now();
	signalState.isLost = true;
	if (savedAt !== undefined) signalState.savedAt = Math.min(savedAt, signalState.savedAt ?? savedAt);
}

/**
What stands in place of a list that did not load: `words`, or the connection's
own while the signal is lost (ADR-0059, position 5).
*/
export function unreadWords(words: string): string {
	return signalState.isLost ? CONNECTION_PROBLEM : words;
}

const deviceAnswers = new WeakSet<Response>();

/**
Marks an answer as the device's own copy, for a screen that asks more of the
service because of it.
*/
export function fromDevice(response: Response): Response {
	deviceAnswers.add(response);
	return response;
}

export const isFromDevice = (response: Response): boolean => deviceAnswers.has(response);

/**
Whether a read failed so lately that the next need not wait as long.
*/
export function isSignalJustLost(): boolean {
	return signalState.isLost && Date.now() - last.lostAt < 30_000;
}

/**
Has `read` run again when the signal returns, if it is lost now and the person is
still on this screen then. The latest read of each `owner` is the one that runs.
*/
export function readAgainWithSignal(owner: object, read: () => void): void {
	if (signalState.isLost) again.set(owner, { pathname: location.pathname, read });
	else again.delete(owner);
}

/**
The service answered: every read of this screen that the device answered, or
nobody did, is made again, once the person is not part way through a field.
*/
export function noteSignal(): void {
	if (!signalState.isLost) return;
	signalState.isLost = false;
	whenAtRest(() => {
		if (signalState.isLost) return;
		signalState.savedAt = undefined;
		signalState.returns += 1;
		const reads = again.values().toArray();
		again.clear();
		for (const { pathname, read } of reads) if (pathname === location.pathname) read();
	});
}

/**
For sign-out, an ended session, and a spec.
*/
export function forgetSignal(): void {
	signalState.isLost = false;
	signalState.savedAt = undefined;
	again.clear();
}
