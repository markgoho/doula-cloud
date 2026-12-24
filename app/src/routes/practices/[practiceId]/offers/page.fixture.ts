/*
 * The Offers page, as the continuum check sees it (#595): a Doula's own, and
 * the two an Owner or Admin reads (#4360) as variants.
 *
 * `terms` and `targetName` carry #537's vocabulary. Each group of the page
 * (#4359) is its own read. To answer holds an open Offer and one whose Client
 * was erased (#2385), which draws no Client rows. Your work holds a paid,
 * ended job (#2271, #2270) beside an unpaid one that still links to its
 * Engagement (#2269). Closed holds four, so the button for the rest is on
 * screen (#720); the first carries the longest state label and the second no
 * fee. Waiting holds work with a Doula and an emailed address asked, and No
 * answer holds a Doula's expired Offer beside reopened care, which names
 * nobody and says no day.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { Offer, WaitingWork } from '#lib/offer.js';
import type { NoDoulaItem } from '#lib/practiceLanding.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import { offers as openOffers } from './openOffer.fixture.js';
import Page from './+page.svelte';

const bare = {
	clientFirstInitial: '',
	clientArea: '',
	dueDate: '',
	employmentType: 'contractor',
	getsWork: 'first_yes',
	isFamilyPick: false,
	isShown: false
} as const;

export const toAnswer: Offer[] = [
	...openOffers,
	{
		...bare,
		offerId: 'offer-4',
		state: 'offered',
		amountCents: 450_000,
		offeredAt: '2026-08-02T00:00:00Z',
		expiresAt: '2026-08-09T00:00:00Z'
	}
];

export const work: Offer[] = [
	{
		...bare,
		offerId: 'offer-5',
		state: 'accepted',
		dueMonth: '2027-12',
		clientName: 'Persephone Vanterpool-Oyelaran',
		amountCents: 450_000,
		offeredAt: '2026-07-01T00:00:00Z',
		expiresAt: '2026-07-08T00:00:00Z',
		decidedAt: '2026-07-02T00:00:00Z',
		acceptedOn: '2026-07-02',
		engagementId: 'engagement-5'
	},
	{
		...bare,
		offerId: 'offer-3',
		state: 'accepted',
		dueMonth: '2027-02',
		amountCents: 450_000,
		terms: openOffers[0]!.terms,
		offeredAt: '2026-06-01T00:00:00Z',
		expiresAt: '2026-06-08T00:00:00Z',
		decidedAt: '2026-06-02T00:00:00Z',
		acceptedOn: '2026-06-02',
		feePaid: { amountCents: 450_000, method: 'bank_transfer', paidOn: '2026-09-30' },
		endedOn: '2026-10-31'
	}
];

const shut = (offerId: string, state: Offer['state'], day: string): Offer => ({
	...bare,
	offerId,
	state,
	amountCents: 450_000,
	offeredAt: `2026-0${day}T12:00:00Z`,
	expiresAt: `2026-0${day}T12:00:00Z`,
	decidedAt: `2026-0${day}T12:00:00Z`
});

export const closed: Offer[] = [
	shut('offer-2', 'superseded', '5-05'),
	{ ...shut('offer-6', 'withdrawn', '4-04'), amountCents: undefined, employmentType: 'employee' },
	shut('offer-7', 'expired', '3-03'),
	shut('offer-8', 'declined', '2-02')
];

export const waiting: WaitingWork[] = [
	{
		engagementId: 'engagement-7',
		clientName: 'Persephone Vanterpool-Oyelaran',
		kind: 'birth',
		offers: [
			{ offerId: 'offer-9', staffId: 'staff-2', name: 'Anne-Marie Ochieng-Whitfield', expiresAt: '2026-08-05T21:30:00Z' },
			{ offerId: 'offer-10', name: 'genevieve.abernathy-castellanos@highland-midwifery.example.org', expiresAt: '2026-08-08T04:00:00Z', familyDecidesBy: '2026-08-07' }
		]
	},
	{
		engagementId: 'engagement-8',
		clientName: 'Bo Li',
		kind: 'postpartum',
		offers: [{ offerId: 'offer-11', staffId: 'staff-3', name: 'Jo Ng', expiresAt: '2026-08-09T18:00:00Z' }]
	}
];

export const unanswered: NoDoulaItem[] = [
	{
		engagementId: 'engagement-9',
		clientName: 'Wilhelmina Featherstonehaugh-Adebayo',
		kind: 'postpartum',
		reason: 'offer_expired',
		staffId: 'staff-2',
		name: 'Anne-Marie Ochieng-Whitfield',
		at: '2026-07-20T12:00:00Z'
	},
	{ engagementId: 'engagement-10', clientName: 'Mo Ho', kind: 'birth', reason: 'care_reopened', name: '', at: '2026-01-02T12:00:00Z' }
];

const groups: Record<string, Offer[]> = { 'to-answer': toAnswer, work, closed };

function respond(path: string): Response {
	const url = new URL(path, 'https://example.test');
	if (url.pathname.endsWith('/offers-waiting')) return jsonResponse({ items: waiting, hasMore: false });
	if (url.pathname.endsWith('/no-doula-yet')) return jsonResponse({ items: unanswered, hasMore: false });
	return jsonResponse({ items: groups[url.searchParams.get('group')!], hasMore: false });
}

export const asOwner: RouteVariant = {
	name: 'The Offers page, as an Owner who is not a Doula',
	pageData: practiceSession(['owner'])
};

export const asOwnerDoula: RouteVariant = {
	name: 'The Offers page, as an Owner who is a Doula',
	pageData: practiceSession(['owner', 'doula'])
};

export const fixture: RouteFixture = {
	name: "A Staff member's own Offers inbox",
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/offers',
	// #2268: the decline confirm and its outcome name the Practice.
	pageData: practiceSession(['doula']),
	respond,
	readyText: 'Offers',
	variants: [asOwner, asOwnerDoula]
};
