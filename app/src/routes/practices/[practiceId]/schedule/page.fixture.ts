/*
 * The Practice-wide schedule, as the continuum check sees it (#263, #3510).
 * Mirrors contracts/page.fixture.ts's shape and its hostile-content rule
 * (#537/#596): the widest thing a Practice types is a person's name, so one
 * row carries a double-barreled Client name beside a Doula with a full
 * professional suffix, and one carries a pasted URL where a name should be.
 * The month holds every state a day is drawn in: an earlier day, today with
 * two Visits, a day with a Visit whose Doula was taken off the work, and a
 * day with four Visits, which draws "3 more" and a count on a phone. All of
 * them are scheduled -- an unscheduled Visit cannot appear on this screen at
 * all, which is what the endpoint's own predicate decides.
 */
import type { CursorPage } from '#lib/paginatedList.svelte.js';
import type { ScheduledVisit } from '#lib/visitSchedule.js';
import type { SchedulePageData } from './+page.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import { nth, TYPICAL_CLIENTS, TYPICAL_DOULAS } from '../../../typicalPilot.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './ScheduleScreen.svelte';

const visit = (
	number: number,
	clientName: string,
	staff: { staffId: string; staffName: string },
	scheduledAt: string,
	type = 'prenatal',
	isOffEngagement = false
): ScheduledVisit => ({
	visitId: `visit-${number}`,
	engagementId: `eng-${number}`,
	clientName,
	...staff,
	scheduledAt,
	isOffEngagement,
	type
});

const persephone = { staffId: 'staff-1', staffName: 'Persephone Vandermeulen-Achterberg, CD(DONA)' };
const bo = { staffId: 'staff-2', staffName: 'Bo Ng' };

export const schedulePage: CursorPage<ScheduledVisit> = {
	items: [
		visit(1, 'Anne-Marie Ochieng-Whitfield', persephone, '2026-12-03T14:30:00Z'),
		visit(2, 'Anne-Marie Ochieng-Whitfield', persephone, '2026-12-16T14:30:00Z'),
		visit(3, 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake', bo, '2026-12-16T22:05:00Z', 'birth'),
		visit(4, 'Dara Quinn', bo, '2026-12-17T15:30:00Z', 'postpartum', true),
		visit(5, 'Millie Boyd', bo, '2026-12-18T15:00:00Z'),
		visit(6, 'Tessa Moreau', persephone, '2026-12-18T17:00:00Z'),
		visit(7, 'Camille Boyd', bo, '2026-12-18T19:00:00Z', 'postpartum'),
		visit(8, 'Casey Estrada', persephone, '2026-12-18T21:00:00Z')
	],
	hasMore: false
};

export const data: SchedulePageData = {
	page: schedulePage,
	view: { isMine: false, doula: '', needsDoula: false, type: '' },
	filters: { month: '2026-12', from: '2026-12-01', to: '2026-12-31', timeZone: 'America/New_York' },
	now: new Date('2026-12-16T13:00:00Z'),
	isRosterUnavailable: false,
	doulas: [
		{ value: 'staff-1', label: 'Persephone Vandermeulen-Achterberg, CD(DONA)' },
		{ value: 'staff-2', label: 'Bo Ng' }
	]
};

/*
 * Typical pilot data (#1981), the screen this route's floor is measured on
 * (`typicalPilot.ts` says where each value comes from): a month of a
 * 14-doula agency's Visits, each Client with her own Doula, and every Doula
 * in the filter.
 */
export const typical: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide schedule, with typical pilot data',
	typical: true,
	props: {
		data: {
			...data,
			page: {
				items: TYPICAL_CLIENTS.slice(0, 8).map((person, index) => {
					const doula = nth(TYPICAL_DOULAS, index + 2);
					return visit(
						index + 1,
						person.name,
						{ staffId: doula.staffId, staffName: doula.name },
						`2026-12-${String(8 + index * 3).padStart(2, '0')}T14:30:00Z`
					);
				}),
				hasMore: false
			},
			doulas: TYPICAL_DOULAS.map((doula) => ({ value: doula.staffId, label: doula.name }))
		} satisfies SchedulePageData
	}
};

/*
 * #2255: the screen while its read runs -- the calendar the address and the
 * session already decide, and a skeleton where the list will land.
 */
export const loading: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide schedule, while its read runs',
	props: {}
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Practice-wide schedule',
	variants: [typical, loading],
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/schedule',
	// An Owner who is also a Doula at a Practice with another, so the Doula
	// picker the roster read feeds and "Mine" are both offered.
	pageData: {
		session: { ...practiceSession(['owner', 'doula']).session, hasOtherDoulas: true }
	},
	props: { data },
	readyText: 'Schedule'
};
