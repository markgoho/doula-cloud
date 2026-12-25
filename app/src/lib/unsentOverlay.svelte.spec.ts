import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Message, Visit } from './bff.generated.js';
import { messagesWithUnsent, visitsWithUnsent } from './unsentOverlay.js';
import { forgetUnsentWrites, unsentState, type UnsentKind, type UnsentWrite } from './unsentWrites.svelte.js';

// eslint-disable-next-line unicorn/no-null -- a cleared field on the wire (#3472)
const CLEARED_START = { startedAt: null };
// eslint-disable-next-line unicorn/no-null -- the same
const CLEARED_LENGTH = { durationMinutes: null };
const NOW = new Date('2027-01-05T12:00:00Z');
const visitOf = (visitId: string, scheduledAt?: string): Visit => ({
	visitId,
	staffId: 'staff-2',
	staffName: 'Sasha Bell',
	createdAt: '2027-01-01T00:00:00Z',
	scheduledAt,
	type: 'prenatal',
	isOffEngagement: false
});
const coming = visitOf('coming', '2027-01-06T12:00:00Z');
const undated = visitOf('undated');
const past = visitOf('past', '2027-01-02T12:00:00Z');
const runs = { upcoming: [coming, undated], earlier: [past] };

const last = { number: 0 };
function written(kind: UnsentKind, body: object, more: Partial<UnsentWrite> = {}): UnsentWrite {
	last.number += 1;
	return {
		id: `write:${last.number}-u`,
		kind,
		practiceId: 'p-1',
		engagementId: 'e-1',
		visitId: 'coming',
		path: '',
		method: 'PATCH',
		body: JSON.stringify(body),
		at: '2027-01-05T11:00:00Z',
		...more
	};
}

const shown = (...writes: UnsentWrite[]) => {
	unsentState.writes = writes;
	return visitsWithUnsent('e-1', runs, NOW);
};
const markWith = (...writes: UnsentWrite[]) => shown(...writes).upcoming[0]?.unsent;
const sentAs = (visitId: string) => written('visit', {}, { visitId: 'unsent-1', sent: { turn: 1, answer: { visitId } } });
const ids = (visits: Visit[]) => visits.map(({ visitId }) => visitId);

beforeEach(() => {
	forgetUnsentWrites();
	unsentState.writer = { staffId: 'staff-1', name: 'Priya Raman' };
});
afterEach(forgetUnsentWrites);

describe('visitsWithUnsent', () => {
	it('is the service’s own list where nothing waits for this care', () => {
		const list = shown(written('notes', { notes: 'x' }, { engagementId: 'e-2' }), written('message', { body: 'x' }));
		expect(list).toEqual(runs);
	});

	it.each([
		['notes', { notes: 'Slept well' }, { notes: 'Slept well' }],
		['timing', { startedAt: '2027-01-06T12:05:00Z' }, { startedAt: '2027-01-06T12:05:00Z' }],
		['timing', CLEARED_START, { startedAt: undefined }],
		['timing', { durationMinutes: 45 }, { durationMinutes: 45 }],
		['timing', CLEARED_LENGTH, { durationMinutes: undefined }],
		['type', { type: 'birth' }, { type: 'birth' }],
		['place', { place: 'home' }, { place: 'home' }]
	] as const)('lays %s %j over the Visit', (kind, body, fields) => {
		expect(shown(written(kind, body)).upcoming[0]).toEqual({ ...coming, ...fields, unsent: 'waiting' });
	});

	it('marks one to settle over one that waits, and one that is sent not at all', () => {
		const problem = { kind: 'maybe' } as const;
		const sent = { sent: { turn: 1, answer: {} } };
		expect(markWith(written('notes', {}, { problem }), written('type', { type: 'birth' }))).toBe('unsettled');
		expect(markWith(written('notes', {}), written('type', {}, { problem }))).toBe('unsettled');
		expect(markWith(written('notes', {}, sent))).toBeUndefined();
		expect(markWith(written('notes', {}), written('type', {}, sent))).toBe('waiting');
	});

	it('moves a Visit between those to come and those before now', () => {
		const moved = shown(
			written('schedule', { scheduledAt: '2027-01-01T12:00:00Z' }),
			written('schedule', { scheduledAt: '2027-01-05T13:00:00Z', scheduledEndAt: '2027-01-05T14:00:00Z' }, { visitId: 'past' })
		);
		expect(ids(moved.upcoming)).toEqual(['past', 'undated']);
		expect(moved.upcoming[0]?.scheduledEndAt).toBe('2027-01-05T14:00:00Z');
		expect(ids(moved.earlier)).toEqual(['coming']);
	});

	it('puts a Visit added here in its place, with what was written of it', () => {
		const added = shown(
			written('visit', { scheduledAt: '2027-01-05T15:00:00Z' }, { visitId: 'unsent-1' }),
			written('notes', { notes: 'First one' }, { visitId: 'unsent-1' }),
			written('visit', { staffId: 'staff-2' }, { visitId: 'unsent-2' })
		);
		expect(ids(added.upcoming)).toEqual(['unsent-1', 'coming', 'undated', 'unsent-2']);
		expect(added.upcoming[0]).toMatchObject({ staffName: 'Priya Raman', notes: 'First one', unsent: 'waiting' });
		expect(added.upcoming[3]).toMatchObject({ staffId: 'staff-2', staffName: '' });
	});

	it('orders those before now with the newest first', () => {
		const added = shown(written('visit', { scheduledAt: '2027-01-03T12:00:00Z' }, { visitId: 'unsent-1' }));
		expect(ids(added.earlier)).toEqual(['unsent-1', 'past']);
	});

	it('drops the device’s own once the service’s list holds the Visit, and keeps it until then', () => {
		expect(shown(sentAs('coming'))).toEqual(runs);
		const { upcoming } = shown(sentAs('v-new'));
		expect(ids(upcoming)).toContain('v-new');
	});

	it('names nobody before it is known who is here', () => {
		unsentState.writer = undefined;
		expect(shown(written('visit', {}, { visitId: 'unsent-1' })).upcoming.at(-1)).toMatchObject({ staffId: '', staffName: '' });
	});
});

describe('messagesWithUnsent', () => {
	const read = { messageId: 'm-1', body: 'Hello' } as Message;

	it('ends the thread with what is not sent, and with what was just sent', () => {
		unsentState.writes = [
			written('message', { body: 'On my way' }, { sent: { turn: 1, answer: { messageId: 'm-2', body: 'On my way' } } }),
			written('message', { body: 'Two minutes' }),
			written('message', { body: 'For another' }, { engagementId: 'e-2' }),
			written('notes', { notes: 'x' })
		];
		expect(messagesWithUnsent('e-1', [read]).map(({ body }) => body)).toEqual(['Hello', 'On my way', 'Two minutes']);
		expect(messagesWithUnsent('e-1', [read, { ...read, messageId: 'm-2' }])).toHaveLength(3);
	});
});
