/*
 * The Website settings screen, as the continuum check sees it (#595).
 *
 * A `mode: 'hosted'` Practice that has already answered lands on the
 * "saved" step, whose `SummaryList` shows exactly the free text this
 * screen collects: what she offers and her cancellation policy each
 * carry #530's own URL, since a Practice could paste a referral link
 * into either.
 *
 * Two sessions, three trees (#928). `isOwnerOrAdmin` decides three things here, and one of
 * them is additive: a Doula reads a Notice in the saved frame, under
 * the answers an Owner or an Admin has a Change on, saying who changes the
 * setting (#1971). The other two only withhold: each row's Change (#2047), and, for a
 * Practice that has not answered, the questions themselves (#1968), so a
 * Doula never meets a Save or Publish page she cannot press. That
 * undeclared Doula tree draws a sentence no other branch draws ("Not
 * answered yet"), so it is swept as its own variant (#1971) rather than
 * taken as a subset of the answered one. An Admin's tree is the Owner's.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { PracticeWebsite } from '#lib/website.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const website: PracticeWebsite = {
	mode: 'hosted',
	ownUrl: '',
	serviceDescription: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
	cancellationPolicy: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
	updatedBy: 'Anne-Marie Ochieng-Whitfield',
	updatedAt: '2026-08-01T00:00:00Z',
	pageState: 'live',
	pageCheckedAt: '2026-08-01T00:00:00Z',
	pageCheckDetail: '',
	pageUrl: 'https://doula.cloud/p/riverside-doula-collective'
};

/*
 * A Doula. She reads the same saved
 * answers -- the two pasted URLs above are hers to read as much as the
 * Owner's -- with the Change button gone and a Notice in its place,
 * so this branch inherits `respond` deliberately rather than by omission.
 * Its own new line is that Notice, which is this repo's copy.
 */
export const asDoula: RouteVariant = {
	name: 'The Website settings screen, as a Doula',
	pageData: practiceSession(['doula'])
};

/*
 * A Practice that has not answered yet, as the server sends it: every
 * field empty, `mode: 'undeclared'`.
 */
export const undeclaredWebsite: PracticeWebsite = {
	mode: 'undeclared',
	ownUrl: '',
	serviceDescription: '',
	cancellationPolicy: '',
	updatedBy: '',
	updatedAt: '',
	pageState: '',
	pageCheckedAt: '',
	pageCheckDetail: '',
	pageUrl: ''
};

/*
 * A Doula at a Practice that has not answered (#1968, #1971). No Owner or
 * Admin reaches this tree: with no answer they are on the questions.
 * Its own `respond`, since the unanswered body is the branch's whole point.
 */
export const asDoulaUnanswered: RouteVariant = {
	name: 'The Website settings screen, as a Doula, not answered yet',
	pageData: practiceSession(['doula']),
	respond: () => jsonResponse(undeclaredWebsite)
};

export const fixture: RouteFixture = {
	name: 'The Website settings screen, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/website',
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse(website),
	readyText: 'Website',
	variants: [asDoula, asDoulaUnanswered]
};
