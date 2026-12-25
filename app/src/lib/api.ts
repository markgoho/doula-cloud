import { API_BASE_URL } from '$app/env/public';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { signOut } from 'firebase/auth';
import { getFirebaseAuth } from './firebase.js';
import { forgetPerson } from './forgetPerson.js';
import { followWrite, keptRead } from './deviceReads.js';
import { deviceSecret } from './deviceStore.js';
import { isChangingNoRead, noteWrite } from './heldReads.svelte.js';
import type { BffRoutes } from './bff.generated.js';
import { answerWithin } from './answerWithin.js';
import { readRoute, routePath } from './bffRoute.js';
import { CONNECTION_PROBLEM } from './formErrors.js';
import { keyRequest } from './idempotencyKey.js';
import { noteNoSignal } from './signalState.svelte.js';
import { heldWrite } from './unsentWrites.svelte.js';
import {
	isFromBeforeSignOut,
	isRefusedBySignOut,
	noteSentAfter,
	noteSessionHeld,
	portalLoginAfterRefusal,
	signOutsSoFar,
	staffLoginAfterRefusal
} from './sessionEnded.js';

/**
The Go BFF's origin. Set by Playwright/dev; a real deploy serves both from the same origin.
*/
export function apiBaseURL(): string {
	return API_BASE_URL;
}

/**
Fetches an API path with the browser's session cookie. Every feature
call site uses this -- the sign-in/signup/accept-invite bootstrap
exchanges are the only places left that send an ID token, and they do
so with a plain `fetch` of their own, since that token only ever makes
one trip (to mint the cookie) rather than being a credential feature
code carries around. On a 401 (no session, expired, or revoked) this
clears the signed-in Identity Platform user, if any, and sends the
browser to the login screen for whichever population the current route
belongs to, through `#lib/sessionEnded.js`, which decides whether that
screen says the session ended and carries the address to come back to.

A refusal carrying `{code: "MFA_REQUIRED"}` (#606) is a live, valid
session that may not enter *this* Practice -- not an ended session -- so
it routes to the enrollment screen instead, carrying `returnTo` so
enrollment can send her back to the Practice she was trying to reach. The
response body is cloned before this peeks at it, so a caller that goes
on to read the same response (`apiErrorMessage`, say) still can.
*/
// The practice landing page makes several of these calls on one
// navigation (load(), loadActivity(), loadWaitingOnReply(), each awaited
// in turn, and loadPracticeLanding's own internal Promise.all fan-out),
// sequentially, not just concurrently -- so `isRedirecting` alone
// (dedupes two calls in flight at once) is not enough: a later call's
// refusal, discovered only after an earlier one's own goto already
// landed on /mfa/enroll, must also check it isn't already there before
// reading location.pathname, or it clobbers returnTo with
// that path instead of falling through. A property on an object, not a
// bare module-level variable, so setting it stays an assignment to that
// object rather than a reassignment of the binding itself.
type Barred = { practiceId: string | undefined; settled: Promise<void> };
const redirectGuard: { barred?: Barred; toSignIn?: Promise<void>; login?: string } = {};

const practiceInAddress = () => /^\/practices\/([^/]+)/.exec(location.pathname)?.[1];

// A Practice that bars a person bars them from its own screens only.
const isLeavingBarred = () => redirectGuard.barred !== undefined && redirectGuard.barred.practiceId === practiceInAddress();

function isRedirecting(): boolean {
	return isLeavingBarred() || redirectGuard.toSignIn !== undefined;
}

export async function apiFetchWithSession(path: string, init: RequestInit = {}): Promise<Response> {
	const response = await apiFetch(path, init);
	await didFollowSessionRefusal(response);
	return response;
}

/**
What `apiFetchWithSession` does with a response it has fetched, for a
response fetched without it: a route's `load` reads through plain
`apiFetch`, because a `load` also runs on a hovered link (#2249), and the
screen follows the refusal once it is showing. Reports whether the browser
is being sent elsewhere, so the screen keeps its loading state instead of
drawing the refusal for a frame. A refusal the person's own sign-out caused
goes nowhere: the sign-out is already on its way to the sign-in page (#4416).
*/
export async function didFollowSessionRefusal(response: Response): Promise<boolean> {
	if ((response.status === 401 || response.status === 403) && (await isRefusedBySignOut(response))) return true;
	if (response.status === 401) {
		await goToSignIn();
		return true;
	}
	if (await isMFARequired(response)) {
		const enrollment = resolve('/(signed-out)/mfa/enroll');
		return didLeaveBarred(
			enrollment,
			() => `${enrollment}?returnTo=${encodeURIComponent(location.pathname + location.search)}`
		);
	}
	if (await isTermsAgreementRequired(response)) return didGoToAgreement();
	return isRedirecting();
}

/**
#1549: a 403 carrying `TERMS_AGREEMENT_REQUIRED` is an Owner whose
Practice waits on her agreement to a material change. She goes to the one
screen that asks, for the Practice in the current address. A refusal met
on that screen itself, or with no Practice in the address, stays where it
is.
*/
async function didGoToAgreement(): Promise<boolean> {
	const practiceId = practiceInAddress();
	if (practiceId === undefined) return isRedirecting();
	const agreement = resolve('/practices/[practiceId]/agreement', { practiceId });
	return didLeaveBarred(agreement, () => agreement);
}

/*
 * Goes to `screen`, by the `href` as it stands when it leaves, for a refusal
 * that bars the Practice in the address. One met while the way there is still
 * loading waits for it, and goes itself if a link took its place (#4606).
 */
async function didLeaveBarred(screen: string, href: () => string): Promise<boolean> {
	const practiceId = practiceInAddress();
	let hasWaited = false;
	while (redirectGuard.toSignIn === undefined && isLeavingBarred()) {
		hasWaited = true;
		await redirectGuard.barred!.settled;
	}
	if (redirectGuard.toSignIn !== undefined) return true;
	const isDone = () =>
		redirectGuard.toSignIn !== undefined || location.pathname === screen || practiceInAddress() !== practiceId;
	if (isDone()) return hasWaited;
	const { promise: settled, resolve: settle } = Promise.withResolvers<void>();
	const barred = { practiceId, settled };
	redirectGuard.barred = barred;
	try {
		await goUntil(isDone, () => goto(href()));
	} finally {
		if (redirectGuard.barred === barred) redirectGuard.barred = undefined;
		settle();
	}
	return true;
}

/*
 * Back and Forward drop a `goto` still loading its screen, and it settles as if
 * it had landed. `go` runs again after either, until `isDone`.
 */
async function goUntil(isDone: () => boolean, go: () => Promise<void>): Promise<void> {
	const presses = { count: 0 };
	const notePress = () => {
		presses.count += 1;
	};
	addEventListener('popstate', notePress);
	try {
		let before: number;
		do {
			before = presses.count;
			await go();
		} while (before !== presses.count && !isDone());
	} finally {
		removeEventListener('popstate', notePress);
	}
}

/**
The machine-readable code a refusal carries, or `undefined` when the
response is not a 403 or its body is not the BFF's JSON envelope. Reads a
clone, so the caller can still read the body itself.
*/
async function forbiddenCode(response: Response): Promise<unknown> {
	if (response.status !== 403) return undefined;
	try {
		const body: unknown = await response.clone().json();
		return body !== null && typeof body === 'object' && 'code' in body ? body.code : undefined;
	} catch {
		return undefined;
	}
}

/**
Reports whether response is #1549's refusal: an Owner whose Practice
waits on her agreement to a material change of the Terms of Service or
the Privacy Policy. Exported for `practices/[practiceId]/+layout.ts`, for
the reason `isMFARequired` is.
*/
export async function isTermsAgreementRequired(response: Response): Promise<boolean> {
	return (await forbiddenCode(response)) === 'TERMS_AGREEMENT_REQUIRED';
}

/**
Reports whether response is #606's MFA-required refusal -- a 403
carrying the machine-readable `MFA_REQUIRED` code, distinct from every
other 403 (a role check, a missing membership) that must NOT redirect
anywhere. Reads a clone so the original response body is still there for
whatever the caller does with it afterward. Exported for
`practices/[practiceId]/+layout.ts` (#835/#748): that `load` uses
`apiFetch`, not `apiFetchWithSession`, so it needs this same check
itself before treating a 403 as a stale Membership rather than a live
session barred from this one Practice.
*/
export async function isMFARequired(response: Response): Promise<boolean> {
	return (await forbiddenCode(response)) === 'MFA_REQUIRED';
}

/**
How long a read waits for the service to begin its answer before the screen
says it could not reach it (ADR-0059, position 2). Longer than the 10 seconds
the slowest read's own upstream is given (`api/internal/npiregistry`), so an
answer that is only slow still arrives; short enough that a signal which has
gone does not leave a screen loading for good. A write has no limit: the
service may have taken it, so giving up on it would say something false. One the
device can keep has the same limit, because its second try is told apart from the
first (`unsentWrites.svelte.ts`).
*/
export const READ_LIMIT_MS = 15_000;

/**
The same credentialed fetch with the 401 handling left off, for the
calls that have to swallow their own failures instead of being sent to
the login screen: registering this device for push (#61),
unregistering it on sign-out (#152 for Staff, #153 for the Client
portal), and asking whether a refused portal invite's reader is signed
in (#2279), where a 401 is an answer, not a failure. The first two are
best-effort, and the unregister runs against a session
sign-out is about to end anyway --
routing any of them through apiFetchWithSession would navigate the page
away mid-flight. Feature code wants apiFetchWithSession, not this.

Every `POST` through here carries an `Idempotency-Key` (#1924,
`#lib/idempotencyKey.js`): the same key when the same submit is sent again
after a dropped connection or a 5xx, a new one once a submit has settled.
A `fetch` that throws leaves its submit unsettled, which is the case the
key exists for.

A read the device keeps goes through `#lib/deviceReads.js` (#1931), which answers
it from the device when the service cannot be reached. A Visit, what a Visit
says and a Message in words go through `#lib/unsentWrites.svelte.js` (#1933), which
keeps them to send later, and answers as the service would.

A route's `load` passes its own `fetch` as `fetcher`: SvelteKit warns
(`window_fetch_in_load`) about the window's.
*/
export async function apiFetch(
	path: string,
	init: RequestInit = {},
	fetcher?: typeof globalThis.fetch
): Promise<Response> {
	const signOutsBefore = signOutsSoFar();
	const keyed = keyRequest(path, init);
	const isWrite = !['GET', 'HEAD'].includes((init.method ?? 'GET').toUpperCase());
	const send = (signal = init.signal) =>
		(fetcher ?? fetch)(apiBaseURL() + path, { ...keyed.init, credentials: 'include', signal });
	const sendWithin = (limit: AbortSignal) => send(init.signal ? AbortSignal.any([init.signal, limit]) : limit);
	const kept = isWrite ? undefined : keptRead(path);
	const held = isWrite ? heldWrite(path, keyed.init) : undefined;
	function noteAnswer(answered: Response): void {
		noteSentAfter(signOutsBefore, answered);
		// This read answers 200 for nobody too, so `probeSession` reads its body.
		const isWhoIsSignedIn = !isWrite && path === routePath('GET /api/session', {});
		if (!isWhoIsSignedIn && answered.ok && !isFromBeforeSignOut(answered)) noteSessionHeld();
		if (isWrite && answered.ok) {
			noteWrite(path);
			if (!isChangingNoRead(path)) followWrite(path, (changed) => apiFetch(changed));
		}
	}
	let response: Response;
	try {
		if (held) {
			const answer = await held.ask(sendWithin, noteAnswer);
			response = answer.response;
			if (answer.isKept) {
				keyed.settle(response);
				noteWrite(path);
				return response;
			}
		} else if (kept) {
			const answer = await kept.ask(sendWithin, READ_LIMIT_MS);
			if (answer.isFromDevice) return answer.response;
			response = answer.response;
		} else {
			response = await (isWrite ? send() : answerWithin(READ_LIMIT_MS, new TypeError(CONNECTION_PROBLEM), sendWithin));
		}
	} catch (error) {
		if (!isWrite && error instanceof TypeError && deviceSecret() !== undefined) noteNoSignal();
		if (error instanceof TypeError) throw new TypeError(CONNECTION_PROBLEM, { cause: error });
		throw error;
	}
	keyed.settle(response);
	noteAnswer(response);
	return response;
}

const isAtSignIn = () =>
	location.pathname === resolve('/(signed-out)/login') || location.pathname === resolve('/portal/(signed-out)/login');
const isWhereSent = () => `${location.pathname}${location.search}` === redirectGuard.login;

/*
 * A refusal met while the way to the sign-in page is still loading waits for it,
 * and goes itself if another navigation took its place (#4520).
 */
async function goToSignIn(): Promise<void> {
	while (redirectGuard.toSignIn !== undefined) await redirectGuard.toSignIn;
	if (isWhereSent()) return;
	const { promise, resolve: settle } = Promise.withResolvers<void>();
	redirectGuard.toSignIn = promise;
	try {
		await handleExpiredSession();
	} finally {
		redirectGuard.toSignIn = undefined;
		settle();
	}
}

async function handleExpiredSession(): Promise<void> {
	forgetPerson();
	await signOut(getFirebaseAuth());
	let login: string | undefined;
	await goUntil(isWhereSent, () => {
		login = login !== undefined && isAtSignIn() ? login : loginAfterRefusal();
		redirectGuard.login = login;
		return goto(login);
	});
}

/*
 * Which population's login screen, decided here; what the address says
 * about the session that ended, decided by `#lib/sessionEnded.js`
 * (#1131), which is the only place that flag is spelled.
 */
function loginAfterRefusal(): string {
	const here = `${location.pathname}${location.search}${location.hash}`;
	return location.pathname.startsWith('/portal') ? portalLoginAfterRefusal(here) : staffLoginAfterRefusal(here);
}

/**
The reads of who is signed in, which take no wildcard.
*/
export type SessionRoute = 'GET /api/session' | 'GET /api/staff/session' | 'GET /api/portal/session' | 'GET /api/staff/identity';

/**
Reads who is signed in without treating an absent session as a failure.
`apiFetchWithSession` is the wrong tool for this: it treats every non-OK
response as an expired session and sends the browser to a login screen.
A signed-out screen asks `GET /api/session`, which answers 200 for
nobody too, so an ordinary visit logs no 401 (#4291). A non-OK response
reads as `undefined` rather than a redirect. A thrown fetch (offline, the wrong host, a
non-JSON body from a rewrite miss) reads the same way, so the caller can
treat every one of these outcomes as "can't tell, proceed as signed out".
*/
export async function probeSession<R extends SessionRoute>(
	route: R,
	fetcher?: typeof globalThis.fetch
): Promise<BffRoutes[R] | undefined> {
	try {
		return await readSession(route, fetcher);
	} catch {
		return undefined;
	}
}

/**
`probeSession` for the screen an open app starts on: a request that never
reached the service throws, so the screen says so and does not offer a
signed-in person the sign-in doors (#1929).
*/
export async function readSession<R extends SessionRoute>(
	route: R,
	fetcher?: typeof globalThis.fetch
): Promise<BffRoutes[R] | undefined> {
	const response = await apiFetch(routePath<SessionRoute>(route, {}), {}, fetcher);
	if (!response.ok) return undefined;
	const body = await readRoute(route, response);
	if ('signedInAs' in body && body.signedInAs !== 'nobody' && !isFromBeforeSignOut(response)) noteSessionHeld();
	return body;
}
