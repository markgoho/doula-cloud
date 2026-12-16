import { describe, expect, it } from 'vitest';
import type { ClientListItem } from './client.js';
import { cardDoulas, careLine, careRuns, nextVisitLine, statusOf } from './clientCard.js';

const NOW = new Date('2026-12-15T15:00:00Z');
const ZONE = 'America/New_York';

function client(overrides: Partial<ClientListItem> = {}): ClientListItem {
	return { clientId: 'c-1', name: 'Millie Boyd', email: 'm@example.test', hasWork: true, careGroup: 'ongoing', ...overrides } as ClientListItem;
}

describe('careRuns', () => {
	it('makes one run for each stretch of Clients who share a group', () => {
		const runs = careRuns([client({ clientId: 'a', careGroup: 'onCall' }), client({ clientId: 'b', careGroup: 'onCall' }), client({ clientId: 'c', careGroup: 'past' })]);

		expect(runs.map((run) => [run.heading, run.clients.length])).toEqual([
			['On call now', 2],
			['Past', 1]
		]);
	});
});

describe('statusOf', () => {
	it('words each attention and says nothing without one', () => {
		expect(statusOf('gap')).toEqual({ label: 'Gap', variant: 'warning' });
		expect(statusOf('overdue')?.variant).toBe('error');
		expect(statusOf(undefined)).toBeUndefined();
	});
});

describe('careLine', () => {
	it('says how far along a birth is and when it is due', () => {
		const line = careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'birth', engagementStatus: 'active', dueDate: '2026-12-29' }] }), ZONE, NOW);

		expect(line).toBe('38 weeks, due Dec 29, 2026');
	});

	it('says only the due day when the birth is further off than forty weeks', () => {
		const line = careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'birth', engagementStatus: 'active', dueDate: '2030-01-10' }] }), ZONE, NOW);

		expect(line).toBe('Due Jan 10, 2030');
	});

	it('names the kind of care for a postpartum Engagement and for one with no date', () => {
		expect(careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'postpartum', engagementStatus: 'active' }] }), ZONE, NOW)).toBe('Postpartum');
		expect(careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'birth', engagementStatus: 'active' }] }), ZONE, NOW)).toBe('In care');
	});

	it('says how long ago a live birth was, and never calls a loss postpartum', () => {
		const live = { engagementId: 'e', kind: 'postpartum', engagementStatus: 'active', birthOutcome: 'live_birth', pregnancyEndedOn: '2026-11-30' };
		const loss = { ...live, birthOutcome: 'loss' };

		expect(careLine(client({ openEngagements: [live] }), ZONE, NOW)).toMatch(/postpartum/);
		expect(careLine(client({ openEngagements: [loss] }), ZONE, NOW)).toBe('Ended Nov 30, 2026');
	});

	it('says what a Client with no Engagement waits on', () => {
		expect(careLine(client({ pendingRequestKinds: ['birth', 'postpartum'] }), ZONE, NOW)).toBe('Birth and Postpartum request');
		expect(careLine(client({ careGroup: 'past', pendingRequestKinds: [] }), ZONE, NOW)).toBe('Care ended');
		expect(careLine(client({ careGroup: 'notYet', pendingRequestKinds: undefined }), ZONE, NOW)).toBe('Not yet in care');
		expect(careLine(client({ careGroup: 'past', pendingRequestKinds: ['postpartum'] }), ZONE, NOW)).toBe('Postpartum request');
	});
});

describe('nextVisitLine', () => {
	it('words the next Visit and says nothing when none is booked', () => {
		expect(nextVisitLine(client({ nextVisitAt: '2026-12-16T14:00:00Z' }), ZONE, NOW)).toBe('Tomorrow, 9:00am');
		expect(nextVisitLine(client(), ZONE, NOW)).toBeUndefined();
	});
});

describe('cardDoulas', () => {
	it('lists each Doula once across Engagements, by id, with first and last names', () => {
		const doulas = cardDoulas(
			client({
				openEngagements: [
					{ engagementId: 'e1', kind: 'birth', engagementStatus: 'active', doulaNames: ['Maya Okonkwo', 'Prince'], doulaIds: ['s1', 's2'] },
					{ engagementId: 'e2', kind: 'postpartum', engagementStatus: 'active', doulaNames: ['Maya Okonkwo', 'Joss Ng'], doulaIds: ['s1', 's3'] }
				]
			})
		);

		expect(doulas.map((doula) => [doula.name, doula.firstName, doula.lastName])).toEqual([
			['Maya Okonkwo', 'Maya', 'Okonkwo'],
			['Prince', 'Prince', ''],
			['Joss Ng', 'Joss', 'Ng']
		]);
	});

	it('is empty for a Client with no Engagement or no Doula', () => {
		expect(cardDoulas(client())).toEqual([]);
		expect(cardDoulas(client({ openEngagements: [{ engagementId: 'e', kind: 'birth', engagementStatus: 'active' }] }))).toEqual([]);
	});
});
