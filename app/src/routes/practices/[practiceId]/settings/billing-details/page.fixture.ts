/*
 * The Billing details screen, as the continuum check sees it (#3390).
 * Every field holds a long value, the hostile case ADR-0025 asks for. The
 * screen renders the form for an Owner or Admin and a plain notice for
 * anyone else, so it declares the Doula's tree too (#913).
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { PracticeBilling } from '#lib/practiceBilling.js';
import { billsMedicaid, practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const billing: PracticeBilling = {
	billingName: 'Riverside Birth, Postpartum and Lactation Support Collective of the Finger Lakes Region LLC',
	addressLine1: '1200 Extraordinarily Long Boulevard Northeast, Building C',
	addressLine2: 'Suite 4100, Attention: Billing and Insurance Reimbursement Office',
	addressLocality: 'Canandaigua-on-the-Lake',
	addressRegion: 'New York',
	addressPostalCode: '14424-1234',
	phone: '+1 (585) 555-0100 ext. 12345',
	ein: '123456789',
	npi: '1234567893'
};

export const asDoula: RouteVariant = {
	name: 'Billing details, as a Doula',
	pageData: practiceSession(['doula'], billsMedicaid)
};

export const asOwnerWithMedicaidBillingOff: RouteVariant = {
	name: 'Billing details, as an Owner with Medicaid billing off',
	pageData: practiceSession(['owner'])
};

export const fixture: RouteFixture = {
	name: 'Billing details',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/billing-details',
	pageData: practiceSession(['owner'], billsMedicaid),
	respond: () => jsonResponse(billing),
	readyText: 'Billing details',
	variants: [asDoula, asOwnerWithMedicaidBillingOff]
};
