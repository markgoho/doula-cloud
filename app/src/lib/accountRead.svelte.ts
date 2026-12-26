import type { SessionInfo } from './landing.js';

export type AccountSessionResult = { ok: true; session: SessionInfo } | { ok: false; message: string; isSignedOut: boolean };

/**
 * The one read of who is signed in that the account screens share
 * (`routes/(person)/session.svelte.ts`). It holds a name and an email
 * address, so it is forgotten when those screens are left (#4478).
 *
 * Not `$state`: a session that ends while the account bar is on screen must
 * not have the bar read again. `accountSaves` is what the bar follows.
 */
export const accountRead: { latest?: Promise<AccountSessionResult> } = {};

export const accountSaves = $state({ made: 0 });

export function forgetAccountRead(): void {
	accountRead.latest = undefined;
}
