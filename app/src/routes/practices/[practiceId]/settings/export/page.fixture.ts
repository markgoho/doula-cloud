/*
 * Download your data, as the continuum check sees it (#3617).
 *
 * Three trees: the Owner's download, the Owner's who has no second factor
 * (the BFF refuses the archive without one, #1532, so the screen says so in
 * place of a link), and anyone else's, a notice. The Admin's is the
 * Doula's exactly, so it is left out on purpose.
 */
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const withoutSecondFactor: RouteVariant = {
	name: 'Download your data, as an Owner with no second factor',
	pageData: practiceSession(['owner'], { secondFactor: false })
};

export const asDoula: RouteVariant = {
	name: 'Download your data, as a Doula',
	pageData: practiceSession(['doula'])
};

export const fixture: RouteFixture = {
	name: 'Download your data',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/export',
	pageData: practiceSession(['owner']),
	respond: () => new Response('{}'),
	readyText: 'Download your data',
	variants: [withoutSecondFactor, asDoula]
};
