import { apiBaseURL } from './api.js';
import { routeRequest } from './bffRoute.js';

/**
The JSON posts a person makes with no session to send: a token from an emailed link, or an address to send one to. A plain `fetch`, not `apiFetch`, so a refusal is read by the screen and never ends a session.
*/
export type SignedOutRoute =
	| 'POST /api/staff/password-reset/request'
	| 'POST /api/staff/password-reset'
	| 'POST /api/staff/verify-email'
	| 'POST /api/portal/sign-in-address'
	| 'POST /api/portal/magic-link/request';

export function postSignedOut(route: SignedOutRoute, body: object): Promise<Response> {
	const [path, init] = routeRequest(route, {}, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
	return fetch(`${apiBaseURL()}${path}`, init);
}
