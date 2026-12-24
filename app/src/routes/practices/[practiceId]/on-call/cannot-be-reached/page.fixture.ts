import type { RouteFixture } from '../../../../routeFixture.js';
import { ownerSession, practiceId, respond } from './journeyFixture.js';
import Page from './+page.svelte';

export const fixture: RouteFixture = {
	name: 'Adding time away: which Doula',
	component: Page,
	params: { practiceId },
	url: 'https://example.test/practices/practice-1/on-call/cannot-be-reached',
	pageData: ownerSession,
	respond,
	readyText: 'Who is away?'
};
