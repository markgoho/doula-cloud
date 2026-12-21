import { vi } from 'vitest';
import type { apiFetchWithSession as realApiFetchWithSession, SessionRoute } from '#lib/api.js';
import type { BffRoutes } from '#lib/bff.generated.js';
import { readRoute, routePath } from '#lib/bffRoute.js';

export type ApiFetchWithSession = (...arguments_: Parameters<typeof realApiFetchWithSession>) => Promise<Response | undefined> | Response | undefined;

/**
`#lib/api.js` as a spec replaces it: `vi.mock('#lib/api.js', () => import('#testing/apiMock.js'))`, then import what to arrange and read from here.
*/
export const apiFetchWithSession = vi.fn<ApiFetchWithSession>();

export { apiErrorMessage } from '#lib/apiErrorMessage.js';

export const apiBaseURL = () => '';

export const didFollowSessionRefusal = vi.fn();

/**
The signed-out screens' fetch: `probeSession` reads through it, so a spec that answers this one answers both.
*/
export const apiFetch = vi.fn<(path: string) => Promise<Response | undefined>>();

export async function probeSession<R extends SessionRoute>(route: R): Promise<BffRoutes[R] | undefined> {
	try {
		const response = await apiFetch(routePath<SessionRoute>(route, {}));
		if (!response?.ok) return undefined;
		return await readRoute(route, response);
	} catch {
		return undefined;
	}
}
