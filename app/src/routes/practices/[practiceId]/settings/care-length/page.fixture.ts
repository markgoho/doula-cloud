/*
 * The Length of care screen, as the continuum check sees it (ADR-0090). An
 * Owner and an Admin draw one tree; a Doula draws a plain notice, so that one
 * is declared too (#913).
 */
import type { CareLength } from '#lib/careLength.js';
import { jsonResponse } from '#lib/testResponse.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const setting: CareLength = {
	birthWeeks: 6,
	postpartumWeeks: 26,
	lastChanged: { by: 'Marguerite Ashworth-Delacroix-Whitfield', at: '2026-12-20T15:00:00Z' }
};

export const asDoula: RouteVariant = {
	name: 'Length of care, as a Doula',
	pageData: practiceSession(['doula'])
};

export const fixture: RouteFixture = {
	name: 'Length of care',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/care-length',
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse(setting),
	readyText: 'Length of care',
	variants: [asDoula]
};
