import { holdSeveralVisits } from '#lib/severalVisits.js';
import type { RouteFixture } from '../../../../../../routeFixture.js';
import { draft, engagement, fixture as days } from '../page.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The several Visits check screen',
	component: Page,
	params: days.params,
	url: `${days.url}/check`,
	props: { data: engagement },
	pageData: days.pageData,
	readyText: 'Check the Visits',
	beforeMount: () => holdSeveralVisits(draft),
	variants: [
		{
			name: 'The several Visits check screen, for a Client who has not signed in',
			props: { data: { ...engagement, clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'bounced' } }
		}
	]
};
