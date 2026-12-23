import { vi } from 'vitest';
import type { VisitListResponse } from '#lib/bff.generated.js';
import type { EngagementSummary, Visit } from '#lib/engagementDetail.js';
import { jsonResponse } from '#lib/testResponse.js';
import { detail, session } from '../routes/practices/[practiceId]/engagements/[engagementId]/page.fixture.js';
import { VisitsSection } from '../routes/practices/[practiceId]/engagements/[engagementId]/visitsSection.svelte.js';
import { apiFetchWithSession } from './apiMock.js';
import { sectionFacts } from './sectionFacts.js';

export const visitsPath = '/api/practices/practice-1/engagements/engagement-1/visits';

export const visitOf = (visitId: string, overrides: Partial<Visit> = {}): Visit => ({
	visitId,
	staffId: 'staff-1',
	staffName: 'Anne-Marie Ochieng-Whitfield',
	createdAt: '2026-08-05T00:00:00Z',
	type: 'prenatal',
	isOffEngagement: false,
	...overrides
});

export interface VisitsSetup {
	/**
	What the first page answers; a spec changes `stored` to change what a later read finds.
	*/
	first?: Partial<VisitListResponse>;
	/**
	The older page, answered to the cursor read.
	*/
	older?: () => Response | Promise<Response>;
	engagement?: Partial<EngagementSummary>;
	/**
	Answers a request before the reads do: a write, or a read that fails.
	*/
	answer?: (path: string, init?: RequestInit) => Response | Promise<Response> | undefined;
}

/**
A Visits section as the screen creates it, over a mocked BFF. The spec mocks `#lib/api.js` with apiMock.
*/
export function visitsSetup({ first, older, engagement, answer }: VisitsSetup = {}) {
	const stored: VisitListResponse = { upcoming: [], items: [], hasMore: false, ...first };
	apiFetchWithSession.mockImplementation(async (path: string, init?: RequestInit) => {
		const overridden = await answer?.(path, init);
		if (overridden) return overridden;
		if (path.endsWith('/visits/list')) return (await older?.()) ?? jsonResponse({ upcoming: [], items: [], hasMore: false });
		if (path === visitsPath && !init?.method) return jsonResponse(stored);
		return jsonResponse({});
	});
	const current: EngagementSummary = { ...detail, hasVisits: false, ...engagement };
	const { facts, changed } = sectionFacts(current);
	const section = new VisitsSection({
		facts,
		session: () => ({ ...session, roles: ['owner', 'doula'], timezone: 'America/New_York', onCallChangesAt: '08:00' }),
		reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' })
	});
	return { section, facts, changed, stored };
}

/**
As `visitsSetup`, read once, with `changed` watched and not followed, so a pane spec's own answers meet only its writes.
*/
export async function loadedVisitsSection(options: VisitsSetup = {}) {
	const arranged = apiFetchWithSession.getMockImplementation();
	const set = visitsSetup(options);
	await set.section.load();
	apiFetchWithSession.mockReset();
	if (arranged) apiFetchWithSession.mockImplementation(arranged);
	const changed = vi.mocked(set.changed).mockResolvedValue();
	return { ...set, changed };
}
