/*
 * Where an AI assistant sends a person who wants to connect it (ADR-0086).
 * `load` redirects a person with one Practice, so the chooser always has two.
 */
import { readAssistantRequest } from '#lib/assistants.js';
import { bindPage, type RouteFixture } from '../../routeFixture.js';
import { data as root } from '../page.fixture.js';
import type { ConnectStart } from './+page.js';
import Page from './+page.svelte';

export const search = '?assistant=claude&challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&state=x';
export const request = readAssistantRequest(new URLSearchParams(search))!;

export const choose = { type: 'choose', request, memberships: root.memberships, search } satisfies ConnectStart;

const showing = (data: ConnectStart) => ({ data });

export const fixture: RouteFixture = {
	name: 'Connecting an AI assistant, with two Practices to choose from',
	params: {},
	url: `https://example.test/connect-assistant${search}`,
	component: bindPage(Page, showing(choose)),
	readyText: 'Connect Claude',
	variants: [
		{ name: 'Connecting an AI assistant, as a Doula', component: bindPage(Page, showing({ type: 'not-yours', request })) },
		{ name: 'Connecting an AI assistant, before it is on', component: bindPage(Page, showing({ type: 'not-on', request })) },
		{
			name: 'Connecting an AI assistant, from a broken link',
			component: bindPage(Page, showing({ type: 'bad-link' })),
			readyText: 'Connect an AI assistant'
		}
	]
};
