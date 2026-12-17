/*
 * One waiting Consultation Request, as the continuum check sees it
 * (#3177): the widest a stranger's text can be -- a 100-character name, a
 * 254-character email and a 1,000-character message with line breaks.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ConsultationRequestDetail } from '#lib/consultationRequest.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import { longEmail, longName } from '../page.fixture.js';
import Page from './+page.svelte';

export const detail: ConsultationRequestDetail = {
	requestId: 'consultation-1',
	state: 'waiting',
	name: longName,
	email: longEmail,
	phone: '585-555-0147',
	message: `${'We are expecting in March and would like to talk. '.repeat(10)}\n\n${'x'.repeat(480)}`.slice(0, 1000),
	receivedAt: '2026-12-01T10:00:00Z',
	deleteOn: '2027-03-01T10:00:00Z'
};

const decided = { requestId: detail.requestId, receivedAt: detail.receivedAt, decidedAt: '2026-12-03T15:00:00Z', decidedByName: longName };

/*
 * The other shapes the page draws: a waiting request with no phone and no
 * message, one added as a Client, which keeps only the message, and one
 * dismissed, which keeps nothing.
 */
export const bare: RouteVariant = {
	name: 'A waiting Consultation Request with no phone and no message',
	respond: () => jsonResponse({ ...detail, phone: undefined, message: undefined })
};

export const replied: RouteVariant = {
	name: 'A waiting Consultation Request somebody has replied to',
	respond: () => jsonResponse({ ...detail, repliedAt: '2026-12-03T15:00:00Z', repliedByName: longName })
};

export const added: RouteVariant = {
	name: 'A Consultation Request added as a Client',
	respond: () => jsonResponse({ ...decided, state: 'added', message: detail.message, clientId: 'client-9', clientName: longName })
};

export const dismissed: RouteVariant = {
	name: 'A dismissed Consultation Request',
	respond: () => jsonResponse({ ...decided, state: 'dismissed', dismissalReason: 'asked_to_be_deleted' }),
	readyText: 'Consultation request'
};

export const fixture: RouteFixture = {
	name: 'A waiting Consultation Request',
	variants: [bare, replied, added, dismissed],
	component: Page,
	params: { practiceId: 'practice-1', requestId: 'consultation-1' },
	pageData: practiceSession(['owner']),
	url: 'https://example.test/practices/practice-1/consultation-requests/consultation-1',
	respond: () => jsonResponse(detail),
	readyText: longName
};
