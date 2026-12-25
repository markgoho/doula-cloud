import { apiFetch } from './api.js';
import { deviceSecret } from './deviceStore.js';
import { signalState } from './signalState.svelte.js';
import { loadUnsent, didSendUnsent, unsentState } from './unsentWrites.svelte.js';

/**
The question a sign-out waits on: how many are not sent yet, and the answer.
*/
export const signOutQuestion = $state<{ asked?: { count: number; answer: (isLeaving: boolean) => void } | undefined }>({});

/**
Whether a sign-out goes on. With anything not sent yet it is the person's choice
(#1932): stay signed in, or delete it and sign out. What can be sent now is.
*/
export async function isLeavingUnsent(): Promise<boolean> {
	if (deviceSecret() === undefined) return true;
	await loadUnsent();
	if (unsentState.hasWaiting && !signalState.isLost) await didSendUnsent(apiFetch);
	const { count } = unsentState;
	if (count === 0) return true;
	const { promise, resolve } = Promise.withResolvers<boolean>();
	signOutQuestion.asked = { count, answer: resolve };
	try {
		return await promise;
	} finally {
		signOutQuestion.asked = undefined;
	}
}
