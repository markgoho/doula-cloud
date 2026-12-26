import { describe, expect, it, vi } from 'vitest';
import { dormantRowFacts, readDormantPractices, type DormantPractice } from './dormantPractices.ts';

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(
		async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status })
	);
}

const quiet: DormantPractice = {
	id: 'p-1',
	name: 'Quiet Hills Doulas',
	signedUpAt: '2023-05-01T14:00:00Z',
	balance: 4,
	lastContactAt: '2024-10-01T16:00:00Z',
	forTesting: false
};

describe('dormantRowFacts', () => {
	it('states the Credits held and the last contact, and for testing last', () => {
		expect(dormantRowFacts(quiet)).toEqual(['4 Credits', 'Last contact: October 1, 2024']);
		expect(dormantRowFacts({ ...quiet, balance: 1, lastContactAt: undefined, forTesting: true })).toEqual([
			'1 Credit',
			'Last contact: never',
			'For testing'
		]);
	});
});

describe('readDormantPractices', () => {
	it('reads the first page', async () => {
		const page = { items: [quiet], hasMore: true, nextCursor: 'c-2' };
		const fetcher = answering(200, page);

		expect(await readDormantPractices(undefined, fetcher)).toEqual({ kind: 'ok', value: page });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/dormant', { credentials: 'include' });
	});

	it('reads a later page', async () => {
		const fetcher = answering(200, { items: [], hasMore: false });

		await readDormantPractices('c 2', fetcher);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/dormant?cursor=c%202', { credentials: 'include' });
	});

	it('names an ended session', async () => {
		expect(await readDormantPractices(undefined, answering(401, { message: 'ended' }))).toEqual({ kind: 'signed-out' });
	});
});
