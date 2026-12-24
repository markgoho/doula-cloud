/*
 * A Staff member's own Offers page, as the continuum check sees it (#595).
 *
 * `terms` and `targetName` carry #537's vocabulary. Each group of the page
 * (#4359) is its own read, answered by `group`. To answer holds an open
 * Offer and one whose Client was erased (#2385), which draws no Client rows.
 * Your work holds a paid, ended job (#2271, #2270) beside an unpaid one that
 * still links to its Engagement (#2269). Closed holds four, so the button for
 * the rest is on screen (#720); the first carries the longest state label and
 * the second no fee.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { Offer } from '#lib/offer.js';
import { practiceSession, type RouteFixture } from '../../../routeFixture.js';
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

const groups: Record<string, Offer[]> = { 'to-answer': toAnswer, work, closed };

export const fixture: RouteFixture = {
	name: "A Staff member's own Offers inbox",
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/offers',
	// #2268: the decline confirm and its outcome name the Practice.
	pageData: practiceSession(['doula']),
	respond: (path) => {
		const group = new URL(path, 'https://example.test').searchParams.get('group')!;
		return jsonResponse({ items: groups[group], hasMore: false });
	},
	readyText: 'Your offers'
};
