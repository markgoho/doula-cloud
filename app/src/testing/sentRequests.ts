import { defined } from './defined.js';

export type SentRequest = [path: string, init: RequestInit | undefined];

/**
 * A `vi.fn()` fetcher's calls, typed as the `(path, init?)` pairs it was called with.
 */
export function sentRequests(fetcher: { mock: { calls: unknown[][] } }): SentRequest[] {
	return fetcher.mock.calls as SentRequest[];
}

export function sentJson(init: RequestInit | undefined): unknown {
	return JSON.parse(defined(init, 'request init').body as string);
}
