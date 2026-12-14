/*
 * The request link screen, as the continuum check sees it (#3174).
 *
 * An Owner whose link is on and live, with a long slug: the address and
 * the snippet are each one unbreakable string, which is what the screen
 * has to wrap at 320px.
 *
 * Three branches draw differently. An Admin has the state and the link and
 * no switch. A failed page adds a Notice and a Check again button, and a
 * pending one adds a sentence and the same button; neither shows the link,
 * since the BFF sends none. Each variant carries its own `respond`, a
 * replacement and not a merge, because the extra answer is the branch's
 * whole point.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RequestLink } from '#lib/requestLink.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

const address =
	'https://doula.cloud/p/highland-midwifery-and-postpartum-doula-collective-of-western-new-york/request';

export const live: RequestLink = {
	enabled: true,
	state: 'live',
	pageCheckedAt: '2026-08-01T00:00:00Z',
	pageCheckDetail: '',
	linkUrl: address,
	snippet: `<a href="${address}">Request a consultation</a>`,
	updatedBy: 'Anne-Marie Ochieng-Whitfield',
	updatedAt: '2026-08-01T00:00:00Z',
	forTesting: false
};

export const failed: RequestLink = {
	...live,
	state: 'failed',
	pageCheckDetail: 'the site answered 404 for this page',
	linkUrl: '',
	snippet: ''
};

export const pending: RequestLink = {
	...live,
	state: 'pending',
	pageCheckedAt: '',
	linkUrl: '',
	snippet: ''
};

export const forTesting: RequestLink = {
	...live,
	state: 'pending',
	pageCheckedAt: '',
	linkUrl: '',
	snippet: '',
	forTesting: true
};

export const off: RequestLink = {
	...live,
	enabled: false,
	state: 'off',
	pageCheckedAt: '',
	linkUrl: '',
	snippet: ''
};

export const asAdmin: RouteVariant = {
	name: 'The request link screen, as an Admin',
	pageData: practiceSession(['admin'])
};

export const withFailedPage: RouteVariant = {
	name: 'The request link screen, with a page that could not be loaded',
	respond: () => jsonResponse(failed)
};

export const withPendingPage: RouteVariant = {
	name: 'The request link screen, with a page being published',
	respond: () => jsonResponse(pending)
};

export const withTestPractice: RouteVariant = {
	name: 'The request link screen, for a Practice marked for testing',
	respond: () => jsonResponse(forTesting)
};

export const fixture: RouteFixture = {
	name: 'The request link screen, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/request-link',
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse(live),
	readyText: 'Request link',
	variants: [asAdmin, withFailedPage, withPendingPage, withTestPractice]
};
