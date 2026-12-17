import { describe, expect, it, vi } from 'vitest';
import type { ClientListItem } from '#lib/client.js';
import { careChoices, namesOf } from './careChoice.js';

const NOW = new Date('2026-12-16T15:00:00Z');

function client(name: string, openEngagements: ClientListItem['openEngagements']): ClientListItem {
	return { clientId: name, name, email: '', hasWork: true, careGroup: 'ongoing', openEngagements };
}

describe('careChoices', () => {
	it('gives one row to a Client with one piece of care', () => {
		const rows = careChoices([client('Quinn Dunmore', [{ engagementId: 'e1', kind: 'birth', engagementStatus: 'active', dueDate: '2027-01-04' }])], 'America/New_York', NOW);
		expect(rows).toEqual([{ engagementId: 'e1', clientName: 'Quinn Dunmore', line: 'Birth, due Jan 4' }]);
	});

	it('tells a birth and a postpartum of one Client apart', () => {
		const rows = careChoices(
			[
				client('Alma Sutherland', [
					{ engagementId: 'e1', kind: 'birth', engagementStatus: 'intake', dueDate: '2026-12-30' },
					{ engagementId: 'e2', kind: 'postpartum', engagementStatus: 'active' }
				])
			],
			'America/New_York',
			NOW
		);
		expect(rows.map((row) => row.line)).toEqual(['Birth, due Dec 30', 'Postpartum']);
	});

	it('says a loss ended and a birth by when it was, never a due date', () => {
		vi.useFakeTimers({ now: NOW });
		const rows = careChoices(
			[
				client('Rana Saleh', [{ engagementId: 'e1', kind: 'birth', engagementStatus: 'active', dueDate: '2027-03-16', birthOutcome: 'loss', pregnancyEndedOn: '2026-12-10' }]),
				client('Camille Boyd', [{ engagementId: 'e2', kind: 'postpartum', engagementStatus: 'active', dueDate: '2026-12-01', birthOutcome: 'live_birth', pregnancyEndedOn: '2026-12-01' }])
			],
			'America/New_York',
			NOW
		);
		expect(rows[0]!.line).toBe('Birth, ended Dec 10');
		expect(rows[1]!.line).toBe('Postpartum, 2 weeks');
		vi.useRealTimers();
	});

	it('never offers a Client with no care under way', () => {
		const rows = careChoices(
			[client('Joanna Ferreira', undefined), client('Dana Pruitt', [{ engagementId: 'e3', kind: 'birth', engagementStatus: 'completed' }])],
			'America/New_York',
			NOW
		);
		expect(rows).toEqual([]);
	});
});

describe('namesOf', () => {
	it('takes the first and last word of a name, and no last word from one name', () => {
		expect(namesOf('Anne Marie Ochieng')).toEqual({ first: 'Anne', last: 'Ochieng' });
		expect(namesOf('Madonna')).toEqual({ first: 'Madonna', last: '' });
	});
});
