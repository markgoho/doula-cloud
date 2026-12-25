import type { UnsentWrite } from '#lib/unsentWrites.svelte.js';
import { practiceSession, bindPage, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './NotSentScreen.svelte';

const care = { practiceId: 'practice-1', engagementId: 'eng-1' };
const longText = 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake';
const visit = (id: string, kind: UnsentWrite['kind'], body: Record<string, unknown>): UnsentWrite => ({
	...care,
	id: `write:${id}`,
	kind,
	visitId: 'visit-1',
	path: `/api/practices/practice-1/engagements/eng-1/visits/visit-1/${kind}`,
	method: kind === 'type' ? 'PUT' : 'PATCH',
	body: JSON.stringify(body),
	at: '2026-11-14T14:14:00Z'
});

export const writes: UnsentWrite[] = [
	{ ...visit('1', 'visit', { scheduledAt: '2026-11-20T15:00:00Z', scheduledEndAt: '2026-11-20T17:00:00Z' }), visitId: 'unsent-1' },
	{ ...care, id: 'write:2', kind: 'message', path: '/api/practices/practice-1/engagements/eng-1/messages', method: 'POST', body: JSON.stringify({ body: `Bring your bag to ${longText}` }), at: '2026-11-14T14:14:00Z' },
	{ ...visit('3', 'notes', { notes: `Slept well. ${longText}`, was: {} }), problem: { kind: 'changed', now: { notes: `Woke at 3am. ${longText}` } } },
	{
		...visit('4', 'schedule', { scheduledAt: '2026-11-21T15:00:00Z' }),
		problem: { kind: 'refused', words: 'You already have a Visit then', canAllow: true }
	},
	{ ...visit('5', 'timing', { startedAt: '2026-11-13T15:00:00Z' }), problem: { kind: 'refused', words: 'This Visit was removed', canAllow: false } },
	{ ...visit('6', 'timing', { durationMinutes: 90 }), problem: { kind: 'maybe' } },
	{ ...visit('7', 'type', { type: 'birth' }), problem: { kind: 'changed', now: { type: 'postpartum' } } },
	{ ...visit('8', 'place', { place: 'hospital_not_admitted' }), problem: { kind: 'changed', now: {} } }
];

const properties = {
	writes,
	clientNames: new Map([['eng-1', 'Anne-Marie Ochieng-Whitfield']]),
	visitDays: new Map([['visit-1', 'Fri Nov 13, 10:00am']]),
	onSend: () => Promise.resolve(true),
	onDelete: () => Promise.resolve()
};

export const nothing: RouteVariant<RouteParameters> = { name: 'Not sent yet, with everything sent', component: bindPage(Page, { ...properties, writes: [] }) };

export const fixture: RouteFixture<RouteParameters> = {
	name: 'What is not sent yet',
	params: { practiceId: 'practice-1' },
	pageData: practiceSession(['doula']),
	url: 'https://example.test/practices/practice-1/not-sent',
	component: bindPage(Page, properties),
	variants: [nothing],
	readyText: 'Not sent yet'
};
