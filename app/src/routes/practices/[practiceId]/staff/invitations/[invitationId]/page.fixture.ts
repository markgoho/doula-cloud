/*
 * The change page of a pending invitation, as the continuum check sees it
 * (#3762): the roster's live invitation, under an address with no break in
 * it that is longer than a 320px line. An Admin's page on an Owner's
 * invitation is another tree, a notice saying who can change it (#4250), so
 * it is declared; on any other it is this one without the Owner role.
 */
import { jsonResponse } from '#lib/testResponse.js';
import { defined } from '#testing/defined.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import { fixture as rosterFixture, roster } from '../../page.fixture.js';
import Page from './+page.svelte';

const { session } = rosterFixture.pageData as { session: Record<string, unknown> };

export const invitation = {
	...defined(roster.invitations.items[0]),
	address: 'bartholomew.wolfeschlegelsteinhausenbergerdorff@example.test'
};

export const asAdmin: RouteVariant = {
	name: 'The change page of a pending invitation, as an Admin',
	pageData: { session: { ...session, roles: ['admin'] } }
};

export const ownersInvitation = { ...invitation, roles: ['owner'] };

export const asAdminOnAnOwners: RouteVariant = {
	...asAdmin,
	name: "The change page of an Owner's pending invitation, as an Admin who cannot change it",
	respond: () => jsonResponse({ ...roster, invitations: { items: [ownersInvitation], hasMore: false } })
};

export const fixture: RouteFixture = {
	name: 'The change page of a pending invitation',
	component: Page,
	params: { practiceId: 'practice-1', invitationId: invitation.invitationId },
	url: `https://example.test/practices/practice-1/staff/invitations/${invitation.invitationId}`,
	pageData: rosterFixture.pageData,
	variants: [asAdminOnAnOwners],
	respond: () => jsonResponse({ ...roster, invitations: { items: [invitation], hasMore: false } }),
	readyText: 'Change invitation'
};
