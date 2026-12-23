/*
 * The Urgent calls screen, as the continuum check sees it (#3933). The line
 * is at its limit and has no space to break at. An Owner and an Admin draw
 * one tree; a Doula draws a plain notice, so that one is declared too (#913).
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { UrgentCalls } from '#lib/urgentCalls.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const setting: UrgentCalls = {
	phone: '+15855550142',
	line: 'contractions-every-five-minutes-for-an-hour-or-waters-breaking-or-heavy-bleeding',
	lastChanged: { by: 'Marguerite Ashworth-Delacroix-Whitfield', at: '2026-12-20T15:00:00Z' }
};

export const asDoula: RouteVariant = {
	name: 'Urgent calls, as a Doula',
	pageData: practiceSession(['doula'])
};

export const fixture: RouteFixture = {
	name: 'Urgent calls',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/urgent-calls',
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse(setting),
	readyText: 'Urgent calls',
	variants: [asDoula]
};
