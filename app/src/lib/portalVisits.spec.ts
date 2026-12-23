import { defined } from '#testing/defined.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse } from './testResponse.js';
import {
	inReadingOrder,
	loadPortalVisitsPage,
	noVisitsMessage,
	portalVisitColumns,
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

describe('portalVisitColumns', () => {
	// The design source's own two columns, in its own order: when, then
	// who. Nothing else is offered to a Client at all.
	it('offers when and who, and nothing else', () => {
		expect(portalVisitColumns('America/New_York').map((column) => column.label)).toEqual(['When', 'Who']);
	});

	it('carries the raw instant underneath the display string', () => {
		const when = defined(portalVisitColumns('America/New_York')[0]);

		expect(when.datetimeAccessor!(visit())).toBe('2027-02-18T19:00:00Z');
		expect(when.accessor(visit())).not.toBe('2027-02-18T19:00:00Z');
	});

	// The Activity ledger replaces a Staff actor's name with "Your
	// practice" (GLOSSARY.md: she never reads who inside the Practice did
	// what). That rule is about the Practice's roster acts; who is coming
	// to her home is a fact about her care, and this column says so.
	it('names the Doula who is coming, not the Practice', () => {
		const who = defined(portalVisitColumns('America/New_York')[1]);

		expect(who.accessor(visit({ doulaName: 'Maya Okonkwo' }))).toBe('Maya Okonkwo');
	});

	// #2596: a booked Visit whose Doula was taken off arrives with no name.
	it('says it is to be confirmed where the Doula was taken off', () => {
		expect(defined(portalVisitColumns('America/New_York')[1]).accessor(visit({ doulaName: '' }))).toBe('To be confirmed');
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

// CB-G5: an empty list must not promise a visit that is not scheduled --
// true for a postpartum-only Engagement and for one with nothing booked.
describe('noVisitsMessage', () => {
	it('reports the state of the list and promises nothing', () => {
		expect(noVisitsMessage).toBe('Nothing is booked yet.');
		expect(noVisitsMessage).not.toMatch(/will|soon|shortly|coming/i);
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

	it("reads a Visit in the Practice's zone, not the Client's", () => {
		const when = defined(portalVisitColumns('America/New_York')[0]);
		// 19:00Z is 2:00pm Eastern, 4:00am the next day in Tokyo.
		expect(when.accessor(visit({ scheduledAt: '2027-02-18T19:00:00Z' }))).toBe('Thu Feb 18, 2:00pm');
	});
});
