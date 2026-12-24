import { resolve } from '$app/paths';
import { forgetCopy } from './deviceStore.js';
import { forgetPerson } from './forgetPerson.js';
import { withReturnTo } from './returnTo.js';
import { tellOtherTabs } from './sessionChannel.js';

/**
The one place the "your session ended under you" convention is spelled.

A session can end without the person doing anything: a cookie expires, a
Membership is revoked, or she removes the second factor her session was
minted against. Whatever ended it, she lands on a login form, and that
form has to say why -- otherwise she is looking at a bare sign-in box
with no account of the screen that vanished under her.

The way it says so is a flag on the login address. Nothing here is
clever; the point is that the writers and the readers stop agreeing by
coincidence. Before #1131 the flag was typed by hand in fourteen places
-- twelve redirects building the query string, two screens matching it
back -- so renaming it, or spelling it `sessionended` in one new
redirect, was a silent miss rather than a type error, and the notice
would simply not render.

`sessionEnded.usage.spec.ts` keeps it that way: no file in `app/src` but
this one may name the flag.
*/
const PARAM = 'sessionEnded';

/*
 * The flag is a word, not a bare presence, so a URL carrying the param
 * with any other value reads as an ordinary visit rather than a
 * half-recognized one.
 */
const FLAG_VALUE = 'true';

/**
Everything this module needs of an address: the ability to be asked for
one query parameter. A real `URL` satisfies it, and so does what both
login screens actually have to hand -- `page.url` through
`#lib/appState.svelte.js`, typed as `$app/state`'s own page URL, whose
`searchParams` is a `ReadonlyURLSearchParams` and is therefore not
assignable to `URL`.
*/
interface AddressQuery {
	readonly searchParams: { get(name: string): string | null };
}

/**
Whether url is a login address entered after a session ended, as opposed
to an ordinary visit to the same screen. Takes the whole address rather
than its `searchParams` so a caller passes what it already has -- both
login screens read `page.url`.
*/
export function didSessionEnd(url: AddressQuery): boolean {
	return url.searchParams.get(PARAM) === FLAG_VALUE;
}

/*
 * Resolved per population rather than from a union: `resolve` is
 * overloaded per route, and a union argument stops matching any single
 * overload. That is also why these are two functions rather than one
 * taking a population -- the route id has to be a literal at the call.
 */

/**
What a Staff session that ended by itself leaves to forget: everything but what
waits to be sent, which stays for the same person (ADR-0059). The other tabs
are told (#4498).
*/
export async function forgetEndedSession(): Promise<void> {
	forgetPerson();
	tellOtherTabs('ended');
	await forgetCopy();
}

/**
The Staff login address to send someone to when her Staff session ended.
*/
export function staffLoginAfterSessionEnded(): string {
	void forgetEndedSession();
	return endedStaffLogin();
}

const endedStaffLogin = () => `${resolve('/(signed-out)/login')}?${PARAM}=${FLAG_VALUE}`;
const endedPortalLogin = () => `${resolve('/portal/(signed-out)/login')}?${PARAM}=${FLAG_VALUE}`;

/**
The login address for a session another tab found ended (#4498): each
population's own, and back to returnTo after sign-in.
*/
export function endedLogin(isPortal: boolean, returnTo: string): string {
	return withReturnTo(isPortal ? endedPortalLogin() : endedStaffLogin(), returnTo);
}

/*
 * #2259: a refusal alone cannot say a session ended. A saved address
 * opened on a device that never signed in is refused the same way, and
 * the BFF cannot tell the two apart once the browser has dropped an
 * expired cookie. What can tell is this document: it held a session if a
 * credentialed request here was answered. Reset by sign-out.
 */
const held = { inThisDocument: false };

/*
 * #4416: a sign-out the person pressed. A request sent before it can be
 * refused after it, and that refusal is the sign-out's own doing, so it
 * neither goes to a sign-in page nor says a session ended. `count` goes up
 * when the session is over and again once the sign-in page is showing:
 * between the two, the screen being left can still ask.
 */
const signOuts: { count: number; asking?: Promise<void>; isLeaving: boolean } = { count: 0, isLeaving: false };
const sentAfter = new WeakMap<Response, number>();

/**
How many sign-outs came before a request; `noteSentAfter` takes it back with the answer.
*/
export function signOutsSoFar(): number {
	return signOuts.count;
}

export function noteSentAfter(count: number, response: Response): void {
	sentAfter.set(response, count);
}

/**
Whether the person signed out after the request this answers was sent, for a
response `noteSentAfter` has seen.
*/
export function isFromBeforeSignOut(response: Response): boolean {
	return sentAfter.get(response) !== signOuts.count;
}

/**
`isFromBeforeSignOut` for a refusal, which waits for a sign-out still being
asked for: one that fails leaves the refusal to mean what it says.
*/
export async function isRefusedBySignOut(response: Response): Promise<boolean> {
	noteSentAfter(sentAfter.get(response) ?? signOuts.count, response);
	await signOuts.asking;
	return signOuts.isLeaving || isFromBeforeSignOut(response);
}

/**
Whether the person is signing out here, once the service has answered: that
tab goes to its own sign-in page.
*/
export async function isSigningOut(): Promise<boolean> {
	await signOuts.asking;
	return signOuts.isLeaving;
}

/**
Runs a sign-out: `end` asks for it, and `leave` goes to the sign-in page if
it went through. `end` must not wait on a refusal, which waits on `end`.
*/
export async function runSignOut<Outcome extends { ok: boolean }>(
	end: () => Promise<Outcome>,
	leave: () => Promise<void>
): Promise<Outcome> {
	const { promise, resolve: settle } = Promise.withResolvers<void>();
	signOuts.asking = promise;
	try {
		const outcome = await end();
		signOuts.isLeaving = outcome.ok;
		signOuts.asking = undefined;
		settle();
		if (outcome.ok) await leave();
		return outcome;
	} finally {
		if (signOuts.isLeaving) signOuts.count += 1;
		signOuts.isLeaving = false;
		signOuts.asking = undefined;
		settle();
	}
}

/**
Records that this document is talking to the BFF with a live session.
*/
export function noteSessionHeld(): void {
	held.inThisDocument = true;
}

/**
Whether this document has held a session that nobody signed out of.
*/
export function didHoldSession(): boolean {
	return held.inThisDocument;
}

/**
Records that she signed out, so a refusal after it is not read as a
session ending under her.
*/
export function forgetSessionHeld(): void {
	signOuts.count += 1;
	held.inThisDocument = false;
}

/**
The Staff login address for a request refused for want of a session:
back to returnTo after sign-in, and saying the session ended only when
this document held one.
*/
export function staffLoginAfterRefusal(returnTo: string): string {
	void forgetEndedSession();
	const login = held.inThisDocument ? endedStaffLogin() : resolve('/(signed-out)/login');
	return withReturnTo(login, returnTo);
}

/**
The Client-portal login address for a request refused for want of a
session: back to returnTo after sign-in (#2496), and saying the session
ended only when this document held one.
*/
export function portalLoginAfterRefusal(returnTo: string): string {
	forgetPerson();
	tellOtherTabs('ended');
	return withReturnTo(held.inThisDocument ? endedPortalLogin() : resolve('/portal/(signed-out)/login'), returnTo);
}
