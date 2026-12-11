/*
 * The Consultation Requests inbox, as the continuum check sees it (#3177).
 *
 * `name` and `email` are the table's two free-text columns, and a stranger
 * wrote both: the first row carries the longest a name and an address can
 * be (100 and 254 characters, unbroken), the second a short pair.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ConsultationRequestItem } from '#lib/consultationRequest.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import { nth, TYPICAL_CLIENTS } from '../../../typicalPilot.js';
import Page from './+page.svelte';

export const longName = 'Wolfeschlegelsteinhausenbergerdorff'.repeat(3).slice(0, 100);
export const longEmail = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}`;

export const requests: ConsultationRequestItem[] = [
	{
		requestId: 'consultation-1',
		name: longName,
		email: longEmail,
		receivedAt: '2026-12-01T10:00:00Z',
		deleteOn: '2027-03-01T10:00:00Z'
	},
	{
		requestId: 'consultation-2',
		name: 'Dana Whitfield',
		email: 'dana@example.com',
		receivedAt: '2026-12-02T10:00:00Z',
		deleteOn: '2027-03-02T10:00:00Z'
	}
];

const typicalRequests: ConsultationRequestItem[] = [4, 5, 6].map((index) => {
	const person = nth(TYPICAL_CLIENTS, index);
	return {
		requestId: `consultation-${index}`,
		name: person.name,
		email: `person${index}@example.com`,
		receivedAt: `2026-12-0${index}T15:00:00Z`,
		deleteOn: `2027-03-0${index}T15:00:00Z`
	};
});

export const typical: RouteVariant = {
	name: 'The Consultation Requests inbox, with typical pilot data',
	typical: true,
	respond: () => jsonResponse({ items: typicalRequests, hasMore: false })
};

export const fixture: RouteFixture = {
	name: 'The Consultation Requests inbox',
	variants: [typical],
	component: Page,
	params: { practiceId: 'practice-1' },
	pageData: practiceSession(['owner']),
	url: 'https://example.test/practices/practice-1/consultation-requests',
	respond: () => jsonResponse({ items: requests, hasMore: false }),
	readyText: 'Consultation requests'
};
