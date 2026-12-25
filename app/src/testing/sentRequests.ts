import { defined } from './defined.js';
import type { ApiFetchWithSession } from './apiMock.js';
import { bodyText } from '#lib/testResponse.js';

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

export interface SentWrite {
	path: string;
	method: string;
	body?: unknown;
}

/**
Answers a screen's reads with `read` and its writes with `write`, and keeps each write in the order it was sent.
*/
export function recordWrites(
	fetcher: { mockImplementation(fake: ApiFetchWithSession): unknown },
	read: (path: string, sent: readonly SentWrite[]) => Promise<Response>,
	write: () => Response
): SentWrite[] {
	const sent: SentWrite[] = [];
	fetcher.mockImplementation((path, init) => {
		if (init?.method === undefined) return read(path, sent);
		const body = bodyText(init);
		sent.push({ path, method: init.method, ...(body && { body: JSON.parse(body) as unknown }) });
		return write();
	});
	return sent;
}
