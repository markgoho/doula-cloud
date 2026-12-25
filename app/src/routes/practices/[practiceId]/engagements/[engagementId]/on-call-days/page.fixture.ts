import { jsonResponse } from '#lib/testResponse.js';
import type { OncallEngagementDoula, OncallEngagementOnCall } from '#lib/bff.generated.js';
import { addDays } from '#lib/dayRange.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../../routeFixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

export const engagement = {
	engagementId: 'engagement-1',
	clientId: 'client-1',
	clientName: 'Wilhelmina-Josephine',
	clientDisplayName: 'Wilhelmina-Josephine Featherstonehaugh-Ravenscroft',
	kind: 'birth',
	dueDate: '2099-10-30',
	clientStanding: 'live',
	clientHasEmail: true,
	clientHasPhone: false,
	clientEmailSuppressed: false,
	clientPortalInviteStatus: 'accepted',
	clientsCanPay: true
} satisfies Partial<EngagementSummary>;

export const WINDOW = { start: '2099-10-09', end: '2099-11-12' };

const everyOther = (from: string, last: string) => {
	const days: string[] = [];
	for (let day = from; day <= last; day = addDays(day, 2)) days.push(day);
	return days;
};

function doulaOn(staffId: string, name: string, days: readonly string[]): OncallEngagementDoula {
	return {
		staffId,
		name,
		stretches: days.map((day) => ({ from: day, to: day })),
		onCall: days.map((day) => ({ start: day, end: day })),
		otherBirthsTonight: 0
	};
}

export const persephone = doulaOn('staff-1', 'Persephone Vandermeulen-Achterberg, CD(DONA)', everyOther('2099-10-09', '2099-11-12'));
export const bo = doulaOn('staff-2', 'Bo Ng', ['2099-09-30', ...everyOther('2099-10-10', '2099-11-09')]);
export const wholeWindow = (staffId: string, name: string): OncallEngagementDoula => ({ staffId, name, stretches: [], onCall: [WINDOW], otherBirthsTonight: 0 });

const rule = { startRule: 'gestational_week', startWeek: 37, graceDays: 14 } as const;

export const onCall: OncallEngagementOnCall = {
	window: WINDOW,
	rule: { ...rule, overridden: false, practice: rule },
	doulas: [persephone, bo],
	gaps: []
};

export const answering = (panel: OncallEngagementOnCall) => (path: string): Response => {
	if (path.endsWith('/on-call')) return jsonResponse(panel);
	if (path.endsWith('/on-call-days')) return jsonResponse({ doulas: [] });
	throw new Error(`on-call days fixture: unmatched fetch path ${path}`);
};

export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The on-call days screen, as a Doula',
	pageData: practiceSession(['doula'])
};

export const withThree: RouteVariant<RouteParameters> = {
	name: 'The on-call days screen, with three Doulas on call for all of it',
	respond: answering({
		...onCall,
		doulas: [wholeWindow('staff-1', persephone.name), wholeWindow('staff-2', 'Bo Ng'), wholeWindow('staff-3', 'Jordan Reyes')]
	})
};

export const withOne: RouteVariant<RouteParameters> = {
	name: 'The on-call days screen, with one Doula',
	respond: answering({ ...onCall, doulas: [{ ...persephone, stretches: [{ to: '2099-10-20' }], onCall: [{ start: WINDOW.start, end: '2099-10-20' }] }] })
};

export const noWindow: RouteVariant<RouteParameters> = {
	name: 'The on-call days screen, before a due date',
	respond: answering({ ...onCall, window: undefined, noWindowReason: 'no_due_date' })
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The on-call days screen',
	component: Page,
	params: { practiceId: 'practice-1', engagementId: 'engagement-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/on-call-days',
	props: { data: engagement },
	pageData: practiceSession(['owner']),
	respond: answering(onCall),
	readyText: 'Change days',
	variants: [asDoula, withThree, withOne, noWindow]
};
