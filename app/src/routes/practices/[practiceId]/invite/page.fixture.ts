/*
 * Inviting a Staff member, as the continuum check sees it (#595).
 *
 * A blank form with no fetch on mount -- the address a Practice types in
 * never round-trips back onto this screen (only the confirmation notice
 * echoes it, after a submit the sweep never simulates).
 *
 * A Doula's page is another tree, a notice saying who can invite in
 * place of the form (#4167), so it is declared. An Admin's is this form
 * without the Owner role (#4250), a strict subset, so it is not a variant.
 */
import type { RouteFixture, RouteVariant } from '../../../routeFixture.js';
import { fixture as rosterFixture } from '../staff/page.fixture.js';
import Page from './+page.svelte';

const { session } = rosterFixture.pageData as { session: Record<string, unknown> };

export const asAdmin: RouteVariant = {
	name: 'Inviting a Staff member, as an Admin',
	pageData: { session: { ...session, roles: ['admin'] } }
};

export const asDoula: RouteVariant = {
	name: 'Inviting a Staff member, as a Doula who cannot',
	pageData: { session: { ...session, roles: ['doula'] } }
};

export const fixture: RouteFixture = {
	name: 'Inviting a Staff member',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/invite',
	pageData: rosterFixture.pageData,
	variants: [asDoula],
	readyText: 'Invite a Staff member'
};
