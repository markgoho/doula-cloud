import type { Fetcher } from './fetcher.js';
import { routeRequest } from './bffRoute.js';
import { CONNECTION_PROBLEM, refusalMessage } from './formErrors.js';
import type { PushOwner } from './pushRegistration.js';
import { forgetSessionHeld } from './sessionEnded.js';
import { forgetSessionRead } from './practiceSession.js';
import { forgetRecordNames } from './recordNames.svelte.js';
import { forgetPictures } from './personPictures.svelte.js';
import { forgetHeldReads } from './heldReads.svelte.js';
import { forgetWaiting } from './deviceReads.js';
import { forgetSignal } from './signalState.svelte.js';
import { deviceSecret, forgetAtSignOut } from './deviceStore.js';
import type { SignOutOutcome } from './signOutOutcome.js';

/**
 * What a person sees when sign-out did not go through. Deliberately says
 * they are *still signed in*: a sign-out that quietly failed would leave
 * someone walking away from a shared laptop believing the session is
 * closed (#152).
 */
export const SIGN_OUT_FAILED_MESSAGE = 'Sign-out failed. You are still signed in on this device.';

/**
What a person reads once sign-out went through, on a screen that stays theirs (#3758).
*/
export const SIGNED_OUT_MESSAGE = 'Signed out';

export type { SignOutOutcome } from './signOutOutcome.js';

/**
 * An act that ends this browser's session (#4416): what it asks for, what the
 * sign-in page says once it went through, and what a person reads when it did
 * not. `response` is undefined when the service was never reached.
 */
export interface SignOutAct {
	ask: (fetcher: Fetcher) => Promise<Response>;
	said: string;
	refusal: (response: Response | undefined) => string | Promise<string>;
}

export const SIGN_OUT: SignOutAct = {
	ask: (fetcher) => fetcher(...routeRequest('DELETE /api/session', {})),
	said: SIGNED_OUT_MESSAGE,
	refusal: () => SIGN_OUT_FAILED_MESSAGE
};

/**
 * The words of a refused act that also reaches past this browser: the
 * service's own, or that the service had a problem or was not reached.
 */
export async function refusalOf(response: Response | undefined): Promise<string> {
	return response ? refusalMessage(response) : CONNECTION_PROBLEM;
}

/**
A Client's own sign-out of every device (#618, ADR-0026).
*/
export const SIGN_OUT_OF_EVERY_DEVICE: SignOutAct = {
	ask: (fetcher) => fetcher(...routeRequest('DELETE /api/portal/sessions', {})),
	said: 'Signed out of every device',
	refusal: refusalOf
};

/**
 * How long the push unregister gets before sign-out goes ahead without
 * it. Short on purpose: someone standing at a shared laptop or a borrowed
 * phone is waiting on this, and an unregister that has not landed by now
 * is not going to.
 */
export const UNREGISTER_TIMEOUT_MS = 3000;

/**
 * How long sign-out waits for the device's copy to be deleted (#1930). It
 * cannot be read from the moment the session ends, so a slow disk does not
 * hold the person here.
 */
export const DELETE_COPY_TIMEOUT_MS = 3000;

export interface SignOutRequest {
	/**
	 * Whose push subscription to take this device off: whatever the current
	 * screen belongs to, a Practice for Staff (#152), an Engagement for a
	 * Client (#153). Undefined where a screen carries no such scope, which
	 * skips the unregister rather than blocking sign-out.
	 */
	pushOwner: PushOwner | undefined;
	/**
	 * Sends the request with the browser's session cookie.
	 */
	fetcher: Fetcher;
	/**
	 * pushRegistration.ts's unregisterPushSubscription, injected so the
	 * ordering below is provable without the Service Worker APIs.
	 */
	unregisterPush: (owner: PushOwner, fetcher: Fetcher) => Promise<void>;
	/**
	 * Which act; an ordinary **Sign out** when omitted.
	 */
	act?: SignOutAct | undefined;
}

/**
 * `signedOutAlready` is the refusal of an act asked for with no session left:
 * it ended some other way, which the caller has to say instead.
 */
type EndedOutcome = SignOutOutcome & { signedOutAlready?: Response };

/**
 * Ends this browser's session, after taking this device off push.
 *
 * The order is mandatory, not tidiness: the unregister endpoint
 * authenticates by the same session cookie (staffauth.Middleware for
 * Staff, clientauth.Middleware for the Client portal), which ending the
 * session clears -- run it second and it 401s, leaving whoever picks the
 * device up later reading the last person's pushes on the lock screen.
 * The unregister is still best-effort: it must never keep someone signed
 * in.
 *
 * `SIGN_OUT` ends only this browser's session. The same person's sessions on
 * other devices are separate rows and no refresh token is revoked, so their
 * own phone stays signed in; `SIGN_OUT_OF_EVERY_DEVICE` and `DELETE_LOGIN`
 * are the acts that end those too.
 */
export async function signOutOfSession({
	pushOwner,
	fetcher,
	unregisterPush,
	act = SIGN_OUT
}: SignOutRequest): Promise<EndedOutcome> {
	if (pushOwner !== undefined) {
		// Bounded, not merely guarded: a request that hangs -- the "no
		// network, BFF down" case -- never rejects, so no catch rescues it,
		// and this step runs before the end-session request. Left unbounded
		// it would strand someone on a live session behind a disabled button
		// with nothing to read.
		await bestEffort(() => unregisterPush(pushOwner, fetcher), UNREGISTER_TIMEOUT_MS);
	}

	const secret = deviceSecret();
	let response: Response;
	try {
		response = await act.ask(fetcher);
	} catch {
		return { ok: false, message: await act.refusal(undefined) };
	}
	if (!response.ok) {
		const refused = { ok: false, message: await act.refusal(response) } as const;
		return response.status === 401 ? { ...refused, signedOutAlready: response } : refused;
	}
	forgetSessionHeld();
	forgetSessionRead();
	forgetRecordNames();
	forgetPictures();
	forgetHeldReads();
	forgetWaiting();
	forgetSignal();
	await bestEffort(() => forgetAtSignOut(secret), DELETE_COPY_TIMEOUT_MS);
	return { ok: true };
}

/**
 * Runs work, giving it milliseconds at most and swallowing whatever it
 * throws: the caller carries on either way. Work that outlives its
 * deadline is abandoned, not canceled -- there is nothing to cancel,
 * which is the point of it being best-effort.
 */
async function bestEffort(work: () => Promise<void>, milliseconds: number): Promise<void> {
	const { promise: expired, resolve: expire } = Promise.withResolvers<void>();
	const timer = setTimeout(expire, milliseconds);
	try {
		await Promise.race([work(), expired]);
	} catch {
		// Swallowed -- see the doc comment above.
	} finally {
		clearTimeout(timer);
	}
}
