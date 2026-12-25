import { holdSchedule } from '#lib/paymentSchedule.js';
import { bindPage, type RouteFixture } from '../../../../../../routeFixture.js';
import { draft, engagement, fixture as parts } from '../page.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The payment schedule check screen',
	params: parts.params,
	url: `${parts.url}/check`,
	component: bindPage(Page, { data: engagement }),
	pageData: parts.pageData,
	readyText: 'Check the payment schedule',
	beforeMount: () => holdSchedule(draft),
	variants: [
		{
			name: 'The payment schedule check screen, for a Client who has not signed in',
			component: bindPage(Page, { data: { ...engagement, clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'bounced', clientEmailSuppressed: true } })
		}
	]
};
