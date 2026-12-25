import { defined } from '#testing/defined.js';
/*
 * The color question, as the continuum check sees it (#4589): about one of a
 * 14-doula agency's Doulas, so the colors carry the names of the others who
 * have them, several on one.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture } from '../../../../../routeFixture.js';
import { TYPICAL_STAFF } from '../../../../../typicalAgency.js';
import { fixture as rosterFixture, noNpiRoster } from '../../page.fixture.js';
import Page from './+page.svelte';

export const doula = defined(noNpiRoster.members[3]);
export const picked = defined(noNpiRoster.members[2]);

export const colorRoster = {
	...noNpiRoster,
	members: [
		...noNpiRoster.members.map((member) => (member === picked ? { ...member, color: 'plum' } : member)),
		...TYPICAL_STAFF.slice(4).map((member) => ({ ...member, roles: [...member.roles], workStateReportedAt: '2026-09-08T15:00:00Z', hasNpi: true }))
	]
};

export const fixture: RouteFixture = {
	name: 'The color question',
	component: Page,
	params: { practiceId: 'practice-1', staffId: doula.staffId },
	url: `https://example.test/practices/practice-1/staff/${doula.staffId}/color`,
	pageData: rosterFixture.pageData,
	respond: () => jsonResponse(colorRoster),
	readyText: `Choose a color for ${doula.name}`
};
