/*
 * The Client portal's Account page (ADR-0089), as the continuum check sees it
 * (#595): a long name and a long address in the rows, and the page of a person
 * the care is shared with, who has the address alone.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import { person } from '../share-care/page.fixture.js';
import { session } from '../sign-in-address/page.fixture.js';
import Page from './+page.svelte';

const pageData = { practiceName: 'Riverside Doula Collective', practiceTimezone: 'America/New_York', offersBirthPlan: true };

export const asSharedWith: RouteVariant = {
	name: 'The Client-portal Account page, as a person the care is shared with',
	pageData: { ...pageData, supportAccess: { id: 'support-1', name: person.name, seesMessages: true } },
	respond: () => jsonResponse(session)
};

export const fixture: RouteFixture = {
	name: 'The Client-portal Account page',
	component: Page,
	params: { engagementId: 'engagement-1' },
	url: 'https://example.test/portal/engagements/engagement-1/account',
	pageData,
	respond: (path) => {
		if (path.endsWith('/session')) return jsonResponse(session);
		if (path.endsWith('/notification-preference')) return jsonResponse({ enabled: false });
		return jsonResponse({ person });
	},
	readyText: 'Account',
	variants: [asSharedWith]
};
