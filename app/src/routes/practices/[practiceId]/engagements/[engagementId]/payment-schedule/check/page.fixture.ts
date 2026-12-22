/*
 * The payment schedule before it is created (#3939). The variant is a Client
 * who has not set up sign-in, so gets no email.
 */
import { holdSchedule } from '#lib/paymentSchedule.js';
import type { RouteFixture } from '../../../../../../routeFixture.js';
import { draft, engagement, fixture as parts } from '../page.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The payment schedule check screen',
	component: Page,
	params: parts.params,
	url: `${parts.url}/check`,
	props: { data: engagement },
	pageData: parts.pageData,
	readyText: 'Check the payment schedule',
	beforeMount: () => holdSchedule(draft),
	variants: [
		{
			name: 'The payment schedule check screen, for a Client who has not signed in',
			props: { data: { ...engagement, clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'bounced', clientEmailSuppressed: true } }
		}
	]
};
