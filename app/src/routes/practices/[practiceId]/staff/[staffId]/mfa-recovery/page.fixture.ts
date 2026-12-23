/*
 * Owner vouching, as the continuum check sees it (#595, #694).
 *
 * This screen makes two calls on mount and reads a different thing out of
 * each -- the roster, for the Staff member this page is about, and the
 * signed-in person's own session, for the address the code will actually
 * arrive at. So `respond` forks on the path rather than answering one
 * body to both.
 *
 * The content is hostile on the two axes that decide this screen's width
 * (#537): the Staff member's name is the repo's hyphenated
 * double-barreled one, and the Owner's own address is a long one, since
 * every sentence here embeds one or the other and the warning embeds
 * both.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { SessionInfo } from '#lib/landing.js';
import { session as accountSession } from '../../../../../(person)/account/page.fixture.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import Page from './+page.svelte';

/**
The Membership the Owner's own screen is drawn against.
*/
export const ownerSession = {
	practiceId: 'practice-1',
	staffId: 'staff-1',
	practiceName: 'Riverside Doula Collective',
	roles: ['owner'],
	isContractor: false
};

export const roster = {
	members: [
		{
			staffId: 'staff-2',
			name: 'Persephone Ochieng-Whitfield',
			email: 'persephone.ochieng-whitfield@highland-midwifery-group.example.org',
			roles: ['doula'],
			employmentType: 'contractor',
			workState: 'CA',
			workStateReportedAt: '2025-05-04T12:00:00Z'
		}
	],
	invitations: { items: [], hasMore: false }
};

export const session: SessionInfo = {
	...accountSession,
	email: 'anne-marie.ochieng-whitfield@riverside-doula-collective.example.org',
	npi: '',
	certification: '',
	secondFactor: true
};

/*
 * The other screen this route renders (#913). About an Owner, an Admin
 * meets a notice saying who can do this in place of the whole page
 * (#4250), so it is a branch the sweep has to measure rather than a strict
 * subset it can infer.
 */
export const asAdminOnAnOwner: RouteVariant = {
	name: 'Vouching for an Owner, as an Admin who cannot',
	pageData: { session: { ...ownerSession, roles: ['admin'] } },
	respond: (path: string) =>
		jsonResponse(
			path.startsWith('/api/staff/session')
				? session
				: { ...roster, members: roster.members.map((member) => ({ ...member, roles: ['owner'] })) }
		)
};

/*
 * An Owner whose own session shows no second factor (#1532). Vouching
 * needs one, so the button gives way to a notice naming that, with the
 * Staff member's hostile name in it, and a link to enrollment -- a tree
 * no other session draws.
 */
export const ownerWithoutSecondFactor: RouteVariant = {
	name: 'Owner vouching, as an Owner with no second factor',
	pageData: { session: { ...ownerSession, secondFactor: false } }
};

export const fixture: RouteFixture = {
	name: 'Owner vouching for a locked-out Staff member',
	component: Page,
	params: { practiceId: 'practice-1', staffId: 'staff-2' },
	url: 'https://example.test/practices/practice-1/staff/staff-2/mfa-recovery',
	pageData: { session: ownerSession },
	variants: [asAdminOnAnOwner, ownerWithoutSecondFactor],
	respond: (path: string) =>
		jsonResponse(path.startsWith('/api/staff/session') ? session : roster),
	readyText: 'Help Persephone Ochieng-Whitfield sign in again'
};
