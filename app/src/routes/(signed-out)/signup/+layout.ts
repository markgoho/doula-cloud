import { probeSession } from '#lib/api.js';
import type { SignedInIdentity } from './signupJourney.svelte.js';
import type { LayoutLoad } from './$types';

export interface SignupLayoutData {
	/**
	Who is signed in when the journey opens, or nobody (#3377).
	*/
	identity: SignedInIdentity | undefined;
}

/**
 * A person sent here by /no-practice is already signed in: she holds an
 * Identity Platform account and a session, and asking her for an email
 * address and a password again contradicts the page that sent her. This
 * reads who she is, so the first page can ask only what it does not know.
 *
 * `probeSession` reads "nobody", "a Portal session" and "cannot tell" as
 * the same `undefined`, which is the right answer for each: the journey
 * is the signed-out one it always was.
 */
export const load: LayoutLoad = async ({ fetch }): Promise<SignupLayoutData> => {
	return { identity: await probeSession<SignedInIdentity>('/api/staff/identity', fetch) };
};
