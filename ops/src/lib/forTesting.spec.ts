import { describe, expect, it, vi } from 'vitest';
import { readForTestingCheck, sendForTesting } from './forTesting.ts';

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(
		async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status })
	);
}

describe('readForTestingCheck', () => {
	it('reads the Practice and its mark', async () => {
		const check = { practiceName: 'Rooted', forTesting: false };
		const fetcher = answering(200, check);

		expect(await readForTestingCheck('p-1', fetcher)).toEqual({ kind: 'ok', value: check });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p-1/for-testing', { credentials: 'include' });
	});

	it('names an ended session', async () => {
		expect(await readForTestingCheck('p-1', answering(401, { message: 'ended' }))).toEqual({ kind: 'signed-out' });
	});
});

describe('sendForTesting', () => {
	it('sends only the mark under its key and hands back what changed', async () => {
		const result = { practiceName: 'Rooted', forTesting: true };
		const fetcher = answering(200, result);

		expect(await sendForTesting('p-1', true, 'key-1', fetcher)).toEqual({ kind: 'ok', value: result });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p-1/for-testing', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
			body: '{"forTesting":true}'
		});
	});

	it('says why a change is refused', async () => {
		const message = 'This Practice is already for testing, so nothing has changed.';

		expect(await sendForTesting('p-1', true, 'key-1', answering(409, { code: 'CONFLICT', message }))).toEqual({
			kind: 'refused',
			errors: [{ message }]
		});
	});
});
