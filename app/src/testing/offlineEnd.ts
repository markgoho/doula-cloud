import { vi } from 'vitest';
import { forgetSignal } from '#lib/signalState.svelte.js';
import { forgetUnsentWrites } from '#lib/unsentWrites.svelte.js';
import { emptyDevice } from './deviceStore.js';

/**
What a spec that went offline puts back: the clock, the signal, the queue and the device.
*/
export async function endOffline(): Promise<void> {
	vi.restoreAllMocks();
	vi.useRealTimers();
	forgetSignal();
	forgetUnsentWrites();
	await emptyDevice();
}
