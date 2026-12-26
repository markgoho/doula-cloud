import { describe, expect, it } from 'vitest';
import type { ClientListItem } from './client.js';
import { cardDoulas, careLine, careLineIcon, careRuns, feeFact, nextVisitLine, owedLine, statusOf } from './clientCard.js';

const NOW = new Date('2026-12-15T15:00:00Z');
const ZONE = 'America/New_York';

function client(overrides: Partial<ClientListItem> = {}): ClientListItem {
	return { clientId: 'c-1', name: 'Millie Boyd', email: 'm@example.test', hasWork: true, standing: 'live', emailSuppressed: false, careGroup: 'ongoing', ...overrides };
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
		expect(statusOf('gap')).toEqual({ label: 'Nobody on call', variant: 'warning', icon: 'phone-x' });
		expect(statusOf(undefined)).toBeUndefined();
	});

	it('leaves late money to the owed line, so it is said once', () => {
		expect(statusOf('overdue')).toBeUndefined();
	});
});

describe('owedLine', () => {
	const engagement = { kind: 'birth' as const, engagementStatus: 'active' as const };

	it('says what a Client owes, and nothing where nothing is owed or the reader is not told', () => {
		expect(owedLine(client({ owedCents: 75_000, oldestOverdueDays: 0 }))).toEqual({ label: '$750 owed', isLate: false });
		expect(owedLine(client({ owedCents: 75_000 }))).toEqual({ label: '$750 owed', isLate: false });
		expect(owedLine(client({ owedCents: 0 }))).toBeUndefined();
		expect(owedLine(client())).toBeUndefined();
	});

	it.each(['gap', 'no-doula', 'reply', 'request', 'overdue', 'unsigned', undefined] as const)('says late money is late when %s comes first (#4523)', (attention) => {
		expect(owedLine(client({ attention, owedCents: 50_000, overdueCents: 50_000, oldestOverdueDays: 12 }))).toEqual({ label: '$500, 12 days overdue', isLate: true });
	});

	it('says the late amount alone beside the days, never money not yet due (#4600)', () => {
		expect(owedLine(client({ owedCents: 145_000, overdueCents: 125_000, oldestOverdueDays: 34 }))).toEqual({ label: '$1,250, 34 days overdue', isLate: true });
	});

	it('says all that is late and the oldest days, not one Invoice (#4523)', () => {
		const late = client({
			attention: 'overdue',
			owedCents: 150_050,
			overdueCents: 150_050,
			oldestOverdueDays: 62,
			openEngagements: [
				{ ...engagement, engagementId: 'a', invoiceAmountCents: 50_000, daysOverdue: 3 },
				{ ...engagement, engagementId: 'b', invoiceAmountCents: 100_050, daysOverdue: 62 }
			]
		});

		expect(owedLine(late)).toEqual({ label: '$1,500.50, 62 days overdue', isLate: true });
		expect(owedLine(client({ owedCents: 100_000, overdueCents: 100_000, oldestOverdueDays: 1 }))).toEqual({ label: '$1,000, 1 day overdue', isLate: true });
	});
});

describe('feeFact', () => {
	const line = { engagementId: 'e', kind: 'birth' as const, engagementStatus: 'active' as const, dueDate: '2026-12-29' };

	it('names a contractor’s own fee, taken from the birth that leads the card (#3760)', () => {
		const withFee = client({ openEngagements: [{ ...line, kind: 'postpartum', feeCents: 30_000 }, { ...line, engagementId: 'f', feeCents: 45_000 }] });

		expect(feeFact(withFee)).toEqual({ label: 'Your fee', value: '$450.00', icon: 'coins' });
	});

	it('says nothing where the BFF sent no fee, as for every other reader', () => {
		expect(feeFact(client({ openEngagements: [line] }))).toBeUndefined();
		expect(feeFact(client())).toBeUndefined();
	});
});

describe('careLine', () => {
	it('says how far along a birth is and when it is due', () => {
		const line = careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'birth', engagementStatus: 'active', dueDate: '2026-12-29' }] }), ZONE, NOW);

		expect(line).toBe('38 weeks, due Dec 29');
	});

	it('says only the due day when the birth is further off than forty weeks', () => {
		const line = careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'birth', engagementStatus: 'active', dueDate: '2030-01-10' }] }), ZONE, NOW);

		expect(line).toBe('Due Jan 10, 2030');
	});

	it('names the kind of care for a postpartum Engagement and for one with no date', () => {
		expect(careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'postpartum', engagementStatus: 'active' }] }), ZONE, NOW)).toBe('Postpartum');
		expect(careLine(client({ openEngagements: [{ engagementId: 'e', kind: 'birth', engagementStatus: 'active' }] }), ZONE, NOW)).toBeUndefined();
	});

	it('says how long ago a live birth was, and never calls a loss postpartum', () => {
		const live = { engagementId: 'e', kind: 'postpartum' as const, engagementStatus: 'active' as const, birthOutcome: 'live_birth', pregnancyEndedOn: '2026-11-30' };
		const loss = { ...live, birthOutcome: 'loss' };

		expect(careLine(client({ openEngagements: [live] }), ZONE, NOW)).toMatch(/postpartum/);
		expect(careLine(client({ openEngagements: [loss] }), ZONE, NOW)).toBe('Pregnancy ended Nov 30');
		expect(careLineIcon(client({ openEngagements: [loss] }))).toBe('hand-heart');
		expect(careLineIcon(client({}))).toBe('baby');
	});

	it('says what a Client with no Engagement waits on', () => {
		expect(careLine(client({ pendingRequestKinds: ['birth', 'postpartum'] }), ZONE, NOW)).toBe('Birth and Postpartum request');
		expect(careLine(client({ careGroup: 'past', pendingRequestKinds: [] }), ZONE, NOW)).toBeUndefined();
		expect(careLine(client({ careGroup: 'notYet', pendingRequestKinds: undefined }), ZONE, NOW)).toBeUndefined();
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
	it('names the reader "You" and puts her first (#3760)', () => {
		const doulas = cardDoulas(
			client({ openEngagements: [{ engagementId: 'e1', kind: 'birth', engagementStatus: 'active', doulaNames: ['Maya Okonkwo', 'Lena Vasquez'], doulaIds: ['s1', 's2'] }] }),
			's2'
		);

		expect(doulas.map((doula) => [doula.id, doula.name])).toEqual([
			['s2', 'You'],
			['s1', 'Maya Okonkwo']
		]);
	});

	it('keeps every name when no reader is given', () => {
		const doulas = cardDoulas(client({ openEngagements: [{ engagementId: 'e1', kind: 'birth', engagementStatus: 'active', doulaNames: ['Lena Vasquez'], doulaIds: ['s2'] }] }));

		expect(doulas.map((doula) => doula.name)).toEqual(['Lena Vasquez']);
	});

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
