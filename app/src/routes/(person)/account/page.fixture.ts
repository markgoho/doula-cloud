/*
 * Your account, as the continuum check sees it (#595).
 *
 * The summary's Name row echoes the signed-in Staff member's own name,
 * so this carries #537's vocabulary the same way the two existing fixtures
 * do -- a hyphenated double-barreled name, since that is what a person
 * actually types into a name field, unlike the URL vocabulary that fits
 * a Practice's own free-text fields.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { SessionInfo } from '#lib/landing.js';
import type { RouteFixture, RouteVariant } from '../../routeFixture.js';
import { resetAccountSession } from '../session.svelte.js';
import Page from './+page.svelte';

export const session: SessionInfo = {
	memberships: [{ practiceId: 'practice-1', practiceName: 'Riverside Doula Collective', roles: ['owner'], employmentType: 'employee', timezone: 'America/New_York', onCallChangesAt: '08:00' }],
	lastPracticeId: 'practice-1',
	staffId: 'staff-1',
	name: 'Anne-Marie Ochieng-Whitfield',
	firstName: 'Anne-Marie',
	lastName: 'Ochieng-Whitfield',
	email: 'anne-marie@example.test',
	workState: 'NY',
	workStateReportedAt: '2026-01-01T00:00:00Z',
	npi: '1234567893',
	certification:
		'Certified Birth Doula (CD(DONA)), DONA International, and Postpartum Doula Certification, Doulas of North America, renewed through 2028',
	phone: '+15855550142',
	secondFactor: false,
	soleOwner: false
};

/**
The page's reads: who is signed in, and whether the address is verified.
*/
const answering =
	(held: SessionInfo, isEmailVerified = true) =>
	(path: string) =>
		jsonResponse(path.includes('/identity') ? { email: held.email, firstName: held.firstName, lastName: held.lastName, emailVerified: isEmailVerified } : held);

/*
 * The other screen this route renders (#694). Two of its sections branch
 * on facts the session carries, and the base fixture above realizes
 * neither: a person with no second factor is offered enrollment rather
 * than removal, and a person who is not a Practice's sole Owner is
 * offered no recovery codes at all. This is the branch that has both --
 * the widest the screen ever gets, and the only one where the Recovery
 * codes section exists to be measured.
 */
export const soleOwnerSession: SessionInfo = { ...session, secondFactor: true, soleOwner: true };

export const asSoleOwnerWithSecondFactor: RouteVariant = {
	name: 'Your account, as a sole Owner who has a second factor',
	respond: answering(soleOwnerSession)
};

export const asWithoutNPI: RouteVariant = {
	name: 'Your account, with no NPI, certification or phone number given, and the address not verified',
	respond: answering({ ...session, npi: '', certification: '', phone: '' }, false)
};

export const fixture: RouteFixture = {
	name: 'Your account',
	variants: [asSoleOwnerWithSecondFactor, asWithoutNPI],
	component: Page,
	params: {},
	url: 'https://example.test/account',
	// The session read is memoized across mounts, so each mount forgets it
	// and asks this fixture's own `respond` (#2050).
	beforeMount: resetAccountSession,
	respond: answering(session),
	readyText: 'Your account'
};
