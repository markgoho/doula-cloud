/**
 * A Staff person deleting their own login (#892, ADR-0033), as the act
 * `signOutTo` runs: it ends every session, this one included.
 *
 * It sends `X-Confirmed`, as every act behind a ConfirmDialog does, and no
 * id: the endpoint (staffauth.DeleteLoginHandler) only ever acts on the row
 * the session cookie resolves to.
 *
 * There is no eligibility read to pair with it. The one refusal is the
 * last-Owner one, which names the Practices in the way in its own message,
 * and a precheck would go stale between the read and the act.
 */

import { routeRequest } from './bffRoute.js';
import { refusalOf, type SignOutAct } from './signOut.js';

export const DELETE_LOGIN: SignOutAct = {
	ask: (fetcher) => fetcher(...routeRequest('DELETE /api/staff/account', {}, { headers: { 'X-Confirmed': 'true' } })),
	said: 'Account deleted',
	refusal: refusalOf
};
