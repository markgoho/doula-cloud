import { describe, expect, it, vi } from 'vitest';
import { readDeletionCheck, sendDeletion } from './practiceDeletion.ts';

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(
		async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status })
	);
}

describe('readDeletionCheck', () => {
	it('reads the Practice, its mark and what would refuse a deletion', async () => {
		const check = { practiceName: 'Rooted', forTesting: true, pending: false, hasUnsettledInvoices: false };
		const fetcher = answering(200, check);

		expect(await readDeletionCheck('p-1', fetcher)).toEqual({ kind: 'ok', value: check });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p-1/deletion', { credentials: 'include' });
	});

	it('names an ended session', async () => {
		expect(await readDeletionCheck('p-1', answering(401, { message: 'ended' }))).toEqual({ kind: 'signed-out' });
	});
});

describe('sendDeletion', () => {
	it('sends nothing but its key and hands back when the deletion takes effect', async () => {
		const result = { practiceName: 'Rooted', finalizeAt: '2027-01-12T15:00:00Z' };
		const fetcher = answering(200, result);

		expect(await sendDeletion('p-1', 'key-1', fetcher)).toEqual({ kind: 'ok', value: result });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p-1/deletion', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
			body: '{}'
		});
	});

	it('says why a deletion is refused', async () => {
		const message = 'This Practice is not for testing, so it cannot be deleted from here.';

		expect(await sendDeletion('p-1', 'key-1', answering(409, { code: 'CONFLICT', message }))).toEqual({
			kind: 'refused',
			errors: [{ message }]
		});
	});
});
