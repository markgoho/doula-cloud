import { defined } from '#testing/defined.js';
/*
 * The on-call roster as the continuum check sees it (#1093, #2748).
 *
 * The ticket names the load this screen owns: fourteen Doulas and a full
 * month of births, at 320px. So this fixture carries exactly that, and
 * the content is hostile rather than polite (ADR-0025, #537): a
 * double-barreled Client name beside a Doula with a professional suffix,
 * a pasted URL where a name should be, a Doula on two births at once, a
 * gap nobody covers, a gap with a covering Doula, a birth with no Doula
 * yet, a birth with its own start, and a run of days nobody is on call for.
 * Today is Saturday November 14, 2026 in the Practice's zone.
 */
import type { OnCallPageData } from './+page.js';
import type { OncallRosterOnCall, OncallTonight } from '#lib/bff.generated.js';
import type { CoverageGap, Roster, RosterDoula, RosterWindow } from '#lib/onCall.js';
import { practiceSession, bindPage, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import { nth, TYPICAL_CLIENTS, TYPICAL_DOULAS } from '../../../typicalAgency.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './OnCallScreen.svelte';

export const NOW = new Date('2026-11-14T15:00:00Z');
const TODAY = '2026-11-14';
const LAST_DAY = '2026-12-13';

const doulaNames = [
	'Persephone Vandermeulen-Achterberg, CD(DONA)',
	'Bo Ng',
	'Marguerite Okonkwo-Fitzgerald',
	'Ana Ruiz',
	'Tallulah Brightwater-Finch',
	'Jo Park',
	'Henrietta Oyelaran-Whitcombe',
	'Sam Lee',
	'Rosalind Achterberg',
	'Kim Tran',
	'Genevieve Castellanos-Ward',
	'Nia Cole',
	'Wilhelmina Featherstonehaugh',
	'Ida Bell'
];

const staffIdOf = (index: number) => `staff-${index + 1}`;

function onCall(index: number, from: string, to: string, extra: Partial<OncallRosterOnCall> = {}): OncallRosterOnCall {
	return { staffId: staffIdOf(index), name: defined(doulaNames[index]), days: [{ start: from, end: to }], narrowed: false, ...extra };
}

function gap(overrides: Partial<CoverageGap> & Pick<CoverageGap, 'id' | 'engagementId'>): CoverageGap {
	return {
		staffId: staffIdOf(0),
		staffName: defined(doulaNames[0]),
		startsAt: '2026-11-14T23:00:00Z',
		endsAt: '2026-11-15T14:00:00Z',
		...overrides
	};
}

const holder = (index: number, coveringFor?: number) => ({
	staffId: staffIdOf(index),
	name: defined(doulaNames[index]),
	coveringFor: coveringFor === undefined ? undefined : doulaNames[coveringFor],
	phone: index === 0 ? undefined : '+15855550142'
});

const windows: RosterWindow[] = [
	{
		engagementId: 'eng-1',
		clientId: 'client-1',
		clientName: 'Anne-Marie Ochieng-Whitfield',
		dueDate: '2026-11-25',
		noDoula: false,
		window: { start: '2026-11-04', end: '2026-12-09' },
		onCall: [
			onCall(0, '2026-11-04', '2026-12-09', {
				atOnce: [{ engagementId: 'eng-2', clientName: 'Bea Okafor', days: { start: TODAY, end: '2026-11-22' } }]
			})
		],
		gaps: [gap({ id: 'gap-1', engagementId: 'eng-1' })],
		unstaffedDays: [],
		uncovered: true,
		tonight: { holders: [], isNobody: true }
	},
	{
		engagementId: 'eng-2',
		clientId: 'client-2',
		clientName: 'Bea Okafor',
		dueDate: '2026-11-20',
		noDoula: false,
		window: { start: '2026-11-01', end: '2026-12-04' },
		onCall: [
			onCall(0, '2026-11-01', '2026-11-22', {
				narrowed: true,
				atOnce: [
					{
						engagementId: 'eng-1',
						clientName: 'Anne-Marie Ochieng-Whitfield',
						days: { start: TODAY, end: '2026-11-22' }
					}
				]
			}),
			onCall(1, '2026-11-23', '2026-12-04', { narrowed: true })
		],
		gaps: [
			gap({
				id: 'gap-2',
				engagementId: 'eng-2',
				staffId: staffIdOf(1),
				staffName: doulaNames[1],
				startsAt: '2026-11-24T22:00:00Z',
				endsAt: '2026-11-25T14:00:00Z',
				coveringStaffId: staffIdOf(2),
				coveringStaffName: doulaNames[2]
			})
		],
		unstaffedDays: [],
		uncovered: false,
		tonight: { holders: [holder(0)], isNobody: false }
	},
	{
		engagementId: 'eng-3',
		clientId: 'client-3',
		clientName: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
		dueDate: '2026-12-02',
		window: { start: '2026-11-11', end: '2026-12-16' },
		noDoula: true,
		onCall: [],
		gaps: [],
		unstaffedDays: [{ start: TODAY, end: '2026-12-16' }],
		uncovered: true,
		tonight: { holders: [], isNobody: true }
	},
	{
		engagementId: 'eng-4',
		clientId: 'client-4',
		clientName: 'Cleo Marsh',
		dueDate: '2026-11-26',
		noDoula: false,
		window: { start: '2026-11-05', end: '2026-12-10' },
		ownStart: { startRule: 'gestational_week', startWeek: 38 },
		onCall: [onCall(3, '2026-11-05', '2026-12-10')],
		gaps: [
			gap({
				id: 'gap-3',
				engagementId: 'eng-4',
				staffId: staffIdOf(3),
				staffName: doulaNames[3],
				coveringStaffId: staffIdOf(5),
				coveringStaffName: doulaNames[5]
			})
		],
		unstaffedDays: [],
		uncovered: false,
		tonight: { holders: [holder(5, 3)], isNobody: false }
	},
	{
		engagementId: 'eng-6',
		clientId: 'client-6',
		clientName: 'Casey Estrada',
		dueDate: '2026-12-12',
		noDoula: false,
		window: { start: '2026-11-10', end: '2026-12-26' },
		onCall: [onCall(6, '2026-11-10', '2026-12-26')],
		gaps: [],
		unstaffedDays: [],
		uncovered: false,
		tonight: { holders: [holder(6)], isNobody: false }
	},
	{
		engagementId: 'eng-5',
		clientId: 'client-5',
		clientName: 'Dot Nakamura',
		dueDate: '2026-12-20',
		noDoula: false,
		window: { start: '2026-11-29', end: '2027-01-03' },
		ownStart: { startRule: 'attachment_granted' },
		onCall: [onCall(4, '2026-12-04', '2027-01-03')],
		gaps: [],
		unstaffedDays: [{ start: '2026-11-29', end: '2026-12-03' }],
		uncovered: true
	}
];

const doulas: RosterDoula[] = doulaNames.map((name, index) => ({
	staffId: staffIdOf(index),
	name,
	births: [],
	unreachable: [],
	isOnCallTonight: false
}));
doulas[0] = {
	...defined(doulas[0]),
	births: [
		{ engagementId: 'eng-1', clientName: 'Anne-Marie Ochieng-Whitfield', covering: false },
		{ engagementId: 'eng-2', clientName: 'Bea Okafor', covering: false }
	],
	atOnce: [{ days: { start: TODAY, end: '2026-11-22' }, engagementIds: ['eng-1', 'eng-2'] }],
	unreachable: [
		{
			gapId: 'gap-1',
			engagementId: 'eng-1',
			clientName: 'Anne-Marie Ochieng-Whitfield',
			startsAt: '2026-11-14T23:00:00Z',
			endsAt: '2026-11-15T14:00:00Z',
			isCovered: false
		}
	],
	isOnCallTonight: true
};
doulas[2] = { ...defined(doulas[2]), births: [{ engagementId: 'eng-2', clientName: 'Bea Okafor', covering: true }] };

export const roster: Roster = {
	from: TODAY,
	to: LAST_DAY,
	today: TODAY,
	rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 },
	windows,
	noWindow: [
		{ engagementId: 'eng-no-due', clientName: 'Dot Nakamura', reason: 'no_due_date', doulas: [{ staffId: staffIdOf(3), name: defined(doulaNames[3]) }] },
		{
			engagementId: 'eng-no-due-no-doula',
			clientName: 'Wilhelmina Featherstonehaugh-Pemberton',
			reason: 'no_due_date_no_doula',
			doulas: []
		}
	],
	doulas
};

export const data: OnCallPageData = {
	roster,
	tonight: roster,
	view: { preset: 30, isMine: false, doula: '', needsCover: false, by: 'births' },
	filters: { from: TODAY, to: LAST_DAY },
	now: NOW
};

/*
 * Typical 14-doula agency data (#1981), the screen this route's table floor is
 * measured on (`typicalAgency.ts` says where each value comes from). A
 * 14-doula agency with 32 births spread over six months has five or six
 * due in a month: most have one Doula on call for the whole window, one is
 * covered by a backup, one has a Doula who cannot be reached tonight with
 * another covering, and one has days nobody is on call for.
 */
const typicalStaff = TYPICAL_DOULAS.map((doula) => ({ staffId: doula.staffId, name: doula.name }));

type Typical = { staffId: string; name: string };

function tonightOf(index: number, primary: Typical, backup: Typical, isUncovered: boolean): OncallTonight {
	if (isUncovered) return { holders: [], isNobody: true };
	if (index === 0) return { holders: [{ ...backup, coveringFor: primary.name }], isNobody: false };
	return { holders: [primary], isNobody: false };
}

const typicalWindows: RosterWindow[] = TYPICAL_CLIENTS.slice(0, 6).map((person, index) => {
	const primary = nth(typicalStaff, index + 2);
	const backup = nth(typicalStaff, index + 3);
	const day = String(index * 4 + 14).padStart(2, '0');
	const isTonight = index < 3;
	const isUncovered = index === 1;
	return {
		engagementId: `eng-${index + 1}`,
		clientId: `client-${index + 1}`,
		clientName: person.name,
		dueDate: new Date(Date.UTC(2026, 10, index * 4 + 20)).toISOString().slice(0, 10),
		noDoula: false,
		window: { start: `2026-11-${isTonight ? '04' : day}`, end: `2026-12-${String(index + 10).padStart(2, '0')}` },
		onCall: [{ ...primary, days: [{ start: '2026-11-04', end: '2026-12-10' }], narrowed: false }],
		gaps:
			index === 0
				? [
						gap({
							id: 'gap-1',
							engagementId: 'eng-1',
							staffId: primary.staffId,
							staffName: primary.name,
							coveringStaffId: backup.staffId,
							coveringStaffName: backup.name
						})
					]
				: [],
		unstaffedDays: isUncovered ? [{ start: TODAY, end: '2026-11-18' }] : [],
		uncovered: isUncovered,
		tonight: isTonight ? tonightOf(index, primary, backup, isUncovered) : undefined
	};
});

export const typical: RouteVariant<RouteParameters> = {
	name: 'The on-call roster, with typical 14-doula agency data',
	typical: true,
	component: bindPage(Page, {
		data: {
			...data,
			roster: {
				...roster,
				windows: typicalWindows,
				noWindow: [{ engagementId: 'eng-no-due', clientName: nth(TYPICAL_CLIENTS, 10).name, reason: 'no_due_date', doulas: [] }],
				doulas: typicalStaff.map((doula) => ({ ...doula, births: [], unreachable: [], isOnCallTonight: false }))
			}
		} satisfies OnCallPageData
	})
};

/*
 * #2255: the screen while its read runs -- the days the URL names, and a
 * row skeleton where the births will land.
 */
export const loading: RouteVariant<RouteParameters> = {
	name: 'The on-call roster, while its read runs',
	component: bindPage(Page, {})
};

/*
 * Each Doula as a row of lanes, with Doulas who are free, and a Doula on two
 * births at once.
 */
export const inDoulas: RouteVariant<RouteParameters> = {
	name: 'The on-call roster, by Doula',
	url: 'https://example.test/practices/practice-1/on-call?show=doulas',
	component: bindPage(Page, { data: { ...data, view: { ...data.view, by: 'doulas' } } satisfies OnCallPageData })
};

/*
 * A range with no birth, which goes on to the next one by name and day.
 */
export const emptyWithNext: RouteVariant<RouteParameters> = {
	name: 'The on-call roster, with no births in the days and a next birth',
	url: 'https://example.test/practices/practice-1/on-call?days=7',
	component: bindPage(Page, {
		data: {
			...data,
			view: { ...data.view, preset: 7 },
			roster: {
				...roster,
				windows: [],
				noWindow: [],
				nextBirth: { engagementId: 'eng-9', clientName: 'Testa Moreau-Featherstonehaugh', from: '2027-03-25' }
			}
		} satisfies OnCallPageData
	})
};

/*
 * An employed Doula reads the whole Practice but is offered neither the
 * Doula picker nor "Needing cover", and no link to the rule; a contractor
 * is offered "Order" alone and sees only the births she is on, with no
 * colleague's overlap. Both draw the roster's one session-dependent branch
 * the Owner's tree does not.
 */
export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The on-call roster, as an employed Doula',
	pageData: { session: { ...practiceSession(['doula']).session, hasOtherDoulas: true } }
};

export const asContractor: RouteVariant<RouteParameters> = {
	name: 'The on-call roster, as a contractor Doula',
	pageData: { session: { ...practiceSession(['doula']).session, isContractor: true } },
	component: bindPage(Page, {
		data: {
			...data,
			roster: {
				...roster,
				windows: windows.slice(0, 2).map((row) => ({ ...row, onCall: row.onCall.map(({ atOnce: _atOnce, ...rest }) => rest) })),
				noWindow: [],
				doulas: doulas.slice(0, 2).map(({ atOnce: _atOnce, ...rest }) => rest)
			}
		} satisfies OnCallPageData
	})
};

/*
 * One Doula, who is also the Owner: every bar is the Client's hue and a day
 * away with no backup offers "Find a backup".
 */
const soloDoula = defined(doulas[0]);
export const asSoloOwner: RouteVariant<RouteParameters> = {
	name: 'The on-call roster, as the only Doula',
	pageData: { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } },
	component: bindPage(Page, {
		data: {
			...data,
			roster: {
				...roster,
				windows: windows.slice(0, 2).map((row) => ({
					...row,
					onCall: [{ staffId: soloDoula.staffId, name: soloDoula.name, days: [{ start: row.window.start, end: row.window.end }], narrowed: false }],
					gaps: [
						gap({
							id: `away-${row.engagementId}`,
							engagementId: row.engagementId,
							startsAt: '2026-11-24T14:00:00Z',
							endsAt: '2026-11-26T13:00:00Z'
						})
					],
					tonight: { holders: [{ staffId: soloDoula.staffId, name: soloDoula.name }], isNobody: false }
				})),
				noWindow: [],
				doulas: [soloDoula]
			}
		} satisfies OnCallPageData
	})
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The on-call roster',
	variants: [typical, loading, inDoulas, emptyWithNext, asDoula, asContractor, asSoloOwner],
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/on-call',
	component: bindPage(Page, { data }),
	pageData: practiceSession(['owner']),
	// The route takes its roster from `load` rather than from a fetch, so
	// the screen is on the page as soon as it renders; the heading is
	// what proves it rendered the screen and not an error state.
	readyText: 'On call'
};
