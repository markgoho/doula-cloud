import { bffPath } from './bffUrl';
import type { Page, Response } from '@playwright/test';

// Why a spec ever has to wait for these.
//
// Every authenticated screen fetches its own content on mount through
// `apiFetchWithSession`, and that helper's 401 handling is a navigation: a
// refusal sends the whole tab to its population's login screen carrying
// `sessionEnded=true`. So a tab still inside its mount chain when *another*
// tab ends the shared session is taken to that URL by the refusal -- which
// overwrites wherever the tab was going on its own, including the plain
// `/login` its own Sign out is heading for (#854).
//
// That is a real thing the product does, and both sign-out specs assert it
// on purpose -- `sign-out.e2e.ts`'s "loses access" test, and the Back and
// re-navigation halves of `portal-sign-out.e2e.ts`'s first test. What it
// must not do is arrive *inside* a different test's window, where whichever
// navigation resolves last decides the URL. Waiting for the mount chain's
// own responses first leaves the tab with nothing in flight, so the
// sign-out under test is the only navigation in play.
//
// These wait on named responses rather than a load state on purpose:
// `waitForLoadState('networkidle')` is a per-navigation lifecycle fact, so
// a document that reached idle before hydration fired its first fetch
// satisfies it immediately, with the whole chain still ahead -- the same
// shape of one-shot read that #849 removed from `signInPortalClient`.
//
// Each helper names the last response of every chain its screen's mount
// starts through `apiFetchWithSession`: one name per chain that runs in
// sequence, and one per branch that runs concurrently. That leans on the
// order those chains are written in, so a call appended to one of them has
// to be named here too. Since #4416 a tab ignores a refusal that its own
// sign-out caused, so what is left to wait for is another tab ending the
// session: hold one of these responses past that and the spec fails on
// `?sessionEnded=true`.

/**
 * Resolves once a tab has finished the Staff Practice landing screen's
 * mount chain. The authenticated layout's who-am-I read starts first, and
 * the landing page's own two reads -- its blocks and the "waiting on a
 * reply" roll-up -- run side by side (#2245), so no one response is the
 * last. The page holds its "Loading your Practice" status until both have
 * answered, so once the named list read is in, that status going is the
 * blocks' answer too. Call it *before*
 * the navigation, so the listeners are attached when the responses
 * arrive, and await it after.
 */
export async function staffLandingSettled(tab: Page, practiceId: string): Promise<void> {
	await Promise.all([
		tab.waitForResponse((response) => response.url().includes(bffPath('GET /api/staff/session', {}))),
		tab.waitForResponse((response) =>
			response.url().includes(bffPath('GET /api/practices/{practiceId}/messages/awaiting-reply', { practiceId }))
		)
	]);
	await tab.getByRole('status', { name: 'Loading your Practice' }).waitFor({ state: 'detached' });
}

/**
Resolves once a Practice screen's sync of the device's copy has answered. Every one starts it on mount, beside the screen's own reads.
*/
export function deviceCopySettled(tab: Page, practiceId: string): Promise<Response> {
	return tab.waitForResponse(
		(response) => new URL(response.url()).pathname === bffPath('GET /api/practices/{practiceId}/device-copy', { practiceId })
	);
}

/**
 * The Client portal's own version, for the Engagement hub: the detail read
 * first, then the activity ledger and the Visits table together. The two
 * concurrent ones settle in no fixed order, so both are named rather than
 * one standing in for the other; the detail read is the one they both wait
 * on, so it needs no line of its own. That does mean a hub whose detail
 * read is refused never fires either of these -- the page renders its
 * error and stops -- so a timeout here is a failed detail read, not a
 * missing wait.
 */
export function portalEngagementSettled(tab: Page, engagementId: string): Promise<Response[]> {
	return Promise.all([
		tab.waitForResponse((response) =>
			response.url().includes(`/portal/engagements/${engagementId}/activity`)
		),
		tab.waitForResponse((response) =>
			response.url().includes(`/portal/engagements/${engagementId}/visits`)
		)
	]);
}
