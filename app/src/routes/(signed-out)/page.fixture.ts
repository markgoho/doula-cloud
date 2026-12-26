/*
 * The root landing screen, as the continuum check sees it (#595).
 *
 * `+page.ts`'s own `load` decides which of three shapes `data` takes;
 * the fixture skips straight to the one with a Practice's own free text
 * in it -- the staff picker, where each membership names a Practice.
 * `practiceName` carries #530's own URL rather than this ticket's own
 * invention, since a Practice's registered name is exactly the value
 * that broke a grid track there.
 */
import { CARE_HEADING, NO_CARE_HEADING } from '#lib/clientRegister.js';
import type { RootLanding } from './+page.js';
import { bindPage, type RouteFixture, type RouteVariant } from '../routeFixture.js';
import Page from './+page.svelte';

// Narrowed to the one shape this fixture describes, rather than the full
// `RootLanding` union, so a spread of it can only ever be a staff picker.
//
// Two Memberships (#2027): `+page.ts` redirects straight through when
// there is one, so the picker never renders with fewer, and each door's
// line now prints the roles held there. One row carries #530's name with
// every role (the longest line), the other a short name with one role; a
// Membership always holds at least one (GLOSSARY.md).
export const data: Extract<RootLanding, { type: 'staff-picker' }> = {
	type: 'staff-picker',
	person: { firstName: 'Margaretha', lastName: 'Vandenberghe', email: 'margaretha.vandenberghe@northshore-midwifery-collective.example' },
	memberships: [
		{
			practiceId: 'practice-1',
			practiceName: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
			roles: ['owner', 'admin', 'doula'],
			employmentType: 'employee', timezone: 'America/New_York', onCallChangesAt: '08:00'
		},
		{ practiceId: 'practice-2', practiceName: 'Hilltop Doulas', roles: ['doula'], employmentType: 'contractor', timezone: 'America/New_York', onCallChangesAt: '08:00' }
	]
};

/*
 * The portal's Engagement chooser (#2027, the audit's F-A-10): a second
 * tree the sweep never mounted. Two Engagements, since `+page.ts` goes
 * straight through with one: a hostile Practice name on an ongoing one,
 * beside a short one whose care has ended, so both status lines show, and one
 * that is somebody else's care, shared (#4243). The hostile name carries the
 * "Last opened" mark, so the sweep sees the two wrap together.
 */
export const portalPickerData: Extract<RootLanding, { type: 'portal-picker' }> = {
	type: 'portal-picker',
	signInAddress: 'margaretha.vandenberghe@northshore-midwifery-collective.example',
	engagements: [
		{
			engagementId: 'engagement-1',
			practiceName: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
			status: 'active',
			createdAt: '2026-01-15T20:00:00Z',
			practiceTimezone: 'America/New_York',
			dueDate: '2027-03-04',
			kind: 'birth',
			isLastOpened: true
		},
		{
			engagementId: 'engagement-2',
			practiceName: 'Hilltop Doulas',
			status: 'completed',
			createdAt: '2026-03-12T20:00:00Z',
			practiceTimezone: 'America/New_York',
			isLastOpened: false
		},
		{
			engagementId: 'engagement-3',
			practiceName: 'Rooted Birth Collective',
			status: 'active',
			createdAt: '2026-05-12T20:00:00Z',
			practiceTimezone: 'America/New_York',
			careOf: 'Anne-Marie Ochieng-Whitfield',
			isLastOpened: false
		}
	]
};

const portalPicker: RouteVariant = {
	name: 'The root landing screen (portal picker)',
	component: bindPage(Page, { data: portalPickerData }),
	readyText: CARE_HEADING
};

/*
 * #1645: the signed-out state is a different Template from the other
 * three (`LandingPage`, two panels and three doors), so it is its own
 * screen to sweep. Every word on it is fixed product copy and none is a
 * Practice's own, so there is no hostile value to choose; the greeting is
 * whichever the clock gives when the sweep runs, and the four differ in
 * length by less than the space the display step already wraps in.
 */
export const signedOutData = { type: 'signed-out' } as const satisfies RootLanding;

export const signedOut = {
	name: 'The root landing screen (signed out)',
	component: bindPage(Page, { data: signedOutData }),
	readyText: 'Sign in'
} as const satisfies RouteVariant;

export const fixture: RouteFixture = {
	name: 'The root landing screen (staff picker)',
	params: {},
	url: 'https://example.test/',
	component: bindPage(Page, { data }),
	readyText: 'Choose a Practice',
	// #1116: the fourth shape `data` takes is not a picker with nothing in
	// it but a state of its own -- its own heading, two paragraphs and a
	// button, none of which the staff picker above renders. A tree the
	// continuum check never mounts is a tree measured at no width, so it
	// is declared here rather than left to the unit spec alone.
	variants: [
		{
			name: 'The root landing screen (a Portal Account with no care set up)',
			component: bindPage(Page, { data: { type: 'portal-picker', engagements: [], signInAddress: 'tasha.bell@example.test' } satisfies RootLanding }),
			readyText: NO_CARE_HEADING
		},
		portalPicker,
		signedOut
	]
};
