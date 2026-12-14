/*
 * Your account's NPI and certification question (#3389), as the continuum
 * check sees it: the fields fill from the same session the summary reads,
 * with a long certification, since it is free text.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture } from '../../../routeFixture.js';
import { session } from '../page.fixture.js';
import Page from './+page.svelte';

export const fixture: RouteFixture = {
	name: 'Your account, changing your NPI and certification',
	component: Page,
	params: {},
	url: 'https://example.test/account/credentials',
	respond: () => jsonResponse(session),
	readyText: 'What are your NPI and certification?'
};
