import { defined } from '#testing/defined.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse } from './testResponse.js';
import {
	inReadingOrder,
	loadPortalVisitsPage,
	portalZoneNote,
	type PortalVisit
} from './portalVisits.js';

const visit = (overrides: Partial<PortalVisit> = {}): PortalVisit => ({
	visitId: 'visit-1',
	scheduledAt: '2027-02-18T19:00:00Z',
	doulaName: 'Priya Raman',
	hasHappened: false,
	...overrides
});

describe('loadPortalVisitsPage', () => {
	it('reads the portal path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPortalVisitsPage(fetcher, 'engagement-1', '');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/visits');
	});

	it('sends a cursor in a POST body, never in the address (#4011)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPortalVisitsPage(fetcher, 'engagement-1', 'a b/c');

		const [path, init] = defined(sentRequests(fetcher)[0]);
		expect(path).toBe('/api/portal/engagements/engagement-1/visits/list');
		expect(init?.method).toBe('POST');
		expect(sentJson(init)).toEqual({ cursor: 'a b/c' });
	});

	it('throws a refusal, so PaginatedList can catch it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadPortalVisitsPage(fetcher, 'engagement-1', '')).rejects.toThrow('nope');
	});
});

// The wire's order is furthest-future first, and the page's is the next
// Visit first -- the question both journeys ask.
describe('inReadingOrder', () => {
	const later = visit({ visitId: 'later', scheduledAt: '2027-04-20T15:00:00Z' });
	const soon = visit({ visitId: 'soon', scheduledAt: '2027-02-18T19:00:00Z' });
	const recent = visit({ visitId: 'recent', scheduledAt: '2026-08-18T14:30:00Z', hasHappened: true });
	const older = visit({ visitId: 'older', scheduledAt: '2026-08-04T14:30:00Z', hasHappened: true });

	it('reads scheduled soonest-first, then what has happened newest-first', () => {
		expect(inReadingOrder([later, soon, recent, older]).map((v) => v.visitId)).toEqual([
			'soon',
			'later',
			'recent',
			'older'
		]);
	});

	it('leaves the caller its own array', () => {
		const page = [later, soon];

		inReadingOrder(page);

		expect(page.map((v) => v.visitId)).toEqual(['later', 'soon']);
	});

	it.each([
		['nothing at all', []],
		['only scheduled Visits', [later, soon]],
		['only Visits that have happened', [recent, older]]
	])('holds for a list of %s', (_name, items) => {
		expect(inReadingOrder(items)).toHaveLength(items.length);
	});
});

describe('portalZoneNote', () => {
	const now = new Date('2026-11-13T15:00:00Z');

	it("says nothing to a Client in the Practice's zone", () => {
		expect(portalZoneNote('Bloom Doulas', 'America/New_York', 'America/New_York', now)).toBeUndefined();
	});

	it('names the zone and the Practice to a Client in another', () => {
		expect(portalZoneNote('Bloom Doulas', 'America/New_York', 'Asia/Tokyo', now)).toBe(
			'Times are in Eastern Time, the time zone Bloom Doulas works in.'
		);
	});
});
