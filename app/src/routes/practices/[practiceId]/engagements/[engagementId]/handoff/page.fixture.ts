import type { HandoffListResponse, Message, MessageListResponse, OncallEngagementOnCall, Visit, VisitListResponse } from '#lib/bff.generated.js';
import type { Instance } from '#lib/planInstance.js';
import { jsonResponse } from '#lib/testResponse.js';
import { practiceSession, bindPage, type RouteFixture } from '../../../../../routeFixture.js';
import { instance } from '../birth-plan/page.fixture.js';
import { engagementSummary } from '../engagementSummary.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './HandoffScreen.svelte';
import type { Properties } from './HandoffScreen.types.js';

const LONG_LINK = 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake';
const priya = { staffId: 'staff-2', name: 'Persephone Abernathy-Castellanos' };
const lena = { staffId: 'staff-3', name: 'Lena Vasquez' };

export const engagement: Properties['data'] = {
	...engagementSummary,
	...practiceSession(['doula']),
	statusMoves: [],
	clientPortalInviteStatus: undefined,
	clientsCanPay: false,
	hasCarePlan: true,
	hasBirthPlan: true,
	hasContract: true,
	hasVisits: true,
	hasMessages: true
};

export const onCall: OncallEngagementOnCall = {
	window: { start: '2027-02-08', end: '2027-03-15' },
	rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false, practice: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 } },
	doulas: [
		{ ...priya, stretches: [], onCall: [{ start: '2027-02-08', end: '2027-02-28' }], otherBirthsTonight: 0 },
		{ ...lena, stretches: [], onCall: [{ start: '2027-03-01', end: '2027-03-15' }], otherBirthsTonight: 0 }
	],
	gaps: [
		{
			id: 'gap-1',
			engagementId: 'engagement-1',
			staffId: priya.staffId,
			staffName: priya.name,
			startsAt: '2027-02-20T14:00:00Z',
			endsAt: '2027-02-21T14:00:00Z',
			coveringStaffId: lena.staffId,
			coveringStaffName: lena.name
		}
	],
	tonight: { holders: [priya], isNobody: false }
};

const visit = {
	createdAt: '2027-01-01T15:00:00Z',
	staffId: priya.staffId,
	staffName: priya.name,
	type: 'prenatal',
	isOffEngagement: false
} as const;

export const nextVisit: Visit = { ...visit, visitId: 'visit-2', scheduledAt: '2027-02-18T20:00:00Z' };
export const lastVisit: Visit = {
	...visit,
	visitId: 'visit-1',
	scheduledAt: '2027-02-04T20:00:00Z',
	notes: `Walked the way to the hospital entrance.\nParking: ${LONG_LINK}`
};

export const visits: VisitListResponse = { upcoming: [nextVisit], items: [lastVisit], hasMore: false, next: nextVisit, last: lastVisit };

export const message = (id: number, from: Message['senderType'], body = `Message ${id}`): Message => ({
	messageId: `message-${id}`,
	senderType: from,
	senderId: from === 'client' ? 'client-1' : priya.staffId,
	senderName: from === 'client' ? 'Anne-Marie' : priya.name,
	body,
	createdAt: `2027-02-10T0${id}:00:00Z`
});

export const messages: MessageListResponse = {
	items: [
		{ ...message(3, 'client', ''), attachmentContentType: 'application/pdf', attachmentFilename: 'hospital-registration-and-insurance-forms-signed-2027-02-10.pdf' },
		message(2, 'client', LONG_LINK),
		message(1, 'staff')
	],
	hasMore: false
};

export const notes: HandoffListResponse = {
	items: [
		{ id: 'note-2', body: `Room 4, second floor.\n${LONG_LINK}`, authorId: priya.staffId, authorName: priya.name, createdAt: '2027-02-10T08:00:00Z' },
		{ id: 'note-1', body: 'Waters broke at 11pm, clear.', authorId: lena.staffId, authorName: lena.name, createdAt: '2027-02-10T04:15:00Z' }
	],
	hasMore: false
};

const carePlan: Instance = { ...instance, planType: 'care_plan' };

export const answers: Record<string, unknown> = {
	'/handoff-notes': notes,
	'/on-call': onCall,
	'/visits': visits,
	'/messages': messages,
	'/plans/birth_plan': instance,
	'/plans/care_plan': carePlan,
	'/clients/client-1': { clientId: 'client-1', phone: '+15855550142', resolvedFields: [
		{ fieldId: 'home', type: 'section_header', label: 'At home', order: 1 },
		{ fieldId: 'allergies', type: 'short_text', label: 'Allergies and pets at home', order: 2, value: 'Penicillin and latex. Two cats.' },
		{ fieldId: 'stairs', type: 'checkbox', label: 'Stairs', order: 3 }
	] }
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The handoff view of an Engagement',
	params: { practiceId: 'practice-1', engagementId: 'engagement-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/handoff',
	component: bindPage(Page, { data: engagement }),
	respond: (path) => {
		const answer = Object.entries(answers).find(([end]) => path.split('?', 1)[0]!.endsWith(end));
		if (answer) return jsonResponse(answer[1]);
		throw new Error(`handoff fixture: unmatched fetch path ${path}`);
	},
	readyText: `Handoff for ${engagement.clientDisplayName}`
};
