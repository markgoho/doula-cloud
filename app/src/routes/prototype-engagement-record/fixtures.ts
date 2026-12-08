// PROTOTYPE (#3026): the record's own typical fixture, moved to today so the
// header says "37 weeks", with the states the header has to survive.
import { jsonResponse } from '#lib/testResponse.js';
import { TYPICAL_DOULAS } from '../typicalPilot.js';
import { contract, fixture, onCallPanel, session, typical } from '../practices/[practiceId]/engagements/[engagementId]/page.fixture.js';
import type { RouteFixture } from '../routeFixture.js';

const DAY_MS = 86_400_000;

function dayFromToday(offset: number): string {
	return new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
}

export const dueDay = dayFromToday(20);
export const onCallFrom = dayFromToday(-1);
export const startedOn = dayFromToday(-70);

const doula = (name: string) => {
	const found = TYPICAL_DOULAS.find((each) => each.name === name)!;
	return { staffId: found.staffId, name: found.name, openVisits: 0 };
};

const typicalData = (typical.props as { data: Record<string, unknown> }).data;

const camille = {
	...typicalData,
	birthOutcome: undefined,
	pregnancyEndedOn: undefined,
	dueDate: dueDay,
	createdAt: `${startedOn}T15:00:00Z`,
	onCallWindow: { from: onCallFrom, to: dayFromToday(34) },
	doulas: [doula('Priya Raman'), doula('Bethany Kroll')]
};

const clientRecord = {
	id: 'client-1',
	givenName: 'Camille',
	familyName: 'Boyd',
	email: 'camille.boyd@example.test',
	phone: '5855550142'
};

const windowEnd = dayFromToday(34);
const at = (offset: number, hour: number) => `${dayFromToday(offset)}T${String(hour).padStart(2, '0')}:00:00Z`;
const gap = (id: string, name: string, from: string, to: string, extra: Record<string, unknown> = {}) => ({
	id,
	engagementId: 'engagement-1',
	staffId: doula(name).staffId,
	staffName: name,
	startsAt: from,
	endsAt: to,
	...extra
});
const days = (name: string, from: number, to = 34) => ({ ...doula(name), onCallFrom: dayFromToday(from), onCallTo: dayFromToday(to) });

type OnCallAnswer = Record<string, unknown> | 'refused' | 'loading';

// Round 4 (#3028): each on-call state a pane has to survive, coherent with its header.
const priyaOut = gap('gap-1', 'Priya Raman', at(0, 22), at(1, 13), { reason: 'At another birth' });
const onCallStates = {
	nobody: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1), days('Bethany Kroll', 6)],
		gaps: [priyaOut],
		tonight: { holders: [], isNobody: true }
	},
	calm: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1), days('Bethany Kroll', 6)],
		gaps: [],
		tonight: { holders: [{ staffId: doula('Priya Raman').staffId, name: 'Priya Raman' }], isNobody: false }
	},
	covered: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1), days('Bethany Kroll', -1)],
		gaps: [{ ...priyaOut, coveringStaffId: doula('Bethany Kroll').staffId, coveringStaffName: 'Bethany Kroll' }],
		tonight: { holders: [{ staffId: doula('Bethany Kroll').staffId, name: 'Bethany Kroll', coveringFor: 'Priya Raman' }], isNobody: false }
	},
	busy: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1, 12), days('Bethany Kroll', 6), days('Marisol Terrazas', 10, 24), { ...doula('Charlene Boateng') }],
		gaps: [
			priyaOut,
			gap('gap-2', 'Bethany Kroll', at(9, 14), at(11, 14), { coveringStaffId: doula('Marisol Terrazas').staffId, coveringStaffName: 'Marisol Terrazas', reason: 'Out of town' }),
			gap('gap-3', 'Marisol Terrazas', at(18, 12), at(19, 2))
		],
		tonight: { holders: [], isNobody: true }
	},
	before: {
		...onCallPanel,
		window: { start: dayFromToday(39), end: dayFromToday(74) },
		doulas: [days('Priya Raman', 39, 74), days('Bethany Kroll', 39, 74)],
		gaps: []
	}
} satisfies Record<string, OnCallAnswer>;

function onCallFor(detail: Record<string, unknown>): Record<string, unknown> {
	const doulas = detail.doulas as { staffId: string; name: string }[];
	if (detail.birthOutcome) return { ...onCallPanel, window: undefined, noWindowReason: 'completed', doulas, gaps: [] };
	if (!detail.dueDate) return { ...onCallPanel, window: undefined, noWindowReason: doulas.length > 0 ? 'no_due_date' : 'no_due_date_no_doula', doulas, gaps: [] };
	if (doulas.length === 0) return { ...onCallPanel, window: undefined, noWindowReason: 'nobody_attached', doulas, gaps: [] };
	return onCallStates.nobody;
}

// The typical answer for a path, with fields the BFF adds for a record in care.
async function with_(path: string, extra: Record<string, unknown>): Promise<Response> {
	const answer = await typical.respond!(path);
	return jsonResponse({ ...((await answer.json()) as Record<string, unknown>), ...extra });
}

export interface Scenario {
	key: string;
	name: string;
	fixture: RouteFixture;
	onCallFrom: string;
}

function scenario(
	key: string,
	name: string,
	detail: Record<string, unknown>,
	client: Record<string, unknown> = clientRecord,
	onCall?: OnCallAnswer
): Scenario {
	const served = { ...detail, session: undefined };
	return {
		key,
		name,
		onCallFrom: (detail.onCallWindow as { from: string } | undefined)?.from ?? onCallFrom,
		fixture: {
			...fixture,
			...typical,
			name,
			props: { data: detail },
			respond: (path: string) => {
				if (/\/engagements\/engagement-1$/.test(path)) return jsonResponse(served);
				if (/\/clients\/client-1$/.test(path)) return jsonResponse(client);
				if (path.endsWith('/on-call')) {
					if (onCall === 'refused') return jsonResponse({ code: 'internal' }, 500);
					if (onCall === 'loading') return new Promise<Response>(() => {});
					return jsonResponse(onCall ?? onCallFor(detail));
				}
				if (path.endsWith('/contract')) return jsonResponse({ ...contract, voidRequests: [] });
				if (path.endsWith('/contract/invoices')) {
					return with_(path, { owed: { owedCents: 90_000, overdueCents: 0, nextDueOn: dayFromToday(14) } });
				}
				if (path.includes('/visits')) {
					return with_(path, {
						next: { visitId: 'visit-next', staffId: doula('Priya Raman').staffId, staffName: 'Priya Raman', createdAt: `${dayFromToday(-3)}T15:00:00Z`, scheduledAt: `${dayFromToday(2)}T19:00:00Z`, type: 'prenatal' }
					});
				}
				return typical.respond!(path);
			}
		} as RouteFixture
	};
}

const doulaSession = { ...session, staffId: doula('Priya Raman').staffId, roles: ['doula'], isContractor: false };

const far = { ...camille, dueDate: dayFromToday(60), onCallWindow: { from: dayFromToday(39), to: dayFromToday(74) } };

export const scenarios: Scenario[] = [
	scenario('owner', 'Nobody tonight, as an Owner', camille),
	scenario('calm', 'Priya on call tonight', camille, clientRecord, onCallStates.calm),
	scenario('covered', 'Bethany covering for Priya', camille, clientRecord, onCallStates.covered),
	scenario('doula', 'Nobody tonight, as a Doula (Priya)', { ...camille, hasDoulaFees: false, hasOffers: false, session: doulaSession }),
	scenario(
		'many',
		'Four Doulas, three gaps, a long name',
		{
			...camille,
			clientDisplayName: 'Anne-Marie Ochieng-Whitfield',
			clientName: 'Anne-Marie',
			doulas: [doula('Priya Raman'), doula('Bethany Kroll'), doula('Marisol Terrazas'), doula('Charlene Boateng')]
		},
		clientRecord,
		onCallStates.busy
	),
	scenario('before', 'Before the on-call days', far, clientRecord, onCallStates.before),
	scenario('refused', 'On call could not be read', camille, clientRecord, 'refused'),
	scenario('loading', 'On call still loading', camille, clientRecord, 'loading'),
	scenario('no-due', 'No due date yet', { ...camille, dueDate: undefined }),
	scenario('no-doula', 'No Doula yet, no phone', { ...camille, doulas: [] }, { ...clientRecord, phone: '' }),
	scenario('born', 'After the birth', { ...camille, birthOutcome: 'live_birth', pregnancyEndedOn: dayFromToday(-9), dueDate: dayFromToday(-6) })
];
