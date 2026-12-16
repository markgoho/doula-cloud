import { describe, expect, it, vi } from 'vitest';
import {
	awayWords,
	dueLine,
	NEEDS_SHOWN,
	loadNextVisits,
	loadOverdueInvoices,
	loadUnsignedContracts,
	nameOnly,
	needsFrom,
	visitRows,
	type NeedInputs
} from './overview.js';
import { jsonResponse } from './testResponse.js';

const NOW = new Date('2026-12-16T15:00:00Z');
const ZONE = 'America/New_York';

function inputs(extra: Partial<NeedInputs> = {}): NeedInputs {
	return { staffId: 'staff-1', timeZone: ZONE, now: NOW, ...extra };
}

function window(extra: Record<string, unknown> = {}) {
	return {
		engagementId: 'eng-1',
		clientName: 'Casey Estrada',
		dueDate: '2027-01-05',
		window: { start: '2026-12-10', end: '2027-01-20' },
		onCall: [],
		gaps: [],
		unstaffedDays: [],
		uncovered: true,
		tonight: { holders: [], isNobody: true },
		...extra
	};
}

function gap(id: string, engagementId: string, isCovered = false) {
	return {
		gapId: id,
		engagementId,
		clientName: id,
		startsAt: '2027-01-10T15:00:00Z',
		endsAt: '2027-01-11T20:00:00Z',
		isCovered
	};
}

function roster(windows: unknown[], unreachable: unknown[] = []) {
	return {
		windows,
		doulas: [
			{ staffId: 'staff-1', name: 'Priya Raman', births: [], unreachable, isOnCallTonight: false },
			{ staffId: 'staff-2', name: 'Other Doula', births: [], unreachable: [{ gapId: 'x', engagementId: 'z', clientName: 'Z', startsAt: '2027-01-01T05:00:00Z', endsAt: '2027-01-02T05:00:00Z', isCovered: false }], isOnCallTonight: false }
		]
	} as never;
}

describe('nameOnly', () => {
	it('splits the last word off as the family name', () => {
		expect(nameOnly('Mary Ann Smith')).toEqual({ firstName: 'Mary Ann', lastName: 'Smith' });
	});

	it('keeps a single word as the first name', () => {
		expect(nameOnly(' Cher ')).toEqual({ firstName: 'Cher', lastName: '' });
	});
});

describe('awayWords', () => {
	it('names one day', () => {
		expect(awayWords('2027-01-10T15:00:00Z', '2027-01-10T20:00:00Z', ZONE)).toBe('January 10');
	});

	it('names two neighboring days with "and"', () => {
		expect(awayWords('2027-01-10T15:00:00Z', '2027-01-11T20:00:00Z', ZONE)).toBe('January 10 and 11');
	});

	it('names a span within a month', () => {
		expect(awayWords('2027-01-10T15:00:00Z', '2027-01-14T20:00:00Z', ZONE)).toBe('January 10 to 14');
	});

	it('names a span across months', () => {
		expect(awayWords('2027-01-30T15:00:00Z', '2027-02-02T20:00:00Z', ZONE)).toBe('January 30 to February 2');
	});
});

describe('needsFrom', () => {
	it('is empty when nothing reads', () => {
		expect(needsFrom(inputs())).toEqual([]);
	});

	it('leads with the signed-in Doula\'s time away with no backup, grouped by dates', () => {
		const earlier = { ...gap('d', 'eng-d'), startsAt: '2027-01-05T15:00:00Z', endsAt: '2027-01-05T20:00:00Z' };
		const gaps = [gap('a', 'eng-away'), gap('b', 'eng-b'), gap('c', 'eng-c', true), earlier];
		const awayRoster = roster([window({ engagementId: 'eng-away' })], gaps);
		const needs = needsFrom(inputs({ roster: awayRoster }));
		expect(needs).toHaveLength(2);
		expect(needs[0]).toMatchObject({ kind: 'away', name: 'January 5' });
		expect(needs[1]).toMatchObject({ kind: 'away', name: 'January 10 and 11', status: 'Away, no backup' });
		expect((needs[1] as { gaps: unknown[] }).gaps).toHaveLength(2);
	});

	it('lists births nobody covers, tonight first, then the soonest gap', () => {
		const open = { holders: [], isNobody: false };
		const windows = [
			window({ engagementId: 'later', clientName: 'Later', tonight: open, unstaffedDays: [{ start: '2027-01-08', end: '2027-01-09' }] }),
			window({ engagementId: 'tonight', clientName: 'Tonight' }),
			window({ engagementId: 'soon', clientName: 'Soon', tonight: open, unstaffedDays: [{ start: '2026-12-20', end: '2026-12-20' }] }),
			window({ engagementId: 'unknown', clientName: 'Unknown', tonight: undefined, unstaffedDays: [] }),
			window({ engagementId: 'covered', clientName: 'Covered', uncovered: false }),
			window({ engagementId: 'nobody', clientName: 'Nobody', noDoula: true })
		];
		const noDoula = [{ id: 'o1', engagementId: 'nobody', clientName: 'Nobody', kind: 'birth' } as never];
		const needs = needsFrom(inputs({ roster: roster(windows), noDoula }));
		expect(needs.map((need) => need.name)).toEqual(['Tonight', 'Soon', 'Later', 'Unknown', 'Nobody']);
		expect(needs.map((need) => need.status)).toEqual([
			'Nobody on call tonight',
			'Nobody on call Sun Dec 20',
			'Nobody on call Fri Jan 8, 2027 to Sat Jan 9, 2027',
			'Nobody on call',
			'No Doula, birth'
		]);
	});

	it('names a birth with no Doula as such when the offers list has not read', () => {
		const noDoulaRoster = roster([window({ noDoula: true })]);
		const needs = needsFrom(inputs({ roster: noDoulaRoster }));
		expect(needs[0]).toMatchObject({ kind: 'cover', status: 'No Doula', lead: { icon: 'user-plus' } });
	});

	it('orders Messages, overdue Invoices, Offers, Requests and Contracts after the births, one of each kind before a second', () => {
		const needs = needsFrom(
			inputs({
				noDoula: [{ id: 'n2', engagementId: 'e', clientName: 'Postpartum Client', kind: 'postpartum' } as never],
				messages: [
					{ engagementId: 'm2', clientId: 'c2', clientName: 'Newer Writer', lastMessageAt: '2026-12-16T10:00:00Z', newCount: 1 },
					{ engagementId: 'm1', clientId: 'c1', clientName: 'Older Writer', lastMessageAt: '2026-12-15T10:00:00Z', newCount: 3 }
				],
				invoices: [
					{ id: 'i1', clientId: 'c1', clientName: 'Small Debt', daysOverdue: 2, amountCents: 5000 },
					{ id: 'i2', clientId: 'c2', clientName: 'Big Debt', daysOverdue: 30, amountCents: 150_000 },
					{ id: 'i3', clientId: 'c3', clientName: 'Not Due', daysOverdue: 0, amountCents: 1 }
				] as never,
				offers: [
					{ offerId: 'o1', clientFirstInitial: 'K', clientArea: 'Brighton', amountCents: 90_000 },
					{ offerId: 'o2', clientFirstInitial: 'L', clientArea: 'Pittsford' }
				] as never,
				requests: [
					{ requestId: 'r1', clientName: 'Birth Req', kind: 'birth' },
					{ requestId: 'r2', clientName: 'Pp Req', kind: 'postpartum' }
				] as never,
				consultations: [{ requestId: 'q1', name: 'Dana Lead' }] as never,
				contracts: [{ contractId: 'k1', clientId: 'c9', clientName: 'Unsigned Client' }] as never
			})
		);
		expect(needs.map((need) => `${need.kind}:${need.name}`)).toEqual([
			'noDoula:Postpartum Client',
			'messages:Older Writer',
			'messages:Newer Writer',
			'invoice:Big Debt',
			'offer:K., Brighton',
			'request:Birth Req',
			'consultation:Dana Lead',
			'contract:Unsigned Client',
			'invoice:Small Debt',
			'offer:L., Pittsford',
			'request:Pp Req'
		]);
		const byName = (name: string) => needs.find((need) => need.name === name)!;
		expect(byName('Postpartum Client').status).toBe('No Doula, postpartum');
		expect(byName('Older Writer').status).toBe('3 new messages');
		expect(byName('Newer Writer').status).toBe('1 new message');
		expect(byName('Big Debt')).toMatchObject({ status: '30 days overdue', amount: '$1,500.00', tone: 'overdue' });
		expect(byName('Small Debt').status).toBe('2 days overdue');
		expect(byName('K., Brighton').amount).toBe('$900.00');
		expect(byName('L., Pittsford').amount).toBeUndefined();
		expect(byName('Birth Req').status).toBe('Request to start, birth');
		expect(byName('Pp Req').status).toBe('Request to start, postpartum');
	});

	it('lists each Practice billing need on its own', () => {
		const needs = needsFrom(
			inputs({
				billing: {
					tasks: [
						{ id: 't1', payerName: 'Aetna', assignedTo: 'Dee' },
						{ id: 't2', payerName: 'Cigna', assignedTo: '' }
					],
					rejections: [{ id: 'j1', payerName: 'Medicaid', transactionType: '270', note: '' }],
					dates: [
						{ kind: 'revalidation', staffId: 's9', doulaName: 'Lena', payerName: 'Aetna', dueOn: '2026-12-01', daysLeft: -15 },
						{ kind: 'certification_statement', staffId: 's8', doulaName: 'Joss', payerName: 'Aetna', dueOn: '2027-01-01', daysLeft: 16 },
						{ kind: 'revalidation', staffId: 's7', doulaName: 'Fern', payerName: 'Cigna', dueOn: '2026-12-16', daysLeft: 0 },
						{ kind: 'revalidation', staffId: 's6', doulaName: 'Yolanda', payerName: 'Cigna', dueOn: '2026-12-17', daysLeft: 1 }
					]
				} as never
			})
		);
		expect(needs).toHaveLength(7);
		expect(needs.every((need) => need.kind === 'billing')).toBe(true);
		expect(needs.map((need) => need.tone)).toEqual(['neutral', 'neutral', 'attention', 'overdue', 'attention', 'attention', 'attention']);
		expect(needs[0]!.status).toBe('enrollment task, waiting on Dee');
		expect(needs[3]!.status).toContain('revalidation');
	});

	it('says what is missing from card payments', () => {
		const notSet = needsFrom(inputs({ connect: { status: 'not_connected', requirementsDue: [], isOwner: true } }));
		expect(notSet[0]).toMatchObject({ kind: 'connect', status: 'Not set up', isOwner: true });
		const due = needsFrom(inputs({ connect: { status: 'restricted', requirementsDue: ['a', 'b'], isOwner: false } }));
		expect(due[0]!.status).toBe('2 details for Stripe');
		const one = needsFrom(inputs({ connect: { status: 'restricted', requirementsDue: ['a'], isOwner: false } }));
		expect(one[0]!.status).toBe('1 detail for Stripe');
	});

	it('names expired Invitations once', () => {
		const needs = needsFrom(inputs({ expiredInvitations: 2 }));
		expect(needs[0]).toMatchObject({ kind: 'invitations', status: '2 expired' });
		expect(needsFrom(inputs({ expiredInvitations: 0 }))).toEqual([]);
	});
});

describe('visitRows', () => {
	it('keeps the first few Visits with their day and time', () => {
		const visits = [1, 2, 3].map((n) => ({
			visitId: `v${n}`,
			engagementId: `e${n}`,
			clientName: `Client ${n}`,
			staffName: 'Priya',
			scheduledAt: `2026-12-1${6 + n}T15:00:00Z`
		})) as never;
		const rows = visitRows(visits, ZONE, NOW, 2);
		expect(rows).toHaveLength(2);
		expect(rows[0]).toMatchObject({ visitId: 'v1', clientName: 'Client 1' });
		expect(rows[0]!.when).not.toContain(',');
	});
});

describe('loaders', () => {
	it('reads overdue Invoices', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [{ id: 'i1' }], hasMore: false }));
		await expect(loadOverdueInvoices(fetcher, 'p1')).resolves.toEqual([{ id: 'i1' }]);
		expect(fetcher.mock.calls[0]![0]).toContain('overdue');
	});

	it('reads Contracts that wait for a signature', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [{ contractId: 'k1' }], hasMore: false }));
		await expect(loadUnsignedContracts(fetcher, 'p1')).resolves.toEqual([{ contractId: 'k1' }]);
		expect(fetcher.mock.calls[0]![0]).toContain('view=sent');
	});

	it('reads the week of Visits', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [{ visitId: 'v1' }] }));
		await expect(loadNextVisits(fetcher, 'p1', ZONE, NOW, 'staff-1')).resolves.toEqual([{ visitId: 'v1' }]);
		expect(fetcher.mock.calls[0]![0]).toContain('from=2026-12-16');
		expect(fetcher.mock.calls[0]![0]).toContain('to=2026-12-23');
	});

	it('throws what the API said when a read is refused', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ error: 'No' }, 500));
		await expect(loadNextVisits(fetcher, 'p1', ZONE, NOW, undefined)).rejects.toThrow();
	});
});

describe('dueLine', () => {
	it('says the weeks along and the due day', () => {
		expect(dueLine('2027-01-04', ZONE, NOW)).toBe('37 weeks, due Jan 4, 2027');
	});

	it('says only the due day before week 0, and nothing with no due day', () => {
		expect(dueLine('2027-10-30', ZONE, NOW)).toBe('Due Oct 30, 2027');
		expect(dueLine(undefined, ZONE, NOW)).toBeUndefined();
		expect(dueLine('2026-03-01', ZONE, NOW)).toBe('Due Mar 1');
		expect(dueLine('2026-12-30', ZONE, NOW)).toBe('38 weeks, due Dec 30');
	});
});

describe('the cover gap a Doula could take', () => {
	const tonightGap = {
		id: 'g1',
		engagementId: 'eng-1',
		staffId: 'staff-9',
		staffName: 'Priya Raman',
		startsAt: '2026-12-16T05:00:00Z',
		endsAt: '2026-12-16T16:00:00Z'
	};

	it('names the recorded time nobody covers, and the Doula who is out of it', () => {
		const birth = window({ gaps: [tonightGap] });
		const [need] = needsFrom(inputs({ roster: roster([birth]) }));
		expect(need).toMatchObject({ kind: 'cover', hole: { start: '2026-12-16', end: '2026-12-16', gapIds: ['g1'] }, when: 'Until 11:00am' });
	});

	it('takes every uncovered time from the first start to the last end, and not a covered one', () => {
		const second = { ...tonightGap, id: 'g2', startsAt: '2026-12-16T20:00:00Z', endsAt: '2026-12-17T12:00:00Z' };
		const covered = { ...tonightGap, id: 'g3', coveringStaffName: 'Someone' };
		const birth = window({ gaps: [second, covered, tonightGap] });
		const [need] = needsFrom(inputs({ roster: roster([birth]) }));
		expect(need).toMatchObject({ hole: { start: '2026-12-16', end: '2026-12-17', gapIds: ['g1', 'g2'] }, when: 'Until Thu Dec 17 7:00am' });
	});

	it('says a time that starts later in the day and an end on another day', () => {
		const later = { ...tonightGap, startsAt: '2026-12-16T23:00:00Z', endsAt: '2026-12-17T15:00:00Z' };
		const birth = window({ gaps: [later] });
		const [need] = needsFrom(inputs({ roster: roster([birth]) }));
		expect(need).toMatchObject({ when: expect.stringContaining('Tonight, 6:00pm to') });
	});

	it('falls back to the first days nobody is on call, then to the whole window', () => {
		const later = window({ tonight: undefined, unstaffedDays: [{ start: '2026-12-20', end: '2026-12-22' }] });
		const days = needsFrom(inputs({ roster: roster([later]) }));
		expect(days[0]).toMatchObject({ hole: { start: '2026-12-20', end: '2026-12-22', gapIds: [] }, when: 'Sun Dec 20 to Tue Dec 22' });
		const nobody = window({ noDoula: true });
		const none = needsFrom(inputs({ roster: roster([nobody]) }));
		expect(none[0]).toMatchObject({ hole: { start: '2026-12-10', end: '2027-01-20', gapIds: [] }, when: undefined });
	});
});

const invoice = (index: number) => ({ id: `i${index}`, clientId: `c${index}`, clientName: `Debt ${index}`, daysOverdue: 30 - index, amountCents: 100 });

describe('leadWithEveryKind', () => {
	it('keeps a run of overdue Invoices from burying a Contract or a request', () => {
		const invoices = Array.from({ length: 14 }, (_, index) => invoice(index));
		const needs = needsFrom(
			inputs({
				invoices: invoices as never,
				requests: [{ requestId: 'r1', clientName: 'Birth Req', kind: 'birth' }] as never,
				contracts: [{ contractId: 'k1', clientId: 'c9', clientName: 'Unsigned Client' }] as never
			})
		);
		const shown = needs.slice(0, NEEDS_SHOWN).map((need) => need.kind);
		expect(shown).toContain('request');
		expect(shown).toContain('contract');
		expect(shown.filter((kind) => kind === 'invoice')).toHaveLength(6);
		expect(needs).toHaveLength(16);
	});

	it('leads with up to three gaps and goes on in its own order', () => {
		const windows = ['a', 'b', 'c', 'd'].map((id) => window({ engagementId: id, clientName: id }));
		const needs = needsFrom(inputs({ roster: roster(windows), invoices: [invoice(1)] as never }));
		expect(needs.map((need) => need.kind)).toEqual(['cover', 'cover', 'cover', 'cover', 'invoice']);
	});
});
