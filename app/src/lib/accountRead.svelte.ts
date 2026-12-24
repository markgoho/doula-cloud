import type { SessionInfo } from './landing.js';

export type AccountSessionResult = { ok: true; session: SessionInfo } | { ok: false; message: string };

/**
 * The one read of who is signed in that the account screens share
 * (`routes/(person)/session.svelte.ts`). It holds a name and an email
 * address, so `signOutTo` forgets it with the rest (#4416).
 */
export const accountRead = $state<{ latest?: Promise<AccountSessionResult> }>({});
