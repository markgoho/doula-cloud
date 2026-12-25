import { refreshAll } from '$app/navigation';
import { resolve } from '$app/paths';
import { apiFetch, didFollowSessionRefusal } from './api.js';
import { gotoWithOutcome } from './outcome.js';
import { unregisterPushSubscription, type PushOwner } from './pushRegistration.js';
import { runSignOut } from './sessionEnded.js';
import { isLeavingUnsent } from './unsentAtSignOut.svelte.js';
import { SIGN_OUT, signOutOfSession, type SignOutAct, type SignOutOutcome } from './signOut.js';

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
	/**
	What ends the session, when it is more than an ordinary **Sign out**.
	*/
	act?: SignOutAct;
}

/**
 * What every **Sign out** does (#4110), signing out of every device and
 * deleting a login included (#4416): ends the session, then goes to `door`,
 * which says so once. An act that failed goes nowhere, and its message is the
 * caller's to show in place; one refused because the session had already
 * ended goes where any such refusal goes. What this device has not sent yet is
 * asked about first (#1933).
 */
export async function signOutTo(
	door: Door,
	{ pushOwner, isLoadStale = false, act = SIGN_OUT }: Options = {}
): Promise<SignOutOutcome> {
	// Staying signed in is the person's own answer, so there is nothing to tell them.
	if (!(await isLeavingUnsent())) return { ok: false, message: '' };
	const { signedOutAlready, ...outcome } = await runSignOut(
		() =>
			signOutOfSession({
				pushOwner,
				// Not apiFetchWithSession: its 401 handling would navigate to the
				// sign-in page on a failure that is reported in place.
				fetcher: apiFetch,
				unregisterPush: unregisterPushSubscription,
				act
			}),
		async () => {
			if (isLoadStale) await refreshAll();
			await gotoWithOutcome(resolve(door), act.said);
		}
	);
	if (signedOutAlready) await didFollowSessionRefusal(signedOutAlready);
	return outcome;
}
