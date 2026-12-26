/*
 * TOTP enrollment, as the continuum check sees it (#595). On mount this
 * screen probes `/api/staff/session` for the email to re-authenticate
 * with (its own header comment explains why) -- the fixture answers that
 * probe rather than leaving the screen on a step it can never reach.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { SessionInfo } from '#lib/landing.js';
import type { RouteFixture } from '../../../routeFixture.js';
import { resetAccountSession } from '../../session.svelte.js';
import Page from './+page.svelte';

// jscpd:ignore-start -- a signed-in session body, restated by each screen that probes /api/staff/session; the account fixture's carries hostile content these do not need
const session: SessionInfo = {
	memberships: [{ practiceId: 'practice-1', practiceName: 'Riverside Doulas', roles: ['owner'], employmentType: 'employee', timezone: 'America/New_York', onCallChangesAt: '08:00' }],
	lastPracticeId: undefined,
	staffId: 'staff-1',
	name: 'Anne-Marie Ochieng-Whitfield',
	firstName: 'Anne-Marie',
	lastName: 'Ochieng-Whitfield',
	email: 'anne-marie@example.test',
	workState: 'NY',
	workStateReportedAt: '2026-01-01T00:00:00Z',
	npi: '',
	certification: '',
	phone: '',
	secondFactor: false,
	soleOwner: false
};
// jscpd:ignore-end

export const fixture: RouteFixture = {
	name: 'TOTP enrollment',
	component: Page,
	params: {},
	url: 'https://example.test/mfa/enroll',
	beforeMount: resetAccountSession,
	respond: () => jsonResponse(session),
	readyText: 'Set up two-factor authentication'
};
