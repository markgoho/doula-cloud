/*
 * "Share your care" (#4243), as the continuum check sees it (#595): an
 * accepted person with a long name and address, an expired invite whose mail
 * did not arrive, and the form before anybody is invited.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { SharedWith } from '#lib/sharedCare.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import Page from './+page.svelte';

export const person: SharedWith = {
	name: 'Bartholomew Featherstonehaugh-Castellanos',
	email: 'bartholomew.featherstonehaugh@northshore-midwifery-collective.example',
	state: 'accepted',
	seesMessages: true,
	invitedAt: '2026-12-01T15:00:00Z',
	acceptedAt: '2026-12-02T18:30:00Z'
};

export const waiting: SharedWith = {
	name: person.name,
	email: person.email,
	state: 'invited',
	seesMessages: false,
	invitedAt: person.invitedAt,
	expiresAt: '2026-12-08T15:00:00Z'
};

const nobody: RouteVariant = {
	name: 'Share your care, before anybody is invited',
	respond: () => jsonResponse({})
};

const expired: RouteVariant = {
	name: 'Share your care, an expired invite whose email did not arrive',
	respond: () => jsonResponse({ person: { ...waiting, state: 'expired', undelivered: true } })
};

export const fixture: RouteFixture = {
	name: 'Share your care',
	component: Page,
	params: { engagementId: 'engagement-1' },
	url: 'https://example.test/portal/engagements/engagement-1/share-care',
	pageData: { practiceName: 'Riverside Doula Collective', practiceTimezone: 'America/New_York', offersBirthPlan: true },
	respond: () => jsonResponse({ person }),
	readyText: 'Share your care',
	variants: [nobody, expired]
};
