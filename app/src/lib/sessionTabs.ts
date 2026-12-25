import { resolve } from '$app/paths';
import { probeSession } from './api.js';
import { forgetPerson } from './forgetPerson.js';
import { hearOtherTabs } from './sessionChannel.js';
import { didHoldSession, endedLogin, forgetEndedSession, forgetSessionHeld, isSigningOut } from './sessionEnded.js';

type Tab = {
	location: Pick<Location, 'pathname' | 'search' | 'hash' | 'reload' | 'replace'>;
	document: { documentElement: { style: Pick<CSSStyleDeclaration, 'visibility'> } };
};

const SIGNED_IN = ['/practices', '/account', '/portal/engagements'];
// These draw a person's own details only while somebody is signed in.
const SIGNED_IN_OR_NOT = ['/no-practice', '/mfa/enroll', '/signup'];
const CHOOSER = '/';

const isUnder = (pathname: string, places: string[]) =>
	places.some((place) => pathname === place || pathname.startsWith(`${place}/`));

function isShowingSomeone({ pathname }: Tab['location']): boolean {
	if (isUnder(pathname, SIGNED_IN)) return true;
	return didHoldSession() && (pathname === CHOOSER || isUnder(pathname, SIGNED_IN_OR_NOT));
}

/*
 * The chooser and signup are the signed-out person's too: loaded again, each
 * is its own way back in.
 */
function leaveFor({ pathname, search, hash }: Tab['location'], hasEndedByItself: boolean): string | undefined {
	if (pathname === CHOOSER || isUnder(pathname, ['/signup'])) return undefined;
	const isPortal = pathname.startsWith('/portal');
	if (hasEndedByItself) return endedLogin(isPortal, `${pathname}${search}${hash}`);
	if (isPortal) return resolve('/portal/(signed-out)/login');
	return resolve('/(signed-out)/login');
}

// The first word to move a tab is the last it follows.
const leaving = new WeakSet<Tab>();

const isStaying = (tab: Tab) => !leaving.has(tab) && isShowingSomeone(tab.location);

/*
 * A page load, not a `goto`: it takes with it whatever this document still
 * holds, and a request it still has out is no longer answered.
 */
function leave(tab: Tab, href: string | undefined): void {
	leaving.add(tab);
	forgetSessionHeld();
	forgetPerson();
	tab.document.documentElement.style.visibility = 'hidden';
	if (href === undefined) tab.location.reload();
	else tab.location.replace(href);
}

/**
Follows what another tab says of the session they share (#4498): forgets the
person at once and goes to sign-in, or loads again where somebody has signed
in, so the service answers for them. Returns what stops it.

`ended` is checked first. A refusal can be a late one from before a sign-in, or
ask only for a fresh sign-in, and neither ends a live session. After a sign-out,
in this tab or another, it is that sign-out's own doing. A check the service did
not answer ends nothing (#4606): this tab's next read finds out for itself.
*/
export function followOtherTabs(tab: Tab): () => void {
	const hear = async (news: unknown) => {
		if (!isStaying(tab)) return;
		if (news === 'started') leave(tab, undefined);
		else if (news === 'signedOut') leave(tab, leaveFor(tab.location, false));
		if (news !== 'ended') return;
		const current = await probeSession('GET /api/session');
		if (current?.signedInAs !== 'nobody') return;
		if (await isSigningOut()) return;
		if (isStaying(tab)) leave(tab, leaveFor(tab.location, true));
	};
	return hearOtherTabs((news) => void hear(news));
}

/**
Follows a refusal of this tab's own background sync as the other tabs follow
what it tells them (#4520). The refusal is a Staff session's, so a live one of a
Client's does not answer it. A check the service did not answer ends nothing:
the next sync asks again.
*/
export async function leaveEndedSession(tab: Tab): Promise<void> {
	const current = await probeSession('GET /api/session');
	if (current === undefined || current.signedInAs === 'staff') return;
	if (await isSigningOut()) return;
	void forgetEndedSession();
	if (isStaying(tab)) leave(tab, leaveFor(tab.location, true));
}
