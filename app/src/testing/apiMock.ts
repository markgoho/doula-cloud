import { vi } from 'vitest';
import type { apiFetchWithSession as realApiFetchWithSession } from '#lib/api.js';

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

export async function probeSession<Session>(path: string): Promise<Session | undefined> {
	try {
		const response = await apiFetch(path);
		if (!response?.ok) return undefined;
		return (await response.json()) as Session;
	} catch {
		return undefined;
	}
}
