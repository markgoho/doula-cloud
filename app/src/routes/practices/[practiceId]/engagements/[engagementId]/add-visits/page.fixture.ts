import { jsonResponse } from '#lib/testResponse.js';
import { dropSeveralVisits, holdSeveralVisits, listVisits, type SeveralVisitsAnswers, type SeveralVisitsDraft } from '#lib/severalVisits.js';
import type { VisitAssignee } from '#lib/staff.js';
import { practiceSession, bindPage, type RouteFixture, type RouteVariant } from '../../../../../routeFixture.js';
import { engagementSummary } from '../engagementSummary.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

export const engagement: typeof engagementSummary = {
	...engagementSummary,
	clientName: 'Wilhelmina-Josephine',
	clientDisplayName: 'Wilhelmina-Josephine Featherstonehaugh-Ravenscroft',
	kind: 'postpartum',
	doulas: [{ staffId: 'staff-priya', name: 'Priya Raman', openVisits: 0 }]
};

export const PRIYA = 'staff-priya';
export const LONG_NAME = 'staff-long';
export const LENA = 'staff-lena';

export const assignees: VisitAssignee[] = [
	{ staffId: PRIYA, name: 'Priya Raman', employmentType: 'employee', nameable: true },
	{ staffId: LONG_NAME, name: 'Anastasia-Konstantinovna Wojciechowska-Featherstonehaugh', employmentType: 'employee', nameable: true },
	{ staffId: LENA, name: 'Lena Vasquez', employmentType: 'contractor', nameable: false, reason: 'contractor_without_accepted_offer' }
];

export const answers: SeveralVisitsAnswers = {
	weekdays: ['Monday', 'Wednesday', 'Friday'],
	time: '21:00',
	endTime: '06:00',
	firstDay: '2099-01-05',
	lastDay: '2099-02-13',
	doulas: { Monday: PRIYA, Wednesday: LONG_NAME, Friday: PRIYA }
};

export const draft: SeveralVisitsDraft = { engagementId: 'engagement-1', answers, assignees, visits: listVisits(answers, '') };

export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The several Visits screen, as a Doula',
	pageData: practiceSession(['doula']),
	respond: () => jsonResponse({ code: 'FORBIDDEN', message: 'No.' }, 403)
};

export const erased: RouteVariant<RouteParameters> = {
	name: 'The several Visits screen, for an erased Client',
	component: bindPage(Page, { data: { ...engagement, clientStanding: 'erased' } })
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The several Visits screen',
	params: { practiceId: 'practice-1', engagementId: 'engagement-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/add-visits',
	component: bindPage(Page, { data: engagement }),
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse({ items: assignees }),
	readyText: 'Add several Visits',
	beforeMount: () => {
		dropSeveralVisits();
		holdSeveralVisits(draft);
	},
	variants: [asDoula, erased]
};
