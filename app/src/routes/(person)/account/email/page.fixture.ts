/*
 * Your account's email address question (#1650), as the continuum check sees it.
 * Its current address is read from the same session the summary reads.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture } from '../../../routeFixture.js';
import { session } from '../page.fixture.js';
import Page from './+page.svelte';

export const fixture: RouteFixture = {
	name: 'Your account, changing your email address',
	component: Page,
	params: {},
	url: 'https://example.test/account/email',
	respond: () => jsonResponse(session),
	readyText: 'What is your new email address?'
};
