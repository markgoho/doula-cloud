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

function onCallFor(detail: Record<string, unknown>) {
	const doulas = detail.doulas as { staffId: string; name: string }[];
	return {
		...onCallPanel,
		window: { start: onCallFrom, end: dayFromToday(34) },
		doulas: doulas.map((each) => ({ ...each, onCallFrom, onCallTo: dayFromToday(34) })),
		gaps: [],
		tonight: { holders: [], isNobody: true }
	};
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
}

function scenario(key: string, name: string, detail: Record<string, unknown>, client: Record<string, unknown> = clientRecord): Scenario {
	const served = { ...detail, session: undefined };
	return {
		key,
		name,
		fixture: {
			...fixture,
			...typical,
			name,
			props: { data: detail },
			respond: (path: string) => {
				if (/\/engagements\/engagement-1$/.test(path)) return jsonResponse(served);
				if (/\/clients\/client-1$/.test(path)) return jsonResponse(client);
				if (path.endsWith('/on-call')) return jsonResponse(onCallFor(detail));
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

export const scenarios: Scenario[] = [
	scenario('owner', 'Camille, as an Owner', camille),
	scenario('doula', 'Camille, as a Doula (Priya)', { ...camille, hasDoulaFees: false, hasOffers: false, session: doulaSession }),
	scenario('many', 'Four Doulas, a long name', {
		...camille,
		clientDisplayName: 'Anne-Marie Ochieng-Whitfield',
		clientName: 'Anne-Marie',
		doulas: [doula('Priya Raman'), doula('Bethany Kroll'), doula('Marisol Terrazas'), doula('Charlene Boateng')]
	}),
	scenario('no-due', 'No due date yet', { ...camille, dueDate: undefined }),
	scenario('no-doula', 'No Doula yet, no phone', { ...camille, doulas: [] }, { ...clientRecord, phone: '' }),
	scenario('born', 'After the birth', { ...camille, birthOutcome: 'live_birth', pregnancyEndedOn: dayFromToday(-9), dueDate: dayFromToday(-6) })
];
