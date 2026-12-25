/*
 * The MFA settings screen, as the continuum check sees it (#595, #606).
 *
 * An Owner viewing the switch before she has thrown it: `required` is
 * false and a realistic slice of a 14-doula Practice's roster --
 * `withoutSecondFactor` -- has not enrolled a second factor yet, which is
 * the number this screen exists to show her before she can bar them.
 *
 * Two sessions (#928). `isOwner` picks between two whole bodies here, not
 * between a body and a shorter one: an Owner reads the Badge, the roster
 * count and a button, and everybody else reads a single Notice instead.
 * Neither tree is a subset of the other.
 */
import { jsonResponse } from '#lib/testResponse.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const impact = { required: false, billing: false, withoutSecondFactor: 6 };

/*
 * Everyone who is not an Owner, Admin included. She is not asked for the
 * impact at all -- the route fetches it only when `isOwner` -- so the
 * inherited `respond` is never reached on this branch, and its own
 * longest line is the Notice, which is this repo's copy.
 */
export const nonOwner: RouteVariant = {
	name: 'The MFA settings screen, as a non-Owner',
	pageData: practiceSession(['admin'])
};

/*
 * An Owner whose own session shows no second factor (#1532). Turning the
 * switch on needs one, so the button gives way to a notice naming that
 * and a link to enrollment -- a tree no other session draws.
 */
export const ownerWithoutSecondFactor: RouteVariant = {
	name: 'The MFA settings screen, as an Owner with no second factor',
	pageData: practiceSession(['owner'], { secondFactor: false })
};

/*
 * An Owner at a Practice that has sent an eligibility check or claim:
 * two-factor authentication is mandatory automatically, with no switch to
 * turn off. A row of its own and no button.
 */
export const billingPractice: RouteVariant = {
	name: 'The MFA settings screen, as a Practice that has sent a transaction',
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse({ required: true, billing: true, withoutSecondFactor: 6 })
};

export const fixture: RouteFixture = {
	name: 'The MFA settings screen, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/mfa',
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse(impact),
	readyText: 'Two-factor authentication for all Staff',
	variants: [nonOwner, ownerWithoutSecondFactor, billingPractice]
};
