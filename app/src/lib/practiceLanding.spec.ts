import { describe, expect, it, vi } from 'vitest';
import {
	canBeRecommendedASecondFactor,
	canReadConnect,
	closeSecondFactorRecommendation,
	canReadRoster,
	isConnectCardShown,
	isNoDoulaBlockShown,
	isRequestBlockShown,
	isRosterBlockShown,
	isTonightBlockShown,
	loadPracticeLanding,
	loadWaitingOnReplyPage
} from './practiceLanding.js';
import { isBillingNeedsShown } from './billingNeeds.js';
import { jsonResponse } from './testResponse.js';

function refusal(body: string): Response {
	return jsonResponse(body, 403);
}

const session = { practiceName: 'Riverside Doula Collective', roles: ['owner', 'doula'] };

const openOffer = { offerId: 'offer-1', state: 'offered' };
const decidedOffer = { offerId: 'offer-2', state: 'accepted' };

const roster = {
	members: [{ staffId: 'staff-1' }, { staffId: 'staff-2' }],
	invitations: { items: [{ expired: false }, { expired: true }], hasMore: false }
};

const tonightRoster = {
	from: '2026-10-31',
	to: '2026-10-31',
	today: '2026-10-31',
	rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 },
	windows: [
		{
			engagementId: 'engagement-1',
			clientName: 'Casey Estrada',
			window: { start: '2026-10-10', end: '2026-11-14' },
			onCall: [{ staffId: 'staff-1', name: 'Rowan Petrosyan', days: [{ start: '2026-10-31', end: '2026-10-31' }], narrowed: false }],
			gaps: [],
			unstaffedDays: [],
			uncovered: false,
			tonight: { holders: [{ staffId: 'staff-1', name: 'Rowan Petrosyan' }], isNobody: false }
		},
		{
			engagementId: 'engagement-2',
			clientName: 'Quinn Estrada',
			window: { start: '2026-10-20', end: '2026-11-24' },
			onCall: [{ staffId: 'staff-1', name: 'Rowan Petrosyan', days: [{ start: '2026-10-31', end: '2026-10-31' }], narrowed: false }],
			gaps: [],
			unstaffedDays: [],
			uncovered: true,
			tonight: { holders: [], isNobody: true }
		},
		{
			engagementId: 'engagement-3',
			clientName: 'Tessa Moreau',
			window: { start: '2026-11-20', end: '2026-12-25' },
			onCall: [{ staffId: 'staff-2', name: 'Joss Adeyemi', days: [{ start: '2026-11-20', end: '2026-12-25' }], narrowed: false }],
			gaps: [],
			unstaffedDays: [],
			uncovered: false
		}
	],
	noWindow: [],
	doulas: [
		{ staffId: 'staff-2', name: 'Joss Adeyemi', births: [], unreachable: [], isOnCallTonight: false },
		{
			staffId: 'staff-3',
			name: 'Marisol Terrazas',
			births: [],
			unreachable: [
				{
					gapId: 'gap-1',
					engagementId: 'engagement-1',
					clientName: 'Casey Estrada',
					startsAt: '2026-10-31T22:00:00Z',
					endsAt: '2026-11-01T10:00:00Z',
					isCovered: true
				}
			],
			isOnCallTonight: false
		},
		{ staffId: 'staff-1', name: 'Rowan Petrosyan', births: [], unreachable: [], isOnCallTonight: true }
	]
};

const connectStatus = {
	status: 'onboarding_incomplete',
	cardPaymentsStatus: 'restricted',
	payoutsStatus: 'restricted',
	requirementsDue: ['individual.dob']
};

const familyPick = {
	engagementId: 'engagement-5',
	clientId: 'client-5',
	clientName: 'Camille Boyd',
	kind: 'postpartum',
	state: 'picked',
	doulaName: 'Lena Vasquez',
	familyDecidesBy: '2026-12-28'
};

const declinedOffer = {
	id: 'offer-9',
	reason: 'declined',
	engagementId: 'engagement-9',
	clientName: 'Adaeze Nwosu',
	kind: 'birth',
	name: 'Lena Vasquez',
	at: '2026-10-30T15:00:00Z'
};

/** Routes each request to its canned answer, so a test only has to say
 * which endpoints behave differently from the happy path. */
const someBillingNeeds = {
	tasks: [{ id: 't1', payerName: 'NY Medicaid', assignedTo: '' }],
	rejections: [],
	dates: [],
	checks: [],
	charges: []
};

function fetcherFor(overrides: Record<string, Response> = {}) {
	const answers: Record<string, Response> = {
		// Before `offers`: its path holds `/offers` (#2508).
		'no-doula-yet': jsonResponse({ items: [declinedOffer], hasMore: false }),
		'family-picks-waiting': jsonResponse({ items: [familyPick], hasMore: false }),
		offers: jsonResponse({ items: [openOffer, decidedOffer] }),
		clients: jsonResponse({ records: 3 }),
		staff: jsonResponse(roster),
		// Before `billing`: its path holds `/billing` (#3471).
		'billing-needs-you': jsonResponse(someBillingNeeds),
		// Before `billing`: its path holds `/billing` (#1589).
		'billing-mode': jsonResponse({ billingMode: 'stripe' }),
		billing: jsonResponse({ balance: 7, ledger: { items: [], hasMore: false } }),
		connect: jsonResponse(connectStatus),
		'on-call': jsonResponse(tonightRoster),
		invoices: jsonResponse({ items: [{ id: 'invoice-1' }], hasMore: false }),
		contracts: jsonResponse({ items: [{ contractId: 'contract-1' }], hasMore: false }),
		visits: jsonResponse({ items: [{ visitId: 'visit-1' }] }),
		'consultation-requests': jsonResponse({ items: [{ requestId: 'consultation-1' }], hasMore: false }),
		'engagement-requests': jsonResponse({
			items: [{ requestId: 'request-1' }, { requestId: 'request-2' }],
			hasMore: false
		}),
		...overrides
	};

	return vi.fn((path: string) => {
		const key = Object.keys(answers).find((name) =>
			name === 'connect' ? path.includes('/payments/connect') : path.includes(`/${name}`)
		);
		return Promise.resolve(answers[key ?? ''] as Response);
	});
}

describe('role gates', () => {
	it.each([
		[['owner'], true, true],
		[['admin'], true, true],
		[['doula'], false, false],
		[[], false, false]
	])('%s reads the roster: %s, Connect: %s', (roles, roster_, connect) => {
		expect(canReadRoster(roles)).toBe(roster_);
		expect(canReadConnect(roles)).toBe(connect);
	});
});

// #2228: the Overview draws a block only where something needs her; a
// block that would only repeat the top bar is left off.
describe('isRosterBlockShown', () => {
	const counts = { members: 4, pendingInvitations: 1 };

	it('is drawn where an invitation has expired, the one thing it asks of her', () => {
		expect(isRosterBlockShown({ ...counts, expiredInvitations: 1 })).toBe(true);
	});

	it('is not drawn where every invitation is still good', () => {
		expect(isRosterBlockShown({ ...counts, expiredInvitations: 0 })).toBe(false);
	});

	it('is drawn when the roster read failed, and not for a caller who may not read it', () => {
		expect(isRosterBlockShown('unavailable')).toBe(true);
		expect(isRosterBlockShown(undefined)).toBe(false);
	});
});

describe('isTonightBlockShown', () => {
	const tonight = { covered: [], nobody: [], free: [{ staffId: 's1', name: 'Joss Adeyemi' }, { staffId: 's2', name: 'Rowan Petrosyan' }], away: [], doulas: 2 };

	it('is drawn for a Practice with more than one Doula', () => {
		expect(isTonightBlockShown(tonight)).toBe(true);
	});

	it('is not drawn for a Practice of one Doula, whose answer is always herself', () => {
		expect(isTonightBlockShown({ ...tonight, free: [{ staffId: 's3', name: 'Maya Okonkwo' }], doulas: 1 })).toBe(false);
	});

	it('is drawn when the read failed, and not for a caller who may not read it', () => {
		expect(isTonightBlockShown('unavailable')).toBe(true);
		expect(isTonightBlockShown(undefined)).toBe(false);
	});
});

describe('isRequestBlockShown', () => {
	it('is drawn where a Request waits', () => {
		expect(isRequestBlockShown({ count: 1, hasMore: false })).toBe(true);
	});

	it('is not drawn where nobody is waiting', () => {
		expect(isRequestBlockShown({ count: 0, hasMore: false })).toBe(false);
	});

	it('is drawn when the read failed, and not for a caller who may not read it', () => {
		expect(isRequestBlockShown('unavailable')).toBe(true);
		expect(isRequestBlockShown(undefined)).toBe(false);
	});
});

describe('isConnectCardShown', () => {
	const connect = { status: 'not_connected' as const, requirementsDue: [] };

	it.each([
		['stripe', true],
		['unchosen', true],
		['unavailable', true],
		['by_hand', false]
	] as const)('is drawn for the billing mode %s: %s', (billingMode, shown) => {
		expect(isConnectCardShown({ ...connect, billingMode })).toBe(shown);
	});

	it('is drawn when the Connect read failed, and not for a caller who may not read it', () => {
		expect(isConnectCardShown('unavailable')).toBe(true);
		expect(isConnectCardShown(undefined)).toBe(false);
	});

	it.each([
		['onboarding_incomplete', [], true],
		['pending', [], true],
		['payouts_restricted', [], true],
		['active', ['individual.dob'], true],
		['active', [], false]
	] as const)('with Stripe %s and %j due, is drawn: %s', (status, requirementsDue, shown) => {
		expect(
			isConnectCardShown({ status, requirementsDue: [...requirementsDue], billingMode: 'stripe' })
		).toBe(shown);
	});
});

describe('loadPracticeLanding', () => {
	it('keeps only the Offers still awaiting an answer', async () => {
		const landing = await loadPracticeLanding(fetcherFor(), 'practice-1', session);

		expect(landing.openOffers).toEqual([openOffer]);
		expect(landing.practiceName).toBe('Riverside Doula Collective');
	});

	it('says the caller holds an Offer when only decided ones remain (#3129)', async () => {
		const landing = await loadPracticeLanding(
			fetcherFor({ offers: jsonResponse({ items: [decidedOffer] }) }),
			'practice-1',
			session
		);

		expect(landing.openOffers).toEqual([]);
		expect(landing.hasOffers).toBe(true);
	});

	it('says the caller holds no Offer when the inbox is empty (#3129)', async () => {
		const landing = await loadPracticeLanding(fetcherFor({ offers: jsonResponse({ items: [] }) }), 'practice-1', session);

		expect(landing.hasOffers).toBe(false);
	});

	// #2095: one count read, not a page of rows, says whether there are any.
	it('says whether the Practice holds a Client, from the count read', async () => {
		const landing = await loadPracticeLanding(fetcherFor(), 'practice-1', session);

		expect(landing.hasClients).toBe(true);
	});

	it('counts the roster and the invitations that have expired', async () => {
		const landing = await loadPracticeLanding(fetcherFor(), 'practice-1', session);

		expect(landing.roster).toEqual({ members: 2, pendingInvitations: 2, expiredInvitations: 1 });
		expect(landing.credit).toEqual({ balance: 7, count: '7 Credits' });
		expect(landing.connect).toEqual({
			status: 'onboarding_incomplete',
			requirementsDue: ['individual.dob'],
			billingMode: 'stripe'
		});
		expect(landing.requests).toMatchObject({ count: 2, hasMore: false });
		expect(landing.consultationRequests).toMatchObject({ count: 1, hasMore: false });
	});

	// #2234: no days named, so the BFF answers for today in the Practice's zone.
	it('reads who is free tonight from the roster for today', async () => {
		const fetcher = fetcherFor();

		const landing = await loadPracticeLanding(fetcher, 'practice-1', session);

		expect(fetcher.mock.calls.map(([path]) => path)).toContain('/api/practices/practice-1/on-call');
		expect(landing.tonight).toMatchObject({
			covered: [{ row: { clientName: 'Casey Estrada' }, holders: [{ staffId: 'staff-1', name: 'Rowan Petrosyan' }] }],
			nobody: [{ clientName: 'Quinn Estrada' }],
			free: [{ staffId: 'staff-2', name: 'Joss Adeyemi' }],
			away: [{ staffId: 'staff-3', name: 'Marisol Terrazas' }],
			doulas: 3
		});
	});

	it('names no days in the roster request, so the BFF reads today in the Practice’s zone', async () => {
		const fetcher = fetcherFor();

		await loadPracticeLanding(fetcher, 'practice-1', session);

		const rosterRequests = fetcher.mock.calls
			.map(([path]) => String(path))
			.filter((path) => path.includes('/on-call'));
		expect(rosterRequests).toHaveLength(1);
		expect(rosterRequests[0]).not.toMatch(/[?&](from|to)=/);
	});

	it('says the roster could not be read, rather than hiding it', async () => {
		const landing = await loadPracticeLanding(
			fetcherFor({ 'on-call': refusal('no') }),
			'practice-1',
			session
		);

		expect(landing.tonight).toBe('unavailable');
	});

	// The count is one page deep, so a Practice past that page reads as
	// "30+" rather than as a wrong number -- `hasMore` is what the hub
	// prints the plus from.
	it('carries hasMore when more Requests wait than one page holds', async () => {
		const landing = await loadPracticeLanding(
			fetcherFor({
				'engagement-requests': jsonResponse({ items: [{ requestId: 'request-1' }], hasMore: true })
			}),
			'practice-1',
			session
		);

		expect(landing.requests).toMatchObject({ count: 1, hasMore: true });
	});

	it('reports a Practice with no Clients as empty', async () => {
		const landing = await loadPracticeLanding(
			fetcherFor({ clients: jsonResponse({ records: 0 }) }),
			'practice-1',
			session
		);

		expect(landing.hasClients).toBe(false);
	});

	it('asks for no gated block on behalf of a Doula', async () => {
		const fetcher = fetcherFor();

		const landing = await loadPracticeLanding(fetcher, 'practice-1', { ...session, roles: ['doula'] });

		expect([landing.roster, landing.credit, landing.connect, landing.requests, landing.consultationRequests]).toEqual([
			undefined,
			undefined,
			undefined,
			undefined,
			undefined
		]);
		expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
			'/api/practices/practice-1/on-call',
			'/api/practices/practice-1/offers',
			'/api/practices/practice-1/clients/count',
			'/api/practices/practice-1/contracts?view=sent&mine=true'
		]);
	});

	it("reads the Doula's own week of Visits when the session names her and her zone", async () => {
		const fetcher = fetcherFor();

		const landing = await loadPracticeLanding(fetcher, 'practice-1', {
			...session,
			roles: ['doula'],
			staffId: 'staff-1',
			timezone: 'America/New_York',
		});

		expect(landing.nextVisits).toEqual([{ visitId: 'visit-1' }]);
		expect(landing.overdueInvoices).toBeUndefined();
		expect(landing.unsignedContracts).toEqual([{ contractId: 'contract-1' }]);
		expect(fetcher.mock.calls.map(([path]) => path).some((path) => path.includes('/visits?'))).toBe(true);
	});

	it('skips overdue Invoices for a contractor who is not an Admin', async () => {
		const fetcher = fetcherFor();

		const landing = await loadPracticeLanding(fetcher, 'practice-1', {
			...session,
			roles: ['doula'],
			isContractor: true
		});

		expect(landing.overdueInvoices).toBeUndefined();
		expect(fetcher.mock.calls.map(([path]) => path).some((path) => path.includes('invoices'))).toBe(false);
	});

	// #267 moved Connect onto ADR-0008's Owner-and-Admin row, beside the
	// Invoice history it is the payment rail for, so the Admin's Overview
	// carries the same three blocks the Owner's does.
	it('asks for the roster, credits and Connect on behalf of an Admin', async () => {
		const fetcher = fetcherFor();

		const landing = await loadPracticeLanding(fetcher, 'practice-1', { ...session, roles: ['admin'] });

		expect(landing.connect).not.toBeUndefined();
		expect(landing.roster).not.toBeUndefined();
		expect(landing.credit).not.toBeUndefined();
	});

	// #2141: an Offer goes to a Doula, so an Admin who is not one has no
	// inbox to read.
	it('reads no Offers on behalf of a Staff member who is not a Doula', async () => {
		const fetcher = fetcherFor();

		const landing = await loadPracticeLanding(fetcher, 'practice-1', { ...session, roles: ['admin'] });

		expect(landing.openOffers).toEqual([]);
		expect(fetcher.mock.calls.map(([path]) => path)).not.toContain('/api/practices/practice-1/offers');
	});

	// #1589: the mode rides on the Connect block, and a read that fails
	// leaves the block in place -- the card is shown, not hidden.
	it('reads a Practice that has not chosen a billing mode as unchosen', async () => {
		const landing = await loadPracticeLanding(
			fetcherFor({ 'billing-mode': jsonResponse({}) }),
			'practice-1',
			session
		);

		expect(landing.connect).toMatchObject({ billingMode: 'unchosen' });
	});

	it('keeps the Connect block when the billing mode cannot be read', async () => {
		const landing = await loadPracticeLanding(
			fetcherFor({ 'billing-mode': refusal('nope') }),
			'practice-1',
			session
		);

		expect(landing.connect).toMatchObject({ status: 'onboarding_incomplete', billingMode: 'unavailable' });
	});

	it.each([['staff'], ['billing'], ['connect'], ['engagement-requests'], ['consultation-requests']])(
		'marks the %s block unavailable rather than failing the page',
		async (endpoint) => {
			const landing = await loadPracticeLanding(
				fetcherFor({ [endpoint]: refusal('nope') }),
				'practice-1',
				session
			);

			expect([landing.roster, landing.credit, landing.connect, landing.requests, landing.consultationRequests]).toContain(
				'unavailable'
			);
			expect(landing.practiceName).toBe('Riverside Doula Collective');
		}
	);

	// #2508
	it('reads the declined Offers for an Owner or Admin, and marks a failed read unavailable', async () => {
		const landing = await loadPracticeLanding(fetcherFor(), 'practice-1', session);
		expect(landing.declined).toEqual({ items: [declinedOffer], hasMore: false });
		expect(isNoDoulaBlockShown(landing.declined)).toBe(true);

		const failed = await loadPracticeLanding(
			fetcherFor({ 'no-doula-yet': refusal('nope') }),
			'practice-1',
			session
		);
		expect(failed.declined).toBe('unavailable');
		expect(isNoDoulaBlockShown(failed.declined)).toBe(true);
	});

	// #3471
	it('reads what billing needs for an Owner or Admin, and marks a failed read unavailable', async () => {
		const landing = await loadPracticeLanding(fetcherFor(), 'practice-1', session);
		expect(landing.billingNeeds).toEqual(someBillingNeeds);
		expect(isBillingNeedsShown(landing.billingNeeds)).toBe(true);

		const failed = await loadPracticeLanding(fetcherFor({ 'billing-needs-you': refusal('nope') }), 'practice-1', session);
		expect(failed.billingNeeds).toBe('unavailable');
		expect(isBillingNeedsShown(failed.billingNeeds)).toBe(true);
		expect(isBillingNeedsShown({ tasks: [], rejections: [], dates: [], checks: [], charges: [] })).toBe(false);
		expect(isBillingNeedsShown(undefined)).toBe(false);
	});

	it("reads the family's picks for an Owner or Admin alone, and marks a failed read unavailable", async () => {
		const landing = await loadPracticeLanding(fetcherFor(), 'practice-1', { practiceName: 'P', roles: ['admin'] });
		expect(landing.familyPicks).toEqual([familyPick]);

		const failed = await loadPracticeLanding(fetcherFor({ 'family-picks-waiting': refusal('nope') }), 'practice-1', { practiceName: 'P', roles: ['owner'] });
		expect(failed.familyPicks).toBe('unavailable');

		const fetcher = fetcherFor();
		const asDoula = await loadPracticeLanding(fetcher, 'practice-1', { practiceName: 'P', roles: ['doula'] });
		expect(asDoula.familyPicks).toBeUndefined();
		expect(fetcher.mock.calls.some(([path]) => String(path).includes('family-picks-waiting'))).toBe(false);
	});

	it('draws no declined block for an empty list or a reader who may not ask', () => {
		expect(isNoDoulaBlockShown({ items: [], hasMore: false })).toBe(false);
		expect(isNoDoulaBlockShown(undefined)).toBe(false);
	});

	it.each([['offers'], ['clients']])('fails the whole page when %s refuses', async (endpoint) => {
		const fetcher = fetcherFor({ [endpoint]: refusal('nope') });

		await expect(loadPracticeLanding(fetcher, 'practice-1', session)).rejects.toThrow('nope');
	});
});

// #1533: the notice that recommends a second factor.
describe('the second-factor recommendation', () => {
	const recommendationPath = '/api/practices/practice-1/second-factor-recommendation';

	it.each([
		[['owner'], false, true],
		[['owner'], true, false],
		[['owner'], undefined, false],
		[['admin'], false, false],
		[['doula'], false, false]
	] as const)('roles %s with secondFactor %s is asked: %s', (roles, secondFactor, asked) => {
		expect(canBeRecommendedASecondFactor({ roles: [...roles], secondFactor })).toBe(asked);
	});

	it('reads the BFF answer for an Owner with no second factor', async () => {
		const fetcher = fetcherFor({ 'second-factor-recommendation': jsonResponse({ recommended: true }) });

		const landing = await loadPracticeLanding(fetcher, 'practice-1', { ...session, secondFactor: false });

		expect(landing.secondFactorRecommended).toBe(true);
		expect(fetcher).toHaveBeenCalledWith(recommendationPath);
	});

	it('does not ask for anyone else', async () => {
		const fetcher = fetcherFor();

		const landing = await loadPracticeLanding(fetcher, 'practice-1', { ...session, roles: ['admin'], secondFactor: false });

		expect(landing.secondFactorRecommended).toBe(false);
		expect(fetcher).not.toHaveBeenCalledWith(recommendationPath);
	});

	it.each([
		['a refusal', () => Promise.resolve(refusal('nope'))],
		['a network failure', () => Promise.reject(new Error('offline'))]
	])('shows nothing after %s', async (_name, answer) => {
		const base = fetcherFor();
		const fetcher = vi.fn((path: string) => (path === recommendationPath ? answer() : base(path)));

		const landing = await loadPracticeLanding(fetcher, 'practice-1', { ...session, secondFactor: false });

		expect(landing.secondFactorRecommended).toBe(false);
	});

	it('closes it with a POST, and throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response(undefined, { status: 204 }));
		await closeSecondFactorRecommendation(fetcher, 'practice-1');
		expect(fetcher).toHaveBeenCalledWith(`${recommendationPath}/close`, { method: 'POST' });

		fetcher.mockResolvedValue(refusal('nope'));
		await expect(closeSecondFactorRecommendation(fetcher, 'practice-1')).rejects.toThrow('nope');
	});
});

// #455's roll-up, cursor-paginated on its own -- mirrors
// activityLedger.spec.ts's loadPortalActivityPage tests.
describe('loadWaitingOnReplyPage', () => {
	it('reads the first page without a cursor parameter', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadWaitingOnReplyPage(fetcher, 'practice-1', '');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/messages/awaiting-reply');
	});

	it('encodes a cursor onto the next page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadWaitingOnReplyPage(fetcher, 'practice-1', 'a b/c');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/messages/awaiting-reply?cursor=a+b%2Fc'
		);
	});

	it('throws a refusal, so PaginatedList can catch it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadWaitingOnReplyPage(fetcher, 'practice-1', '')).rejects.toThrow('nope');
	});
});
