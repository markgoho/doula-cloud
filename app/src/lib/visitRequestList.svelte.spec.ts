import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VisitRequestList } from './visitRequestList.svelte.js';

const loadVisitRequests = vi.hoisted(() => vi.fn());
vi.mock('./api.js', () => ({ apiFetchWithSession: vi.fn() }));
vi.mock('./staffVisitRequest.js', () => ({ loadVisitRequests }));

const first = { id: 'r1' };
const second = { id: 'r2' };

function setup() {
	return new VisitRequestList(
		() => 'p1',
		() => ({ staffId: 's1' })
	);
}

beforeEach(() => loadVisitRequests.mockReset());

describe('VisitRequestList', () => {
	it('holds what it read, for the Practice and the filter it was given', async () => {
		loadVisitRequests.mockResolvedValue([first]);
		const list = setup();

		await list.read();

		expect(list.items).toEqual([first]);
		expect([list.isRead, list.hasFailed]).toEqual([true, false]);
		expect(loadVisitRequests).toHaveBeenCalledWith(expect.anything(), 'p1', { staffId: 's1' });
	});

	it('says so and keeps the last list when a read fails, then clears it on the next', async () => {
		loadVisitRequests.mockResolvedValueOnce([first]).mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([second]);
		const list = setup();

		await list.read();
		await list.read();
		expect([list.items, list.hasFailed]).toEqual([[first], true]);

		await list.read();
		expect([list.items, list.hasFailed]).toEqual([[second], false]);
	});

// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
	it('lets the read that started last win', async () => {
		const held = Promise.withResolvers<unknown[]>();
		loadVisitRequests.mockReturnValueOnce(held.promise).mockResolvedValueOnce([second]);
		const list = setup();

		const slow = list.read();
		await list.read();
		held.resolve([first]);
		await slow;

		expect(list.items).toEqual([second]);
	});

	it('ignores a failure of a read that was overtaken', async () => {
		const held = Promise.withResolvers<unknown[]>();
		loadVisitRequests.mockReturnValueOnce(held.promise).mockResolvedValueOnce([second]);
		const list = setup();

		const slow = list.read();
		await list.read();
		held.reject(new Error('late'));
// jscpd:ignore-end
		await slow;

		expect([list.items, list.hasFailed]).toEqual([[second], false]);
	});
});
