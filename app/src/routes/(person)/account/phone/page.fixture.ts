import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture } from '../../../routeFixture.js';
import { session } from '../page.fixture.js';
import Page from './+page.svelte';

export const fixture: RouteFixture = {
	name: 'Your account, changing your phone number',
	component: Page,
	params: {},
	url: 'https://example.test/account/phone',
	respond: () => jsonResponse(session),
	readyText: 'What is your phone number?'
};
