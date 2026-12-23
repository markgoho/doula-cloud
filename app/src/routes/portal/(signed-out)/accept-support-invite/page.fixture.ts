/*
 * A person a Client invited opens the link (#4243), as the continuum check
 * sees it (#595). Nothing is fetched until Continue.
 */
import type { RouteFixture, RouteVariant } from '../../../routeFixture.js';
import Page from './+page.svelte';

export const linkNotComplete: RouteVariant = {
	name: 'Accepting an invite to someone else\'s care, from a link that is not complete',
	url: 'https://example.test/portal/(signed-out)/accept-support-invite'
};

export const fixture: RouteFixture = {
	name: 'Accepting an invite to someone else\'s care',
	component: Page,
	params: {},
	url: 'https://example.test/portal/(signed-out)/accept-support-invite#token=invite-token-1',
	readyText: 'Accept your invite',
	variants: [linkNotComplete]
};
