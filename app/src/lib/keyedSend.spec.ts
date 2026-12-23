import { describe, expect, it, vi } from 'vitest';
import type { Fetcher } from './fetcher.js';
import { sendKeyed } from './keyedSend.js';

describe('sendKeyed', () => {
	it('sends the same key again after a 409 that says the first try is still running, and a new one after any other', async () => {
		const refused = (code: string, headers?: Record<string, string>) => Response.json({ code }, { status: 409, headers });
		const fetcher = vi
			.fn<Fetcher>()
			.mockResolvedValueOnce(refused('IDEMPOTENCY_KEY_IN_FLIGHT', { 'Retry-After': '2' }))
			.mockResolvedValueOnce(refused('IDEMPOTENCY_KEY_REUSED'))
			.mockResolvedValueOnce(Response.json({}));

		for (let press = 0; press < 3; press += 1) await sendKeyed(fetcher, ['/api/things/1', { method: 'DELETE' }]);

		const [first, second, third] = fetcher.mock.calls.map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'));
		expect(first).toBeTruthy();
		expect(second).toBe(first);
		expect(third).not.toBe(second);
	});
});
