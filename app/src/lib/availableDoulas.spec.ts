import { SERVICE_PROBLEM } from './formErrors.js';
import { describe, expect, it, vi } from 'vitest';
import { defined } from '#testing/defined.js';
import {
	availableDoulas,
	coverGap,
	gapDoulas,
	holeTarget,
	loadAvailableDoulas,
	offerFacts,
	putOnCall,
	sendOffer,
	type HoleTarget
} from './availableDoulas.js';
import type { Fetcher } from './fetcher.js';
import type { Roster } from './onCall.js';
import type { StaffSummary } from './staff.js';

const target: HoleTarget = {
	practiceId: 'p',
	clock: { timeZone: 'America/New_York', changesAt: '08:00' },
	engagementId: 'casey',
	clientName: 'Casey Estrada',
	dueDate: '2026-12-16',
	start: '2026-12-24',
	end: '2026-12-30',
	kind: 'nobody',
	gapIds: []
};

const member = (staffId: string, name: string, employmentType: 'employee' | 'contractor' = 'employee', roles = ['doula']): StaffSummary => ({
	staffId,
	name,
	email: '',
	roles,
	employmentType,
	workState: '',
	workStateReportedAt: '',
	hasNpi: false
});

const birth = (engagementId: string, staffId: string, from: string, to: string) => ({
	engagementId,
	clientId: `client-of-${engagementId}`,
	clientName: engagementId,
	window: { start: '2026-12-01', end: '2027-02-01' },
	dueDate: '2027-02-01',
	noDoula: false,
	onCall: [{ staffId, name: staffId, days: [{ start: from, end: to }], narrowed: false }],
	gaps: [],
	unstaffedDays: [],
	uncovered: false
});

const ok = (body: unknown) => Response.json(body, { status: 200 });

const roster = (windows: Roster['windows'], doulas: Roster['doulas'] = []): Roster => ({
	from: target.start,
	to: target.end,
	today: '2026-12-15',
	rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 0 },
	windows,
	noWindow: [],
	doulas
});

const awayDoula = (staffId: string, isCovered: boolean): Roster['doulas'][number] => ({
	staffId,
	name: staffId,
	births: [],
	isOnCallTonight: false,
	unreachable: [{ gapId: staffId, engagementId: 'x', clientName: 'x', isCovered, startsAt: '2026-12-25T05:00:00Z', endsAt: '2026-12-26T05:00:00Z' }]
});

describe('holeTarget', () => {
	it('carries the birth and the days of the segment, and reads a away as away', () => {
		expect(
			holeTarget('p', target.clock, { engagementId: 'e', clientName: 'C', dueDate: undefined }, { kind: 'away', start: 'a', end: 'b', gapIds: ['g'] })
		).toEqual({ practiceId: 'p', clock: target.clock, engagementId: 'e', clientName: 'C', dueDate: undefined, start: 'a', end: 'b', kind: 'away', gapIds: ['g'] });
		expect(holeTarget('p', target.clock, { engagementId: 'e', clientName: 'C' }, { kind: 'nobody', start: 'a', end: 'b', gapIds: [] }).kind).toBe('nobody');
	});
});

const onBirth = (staffId: string, otherBirthsTonight?: number) => ({ staffId, name: staffId, stretches: [], onCall: [], otherBirthsTonight });

describe('gapDoulas and coverGap', () => {
	const gap = { id: 'gap-1', engagementId: 'casey', staffId: 'priya', staffName: 'Priya Raman', startsAt: '2026-12-24T23:00:00Z', endsAt: '2026-12-26T15:00:00Z' };
	const cover = { when: 'Dec 24 to 26', start: '2026-12-24', end: '2026-12-26', gapIds: ['gap-1'], gaps: [gap] };
	const onCall = {
		window: undefined,
		rule: { startRule: 'gestational_week' as const, startWeek: 37, graceDays: 0, overridden: false, practice: { startRule: 'gestational_week' as const, startWeek: 37, graceDays: 0 } },
		doulas: [onBirth('priya', 0), onBirth('cleo', 2), onBirth('dana', 1), onBirth('bethany', 0)],
		gaps: [gap]
	};
	const available = [
		{ staffId: 'bethany', name: 'bethany', why: 'Free that day', isContractor: false },
		{ staffId: 'erin', name: 'erin', why: 'Free that day', isContractor: false }
	];

	it('puts the Doulas already on the birth first, fewest other births first, and nobody twice', () => {
		expect(gapDoulas(onCall, cover, available).map(({ staffId, why }) => [staffId, why])).toEqual([
			['bethany', 'On this birth already'],
			['dana', 'On this birth, 1 other birth today'],
			['cleo', 'On this birth, 2 other births today'],
			['erin', 'Free that day']
		]);
		expect(gapDoulas(onCall, { ...cover, gaps: [] }, available).map((doula) => doula.staffId)).toEqual(['erin']);
	});

	it('says only that a Doula is on the birth where the reader is not told of other births', () => {
		const untold = { ...onCall, doulas: [onBirth('priya', 0), onBirth('cleo'), onBirth('bethany')] };

		expect(gapDoulas(untold, cover, []).map(({ staffId, why }) => [staffId, why])).toEqual([
			['cleo', 'On this birth already'],
			['bethany', 'On this birth already']
		]);
	});

	it('names a Doula on the birth as the cover on the recorded time, and says until when', async () => {
		const fetcher = vi.fn<Fetcher>(async () => ok({ doulas: [], gaps: [] }));

		const said = await coverGap(fetcher, target, cover, { staffId: 'bethany', name: 'Bethany Kroll', why: '', isContractor: false, isOnBirth: true });

		expect(said).toMatch(/^Bethany Kroll covers for Priya Raman until /);
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher.mock.calls[0]![1]!.body).toContain('"coveringStaffId":"bethany"');
	});
});

describe('availableDoulas', () => {
	it('says "both" for two days', () => {
		expect(availableDoulas([member('b', 'B')], roster([]), { ...target, end: '2026-12-25' })[0]?.why).toBe('Free both days');
	});

	const staff = [
		member('bethany', 'Bethany Kroll'),
		member('marisol', 'Marisol Terrazas'),
		member('priya', 'Priya Raman'),
		member('lena', 'Lena Vasquez', 'contractor'),
		member('dee', 'Dee Whitlock', 'employee', ['admin']),
		member('casey-doula', 'On Birth'),
		member('away', 'Aditi Away')
	];
	const windows = [
		birth('casey', 'casey-doula', '2026-12-15', '2027-02-01'),
		birth('b1', 'marisol', '2026-12-26', '2027-01-05'),
		birth('b2', 'priya', '2026-12-20', '2026-12-25'),
		birth('b3', 'priya', '2026-12-24', '2026-12-30')
	];
	const doulas = [awayDoula('away', false), awayDoula('bethany', true)];
	it('says free or how many other births, leaves out who is on the birth, away or not a Doula, and puts a contractor last', () => {
		expect(availableDoulas(staff, roster(windows, doulas), target)).toEqual([
			{ staffId: 'bethany', name: 'Bethany Kroll', why: 'Free all 7 days', isContractor: false },
			{ staffId: 'marisol', name: 'Marisol Terrazas', why: '1 other birth', isContractor: false },
			{ staffId: 'priya', name: 'Priya Raman', why: '2 other births', isContractor: false },
			{ staffId: 'lena', name: 'Lena Vasquez', why: 'Contractor', isContractor: true }
		]);
	});

	it('puts Doulas with the same number of births in name order', () => {
		const names = availableDoulas([member('b', 'Beta'), member('a', 'Alpha')], roster([]), target).map((doula) => doula.name);
		expect(names).toEqual(['Alpha', 'Beta']);
	});

	it('says a single day', () => {
		expect(availableDoulas([member('b', 'B')], roster([]), { ...target, end: target.start })[0]?.why).toBe('Free that day');
	});

	it('lists nobody when the birth is not on the roster and nobody is a Doula', () => {
		expect(availableDoulas([member('d', 'D', 'employee', ['admin'])], roster([]), target)).toEqual([]);
	});
});

describe('the reads and writes', () => {
	it('reads Staff and an unfiltered roster for the days', async () => {
		const fetcher = vi.fn<Fetcher>(async (path) =>
			ok(path.includes('/staff') ? { members: [member('b', 'Bethany Kroll')], invitations: { items: [], hasMore: false } } : roster([]))
		);
		const read = await loadAvailableDoulas(fetcher, target);
		expect(read.map((doula) => doula.name)).toEqual(['Bethany Kroll']);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p/on-call?from=2026-12-24&to=2026-12-30');
	});

	it('refuses when the roster does not read', async () => {
		const fetcher = vi.fn<Fetcher>(async (path) =>
			path.includes('/staff') ? ok({ members: [], invitations: { items: [], hasMore: false } }) : new Response('{"message":"no"}', { status: 500 })
		);
		await expect(loadAvailableDoulas(fetcher, target)).rejects.toThrow(SERVICE_PROBLEM);
	});

	it.each([
		['with no days yet', [], [{ from: '2026-12-24', to: '2026-12-30' }]],
		['beside other days', [{ from: '2026-12-01', to: '2026-12-05' }], [{ from: '2026-12-01', to: '2026-12-05' }, { from: '2026-12-24', to: '2026-12-30' }]]
	])('puts a Doula %s on the birth, then on call for the days', async (_, stretches, sent) => {
		const fetcher = vi.fn<Fetcher>(async (path) => ok(path.endsWith('/on-call') ? { gaps: [], doulas: [{ staffId: 'bethany', stretches }] } : { doulas: [] }));
		await putOnCall(fetcher, target, 'bethany');
		expect(fetcher.mock.calls.map(([path, init]) => `${init?.method} ${path}`)).toEqual([
			'PUT /api/practices/p/engagements/casey/attachments/bethany?onCall=true',
			'undefined /api/practices/p/engagements/casey/on-call',
			'PUT /api/practices/p/engagements/casey/on-call-days'
		]);
		expect(JSON.parse(defined(fetcher.mock.calls[2]?.[1]).body as string)).toEqual({ doulas: [{ staffId: 'bethany', stretches: sent }] });
	});

	it.each([[[{ from: '2026-12-20' }]], [[{ to: '2026-12-30' }]], [[{ from: '2026-12-24', to: '2026-12-31' }]]])('writes no days a Doula already holds: %j', async (stretches) => {
		const fetcher = vi.fn<Fetcher>(async () => ok({ gaps: [], doulas: [{ staffId: 'bethany', stretches }] }));
		await putOnCall(fetcher, target, 'bethany');
		expect(fetcher.mock.calls.some(([path]) => path.endsWith('/on-call-days'))).toBe(false);
	});

	it('names her as the cover on each time away the days are made of, keeping its reason', async () => {
		const gap = { id: 'g1', engagementId: 'casey', staffId: 'maya', staffName: 'Maya', startsAt: 'S', endsAt: 'E', reason: 'Wedding' };
		const fetcher = vi.fn<Fetcher>(async (path, init) => {
			if (path.endsWith('/on-call') && init?.method === undefined) return ok({ gaps: [gap, { ...gap, id: 'other' }], doulas: [], rule: {} });
			return ok({});
		});
		await putOnCall(fetcher, { ...target, kind: 'away', gapIds: ['g1'] }, 'bethany');
		const last = fetcher.mock.calls.at(-1)!;
		expect(`${last[1]?.method} ${last[0]}`).toBe('PUT /api/practices/p/engagements/casey/coverage-gaps/g1');
		expect(JSON.parse(last[1]!.body as string)).toEqual({
			staffId: 'maya',
			startsAt: 'S',
			endsAt: 'E',
			reason: 'Wedding',
			coveringStaffId: 'bethany'
		});
	});

	it('says why a write was refused', async () => {
		const fetcher = vi.fn<Fetcher>(async (path) =>
			path.includes('/attachments/bethany') ? ok({}) : new Response('{"message":"Not attached"}', { status: 404 })
		);
		await expect(putOnCall(fetcher, target, 'bethany')).rejects.toThrow('Not attached');
	});

	it('copies the Client initial and the due date into an Offer', () => {
		expect(offerFacts({ clientName: 'casey Estrada', dueDate: '2026-12-16' }, { feeCents: 5000, area: ' Irondequoit ', cover: { start: '2026-12-24', end: '2026-12-26' } })).toEqual({
			amountCents: 5000,
			terms: 'Cover Dec 24 to Dec 26',
			coverFrom: '2026-12-24',
			coverTo: '2026-12-26',
			clientFirstInitial: 'C',
			clientArea: 'Irondequoit',
			dueDate: '2026-12-16'
		});
		expect(offerFacts({ clientName: 'Casey', dueDate: undefined }, { feeCents: 1 })).toBeUndefined();
		expect(offerFacts({ clientName: 'Casey', dueDate: '2026-12-16' }, { feeCents: 1 })!.clientArea).toBe('');
	});

	it('sends an Offer to a Doula by id, or to an address', async () => {
		const fetcher = vi.fn<Fetcher>(async () => ok({ offerId: 'o', expiresAt: 'x' }));
		await sendOffer(fetcher, target, { staffId: 'lena' }, { feeCents: 5000, cover: { start: '2026-12-24', end: '2026-12-24' } });
		await sendOffer(fetcher, target, { email: 'a@b.co' }, { feeCents: 5000 });
		expect(fetcher.mock.calls.map(([path]) => path)).toEqual(['/api/practices/p/engagements/casey/offers', '/api/practices/p/engagements/casey/offers']);
		expect(JSON.parse(defined(fetcher.mock.calls[0]?.[1]).body as string)).toMatchObject({ staffId: 'lena', terms: 'Cover Dec 24', coverFrom: '2026-12-24', coverTo: '2026-12-24', getsWork: 'first_yes' });
		expect(JSON.parse(defined(fetcher.mock.calls[1]?.[1]).body as string)).toMatchObject({ email: 'a@b.co' });
	});

	it('will not send an Offer for a birth with no due date', async () => {
		await expect(sendOffer(vi.fn(), { ...target, dueDate: undefined }, { staffId: 'l' }, { feeCents: 1 })).rejects.toThrow('no due date');
	});
});
