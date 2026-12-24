import { describe, expect, it, vi } from 'vitest';
import {
	datedWaitingHref,
	datedWaitingLabel,
	loadWaitingVisits,
	type WaitingVisits
} from './waitingVisits.js';
import { jsonResponse } from './testResponse.js';

const waiting: WaitingVisits = { total: 3, datedCount: 2, undatedCount: 1, items: [], hasMore: false };
const schedule = '/practices/p1/schedule';

describe('loadWaitingVisits', () => {
	it('reads the Practice-wide waiting Visits', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(waiting));

		expect(await loadWaitingVisits(fetcher, 'p1')).toEqual(waiting);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p1/visits/waiting');
	});

	it('throws the refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'No.' }, 403));

		await expect(loadWaitingVisits(fetcher, 'p1')).rejects.toThrow('No.');
	});
});

describe('the words', () => {
	it('count Visits, singular and plural', () => {
		expect(datedWaitingLabel(waiting)).toBe('2 Visits on the Schedule');
		expect(datedWaitingLabel({ ...waiting, datedCount: 1 })).toBe('1 Visit on the Schedule');
	});
});

describe('datedWaitingHref', () => {
	it('is this month narrowed to the Visits waiting for a Doula', () => {
		expect(datedWaitingHref(schedule)).toBe(`${schedule}?needsDoula=true`);
	});
});
