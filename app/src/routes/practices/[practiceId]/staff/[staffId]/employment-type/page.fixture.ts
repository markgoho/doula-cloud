import { defined } from '#testing/defined.js';
/*
 * The employment type question, as the continuum check sees it (#2041).
 *
 * The question embeds the hyphenated double-barreled name (#537), and both
 * answers carry a hint. Which one is chosen changes no width, so one
 * Member is enough.
 *
 * An Admin's page here is another tree, since only an Owner changes an
 * Owner (#4250): the question gives way to a notice saying so.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import { fixture as rosterFixture, roster } from '../../page.fixture.js';
import Page from './+page.svelte';

const { session } = rosterFixture.pageData as { session: Record<string, unknown> };
const owner = defined(roster.members[0]);

export const asAdmin: RouteVariant = {
	name: 'The employment type question, about an Owner, as an Admin',
	pageData: { session: { ...session, roles: ['admin'] } },
	readyText: 'Change employment type'
};

export const fixture: RouteFixture = {
	name: 'The employment type question',
	component: Page,
	params: { practiceId: 'practice-1', staffId: owner.staffId },
	url: `https://example.test/practices/practice-1/staff/${owner.staffId}/employment-type`,
	pageData: rosterFixture.pageData,
	variants: [asAdmin],
	respond: () => jsonResponse(roster),
	readyText: `Is ${owner.name} an employee or a contractor?`
};
