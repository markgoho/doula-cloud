/*
 * One waiting Consultation Request, as the continuum check sees it
 * (#3177): the widest a stranger's text can be -- a 100-character name, a
 * 254-character email and a 1,000-character message with line breaks.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ConsultationRequestDetail } from '#lib/consultationRequest.js';
import { practiceSession, type RouteFixture } from '../../../../routeFixture.js';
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

export const fixture: RouteFixture = {
	name: 'A waiting Consultation Request',
	component: Page,
	params: { practiceId: 'practice-1', requestId: 'consultation-1' },
	pageData: practiceSession(['owner']),
	url: 'https://example.test/practices/practice-1/consultation-requests/consultation-1',
	respond: () => jsonResponse(detail),
	readyText: `Consultation request from ${longName}`
};
