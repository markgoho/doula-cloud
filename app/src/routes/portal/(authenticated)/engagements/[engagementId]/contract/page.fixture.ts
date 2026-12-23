/*
 * The Client-portal read-only Contract, as the continuum check sees it
 * (#595).
 *
 * The `<h1>` only renders once the Contract has loaded (see the route's
 * own `{#if contract === null}`/`{:else}` branches), so `readyText`
 * genuinely gates on the fetch. `values.client_name` carries #537's own
 * hyphenated double-barreled name, since a merge field's value is typed
 * by Staff about the Client, the same shape the two existing fixtures
 * already measure.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { Contract } from '#lib/contract.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import Page from './+page.svelte';

export const contract: Contract = {
	id: 'contract-1',
	version: 1,
	engagementId: 'engagement-1',
	status: 'sent',
	hasSignedPdf: false,
	canRemind: false,
	prose: 'This Contract is between {{practice_name}} and {{client_name}} for {{scope_of_service}}.',
	mergeFields: ['practice_name', 'client_name', 'scope_of_service'],
	values: {
		practice_name: 'Riverside Doula Collective',
		client_name: 'Anne-Marie Ochieng-Whitfield',
		scope_of_service: 'Full-spectrum birth doula support'
	}
};

/*
 * The three trees the page branches into (#2037): sent (the disclosure
 * and the signing form), signed (a success Badge and the download), and
 * voided after she signed (a neutral Badge, the Practice's info Notice,
 * and the download she keeps, #1119).
 */
export const asSigned: RouteVariant = {
	name: 'The Client-portal Contract, signed',
	respond: () => jsonResponse({ ...contract, status: 'signed', hasSignedPdf: true })
};

export const asVoided: RouteVariant = {
	name: 'The Client-portal Contract, voided after signing',
	respond: () => jsonResponse({ ...contract, status: 'voided', hasSignedPdf: true })
};

export const byTheHour: RouteVariant = {
	name: 'The Client-portal Contract, sold by the hour',
	respond: () =>
		jsonResponse({
			...contract,
			amountCents: 1_113_125,
			postpartumHours: { minutes: 7215, overnightMinutes: 6240, hourlyCents: 4500, overnightHourlyCents: 5500, included: false },
			terms: [
				{ label: 'Postpartum hours, daytime', value: '120.25 hours at $45.00 an hour' },
				{ label: 'Postpartum hours, overnight', value: '104 hours at $55.00 an hour' }
			]
		} satisfies Contract)
};

export const fixture: RouteFixture = {
	name: 'The Client-portal Contract',
	component: Page,
	params: { engagementId: 'engagement-1' },
	url: 'https://example.test/portal/engagements/engagement-1/contract',
	pageData: { practiceName: 'Riverside Doula Collective' },
	respond: () => jsonResponse(contract),
	readyText: 'Contract',
	variants: [asSigned, asVoided, byTheHour]
};
