/**
 * Where held reads live (#3603, ADR-0078), apart from `holdKey`'s reading
 * of the address, so a spec setup can drop them without loading the app's
 * state before a spec mocks it.
 */

// The maps are never drawn: `heldReadState` carries what the shell draws.
/* eslint-disable svelte/prefer-svelte-reactivity */
export const store = {
	scope: '',
	writes: 0,
	entries: new Map<string, unknown>(),
	inFlight: new Map<string, { read: Promise<unknown>; writes: number }>()
};
/* eslint-enable svelte/prefer-svelte-reactivity */

/**
 * What the shell reads: how many refreshes are running behind held pages,
 * whether the last one failed, and how many writes have landed, for the
 * Practice session to be read again after one.
 */
export const heldReadState = $state({ refreshing: 0, isOutOfDate: false, writes: 0 });

/**
 * Drops everything held, for sign-out, an ended session, and a spec.
 */
export function forgetHeldReads(): void {
	// A read still running is never held once it lands.
	store.writes += 1;
	store.scope = '';
	store.entries.clear();
	store.inFlight.clear();
	heldReadState.refreshing = 0;
	heldReadState.isOutOfDate = false;
}
