import { resolve } from '$app/paths';
import type { FlagKey } from './bff.generated.js';
import { hasMedicaidBilling, isMedicaidBillingScreen } from './medicaidBilling.js';

/**
 * The name `practices/[practiceId]/+layout.ts`'s `load` declares with
 * `depends`, so an act that changes what the Practice session says can
 * have it read again on the navigation that follows (#2183). The load
 * otherwise reruns only when the Practice changes. Saving a Practice's
 * first Client is such an act: the session's `hasClients` turns true and
 * the Staff top bar offers the sections that were waiting for it.
 *
 * It lives here rather than in `+layout.ts`, which may export only what
 * SvelteKit reads from it.
 */
export const PRACTICE_SESSION_DEPENDENCY = 'practice:session';

const lastRead: { session?: { practiceId: string } } = {};

/**
 * The Practice session the last successful read returned, kept in this
 * document so a read that cannot reach the service (no connection) leaves
 * the screen where it is instead of replacing it with the error page.
 * Forgotten at sign-out, so no one is handed another's Practice.
 */
export function noteSessionRead(session: { practiceId: string }): void {
	lastRead.session = session;
}

export function sessionHeldFor<Session extends { practiceId: string }>(practiceId: string): Session | undefined {
	return lastRead.session?.practiceId === practiceId ? (lastRead.session as Session) : undefined;
}

/**
The Practice this document was last in, for a screen that has none in its address.
*/
export function lastSessionHeld<Session extends { practiceId: string }>(): Session | undefined {
	return lastRead.session as Session | undefined;
}

export function forgetSessionRead(): void {
	lastRead.session = undefined;
}

/**
 * Where a Practice session sends a person instead of `pathname`, or nothing.
 *
 * A Practice mid-deletion sends everyone to its deletion screen, the one
 * route the lockout leaves open regardless of role (staffauth.Middleware's
 * isPracticeSessionRoute): an Owner lands on the restore screen and every
 * other role on that screen's own "Only a Practice Owner..." notice,
 * instead of every other route refusing one 403 at a time (#871).
 *
 * #1549: an Owner whose Practice waits on her agreement sees the one screen
 * that asks, before anything else here. Deletion stays one press away from
 * it (ADR-0048), so its screen is let through too.
 *
 * #4608: with Medicaid billing off, a screen only it uses sends a person to
 * the one page that says so.
 */
export function practiceDetour(
	practiceId: string,
	pathname: string,
	session: { pendingDeletion?: boolean; agreementDue?: readonly unknown[]; flags?: readonly FlagKey[] }
): string | undefined {
	const deletion = resolve('/practices/[practiceId]/settings/delete', { practiceId });
	if (pathname !== deletion && session.pendingDeletion) return deletion;
	const agreement = resolve('/practices/[practiceId]/agreement', { practiceId });
	if (pathname !== agreement && pathname !== deletion && (session.agreementDue?.length ?? 0) > 0) return agreement;
	const [, path = ''] = pathname.split(`${resolve('/practices/[practiceId]', { practiceId })}/`, 2);
	if (!hasMedicaidBilling(session) && isMedicaidBillingScreen(path)) {
		return resolve('/practices/[practiceId]/settings/billing-setup', { practiceId });
	}
	return undefined;
}
