import { refreshAll } from '$app/navigation';
import { resolve } from '$app/paths';
import { apiFetch } from './api.js';
import { gotoWithOutcome } from './outcome.js';
import { unregisterPushSubscription, type PushOwner } from './pushRegistration.js';
import { SIGNED_OUT_MESSAGE, signOutOfSession, type SignOutOutcome } from './signOut.js';

/**
The door a sign-out leaves by: each population's own sign-in page (#153), or
signup's first page, which stays the person's (#3377).
*/
type Door = '/(signed-out)/login' | '/portal/(signed-out)/login' | '/(signed-out)/signup';

interface Options {
	/**
	Whose push subscription to take this device off; omitted on a screen with no Practice or Engagement.
	*/
	pushOwner?: PushOwner | undefined;
	/**
	Set where a `load` answered who is signed in and tracks nothing a sign-out
	changes, so Back would otherwise draw its still-signed-in answer (#487).
	*/
	isLoadStale?: boolean;
}

/**
 * What every **Sign out** does (#4110): ends the session, then goes to
 * `door`, which says "Signed out" once. A sign-out that failed goes nowhere,
 * and its message is the caller's to show in place.
 */
export async function signOutTo(door: Door, { pushOwner, isLoadStale = false }: Options = {}): Promise<SignOutOutcome> {
	const outcome = await signOutOfSession({
		pushOwner,
		// Not apiFetchWithSession: its 401 handling would navigate to the
		// sign-in page on a failure that is reported in place.
		fetcher: apiFetch,
		unregisterPush: unregisterPushSubscription
	});
	if (outcome.ok) {
		if (isLoadStale) await refreshAll();
		await gotoWithOutcome(resolve(door), SIGNED_OUT_MESSAGE);
	}
	return outcome;
}
