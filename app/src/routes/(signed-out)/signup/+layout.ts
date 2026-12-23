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
 * Nobody, a Client and "cannot tell" all get the signed-out journey, and
 * only a Staff session is asked for its identity, so a signed-out visit
 * logs no 401 (#4291).
 */
export const load: LayoutLoad = async ({ fetch }): Promise<SignupLayoutData> => {
	const current = await probeSession('GET /api/session', fetch);
	if (current?.signedInAs !== 'staff') return { identity: undefined };
	return { identity: await probeSession('GET /api/staff/identity', fetch) };
};
