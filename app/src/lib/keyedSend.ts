/**
 * One key per act: the same act sent again while the last attempt has not
 * settled carries the same `Idempotency-Key`, so a retry after a dropped
 * connection replays the first result on the BFF. `apiFetch` keys a POST by
 * itself; a PUT and a DELETE are keyed here. `isSettled` says when it settles.
 */

import type { Fetcher } from './fetcher.js';
import { CONNECTION_PROBLEM } from './formErrors.js';
import { IDEMPOTENCY_KEY_HEADER, isSettled, newIdempotencyKey } from './idempotencyKey.js';

const pendingKeys = new Map<string, string>();

export async function sendKeyed(fetcher: Fetcher, [path, init]: [path: string, init?: RequestInit], input?: unknown): Promise<Response> {
	const body = input === undefined ? undefined : JSON.stringify(input);
	const identity = `${init?.method} ${path} ${body ?? ''}`;
	const headers: Record<string, string> = {};
	if (body) headers['Content-Type'] = 'application/json';
	if (init?.method !== 'POST') {
		const key = pendingKeys.get(identity) ?? newIdempotencyKey();
		pendingKeys.set(identity, key);
		headers[IDEMPOTENCY_KEY_HEADER] = key;
	}
	let response: Response;
	try {
		response = await fetcher(path, { ...init, headers, body });
	} catch {
		throw new Error(CONNECTION_PROBLEM);
	}
	if (isSettled(response)) pendingKeys.delete(identity);
	return response;
}
