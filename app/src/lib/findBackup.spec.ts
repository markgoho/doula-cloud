import { defined } from '#testing/defined.js';
import { describe, expect, it, vi } from 'vitest';
import type { Fetcher } from '#lib/fetcher.js';
import type { BarSegment } from '#lib/onCallBar.js';
import { backupBirths, sendBackupOffers, type BackupBirth } from './findBackup.js';

const segment = (kind: BarSegment['kind'], start: string, end: string): BarSegment =>
	kind === 'doula'
		? { kind, start, end, holders: [{ staffId: 'maya', name: 'Maya Okonkwo' }], gapIds: [] }
		: { kind, start, end, holders: [], gapIds: [] };

describe('backupBirths', () => {
	const births = [
		{ engagementId: 'a', clientName: 'Millie Boyd', dueDate: '2027-01-04', segments: [segment('doula', '2026-12-15', '2027-01-09'), segment('away', '2027-01-10', '2027-01-11')] },
		{ engagementId: 'b', clientName: 'Tessa Moreau', dueDate: '2027-01-29', segments: [segment('away', '2027-01-10', '2027-01-10')] },
		{ engagementId: 'c', clientName: 'Casey Estrada', dueDate: '2026-12-16', segments: [segment('doula', '2026-12-15', '2026-12-30')] },
		{ engagementId: 'd', clientName: 'Away On Another Day', dueDate: '2027-02-01', segments: [segment('away', '2027-01-20', '2027-01-21')] },
		{ engagementId: 'e', clientName: 'No Due Date', segments: [segment('away', '2027-01-10', '2027-01-11')] },
		{
			engagementId: 'f',
			clientName: 'Away Twice',
			dueDate: '2027-02-10',
			segments: [segment('away', '2027-01-10', '2027-01-10'), segment('doula', '2027-01-10', '2027-01-10'), segment('away', '2027-01-11', '2027-01-11')]
		}
	];

	it('lists each birth with a day away that touches the days pressed, with its own days away', () => {
		expect(backupBirths(births, { start: '2027-01-10', end: '2027-01-11' })).toEqual([
			{ engagementId: 'a', clientName: 'Millie Boyd', dueDate: '2027-01-04', start: '2027-01-10', end: '2027-01-11' },
			{ engagementId: 'b', clientName: 'Tessa Moreau', dueDate: '2027-01-29', start: '2027-01-10', end: '2027-01-10' },
			{ engagementId: 'f', clientName: 'Away Twice', dueDate: '2027-02-10', start: '2027-01-10', end: '2027-01-11' }
		]);
	});

	it('lists nothing where no day away touches the days', () => {
		expect(backupBirths(births, { start: '2026-12-20', end: '2026-12-21' })).toEqual([]);
	});
});

const birth = (engagementId: string, clientName: string): BackupBirth => ({
	engagementId,
	clientName,
	dueDate: '2027-01-04',
	start: '2027-01-10',
	end: '2027-01-11'
});

describe('sendBackupOffers', () => {
	it('sends one Offer for each birth, to the address, with the days it covers', async () => {
		const fetcher = vi.fn<Fetcher>(async () => Response.json({ offerId: 'o', expiresAt: 'x' }, { status: 201 }));

		const outcome = await sendBackupOffers(fetcher, 'p', [birth('a', 'Millie Boyd'), birth('b', 'Tessa Moreau')], 'lena@example.com', {
			feeCents: 50_000,
			area: 'Downtown'
		});

		expect(outcome).toEqual({ sent: ['a', 'b'], refused: [] });
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(defined(fetcher.mock.calls[0])[0]).toBe('/api/practices/p/engagements/a/offers');
		expect(JSON.parse(defined(fetcher.mock.calls[0])[1]!.body as string)).toMatchObject({
			email: 'lena@example.com',
			amountCents: 50_000,
			terms: 'Cover Jan 10 to Jan 11',
			coverFrom: '2027-01-10',
			coverTo: '2027-01-11',
			clientFirstInitial: 'M',
			clientArea: 'Downtown',
			dueDate: '2027-01-04'
		});
	});

	it('goes on after a refusal and says which were sent and which were not', async () => {
		const fetcher = vi.fn<Fetcher>(async (path) =>
			path.includes('/a/')
				? Response.json({ message: 'That address is blocked.' }, { status: 422, headers: { 'Content-Type': 'application/json' } })
				: Response.json({ offerId: 'o', expiresAt: 'x' }, { status: 201 })
		);

		const outcome = await sendBackupOffers(fetcher, 'p', [birth('a', 'Millie Boyd'), birth('b', 'Tessa Moreau')], 'x@example.com', {
			feeCents: 100,
			area: ''
		});

		expect(outcome.sent).toEqual(['b']);
		expect(outcome.refused).toHaveLength(1);
		expect(outcome.refused[0]).toMatchObject({ engagementId: 'a', clientName: 'Millie Boyd' });
		expect(outcome.refused[0]?.message).not.toBe('');
	});
});
