import { describe, expect, it, vi } from 'vitest';
import { failedAtLabel, failureFact, readOutboxFailure, readOutboxFailures, requeueOutboxRow } from './outboxFailures.ts';

function answering(status: number, body: unknown) {
	return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

const address = { outbox: 'low_credit_outbox', id: 'r-1' };

describe('a failed row’s facts', () => {
	it('gives its attempts and when it failed', () => {
		expect(failureFact({ attempts: 5, failedAt: '2026-12-03T19:04:00Z' })).toBe('5 attempts, failed December 3, 2026 at 2:04 PM EST');
		expect(failureFact({ attempts: 1 })).toBe('1 attempt');
		expect(failureFact({ attempts: 5, blockedBy: 'claim' })).toBe('5 attempts. The Practice sends a Claim again, from the Claim.');
	});

	it('says when no time was recorded', () => {
		expect(failedAtLabel({ failedAt: '2026-12-03T19:04:00Z' })).toBe('December 3, 2026 at 2:04 PM EST');
		expect(failedAtLabel({})).toBe('Not recorded');
	});
});

describe('the failed rows', () => {
	it('reads the list', async () => {
		const body = { total: 0, items: [] };
		const fetcher = answering(200, body);

		expect(await readOutboxFailures(fetcher)).toEqual({ kind: 'ok', value: body });
		expect(fetcher).toHaveBeenCalledWith('/api/outbox-failures', { credentials: 'include' });
	});

	it('reads one row, and says when it is not failed any more', async () => {
		const row = { ...address, attempts: 5 };
		const fetcher = answering(200, row);

		expect(await readOutboxFailure(address, fetcher)).toEqual({ kind: 'ok', value: row });
		expect(fetcher).toHaveBeenCalledWith('/api/outbox-failures/low_credit_outbox/r-1', { credentials: 'include' });

		const message = 'This row is not failed any more.';
		expect(await readOutboxFailure(address, answering(404, { code: 'NOT_FOUND', message }))).toEqual({
			kind: 'refused',
			errors: [{ message }]
		});
	});

	it('queues one again under its key, with nothing else sent', async () => {
		const queued = { outbox: 'low_credit_outbox', queuedAt: '2026-12-25T08:00:00Z' };
		const fetcher = answering(200, queued);

		expect(await requeueOutboxRow(address, 'key-1', fetcher)).toEqual({ kind: 'ok', value: queued });
		expect(fetcher).toHaveBeenCalledWith('/api/outbox-failures/low_credit_outbox/r-1/requeues', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
			body: '{}'
		});
	});
});
