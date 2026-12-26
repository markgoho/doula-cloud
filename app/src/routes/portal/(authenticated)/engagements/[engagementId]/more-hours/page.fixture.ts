/*
 * Hours a Client is asked to agree to (#4284), as the continuum check sees
 * them: the longest hours and prices the BFF takes, at both rates.
 */
import type { AddedHours } from '#lib/addedHours.js';
import type { Contract } from '#lib/contract.js';
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import { contract as signed } from '../contract/page.fixture.js';
import Page from './+page.svelte';

export const waiting: AddedHours = {
	id: 'added-1',
	state: 'waiting',
	minutes: 7215,
	overnightMinutes: 6240,
	hourlyCents: 4500,
	overnightHourlyCents: 5500,
	amountCents: 1_113_125,
	contractAmountBeforeCents: 1_113_125,
	contractAmountAfterCents: 2_226_250,
	added: { at: '2026-12-22T15:00:00Z', by: '' },
	terms: [
		{ label: 'Hours, daytime', value: '120.25 hours at $45.00 an hour' },
		{ label: 'Hours, overnight', value: '104 hours at $55.00 an hour' },
		{ label: 'Price of these hours', value: '$11,131.25' },
		{ label: 'Your contract price before', value: '$11,131.25' },
		{ label: 'Your new contract price', value: '$22,262.50' }
	]
};

export const agreed: AddedHours = {
	...waiting,
	state: 'agreed',
	agreed: { at: '2026-12-23T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' }
};

export const contract: Contract = { ...signed, status: 'signed', hasSignedPdf: true, amountCents: 1_113_125, addedHours: [waiting] };

export const contractAfter: Contract = { ...contract, amountCents: 2_226_250, addedHours: [agreed] };

// Care at one price (ADR-0090), described in as many words as the BFF takes.
export const atOnePrice: AddedHours = {
	id: 'added-3',
	state: 'waiting',
	description: 'Five more visits of three hours each over the ten weeks after the birth, with help at night on two of them, and messages with your doula every day until the last visit is done and everything is settled',
	amountCents: 90_000,
	contractAmountBeforeCents: 1_113_125,
	contractAmountAfterCents: 1_203_125,
	added: waiting.added,
	terms: [
		{ label: "What's added", value: 'Five more visits of three hours each over the ten weeks after the birth, with help at night on two of them, and messages with your doula every day until the last visit is done and everything is settled' },
		{ label: 'Price of this care', value: '$900.00' },
		{ label: 'Your contract price before', value: '$11,131.25' },
		{ label: 'Your new contract price', value: '$12,031.25' }
	]
};

export const carePackage: RouteVariant = {
	name: 'More care, at one price',
	respond: () => jsonResponse({ ...contract, addedHours: [atOnePrice] })
};

export const nothingWaiting: RouteVariant = {
	name: 'More care, with none waiting',
	respond: () => jsonResponse({ ...contract, addedHours: [] })
};

export const fixture: RouteFixture = {
	name: 'More care',
	component: Page,
	params: { engagementId: 'engagement-1' },
	url: 'https://example.test/portal/engagements/engagement-1/more-hours',
	pageData: { practiceName: 'Riverside Doula Collective', practiceTimezone: 'America/New_York' },
	respond: () => jsonResponse(contract),
	readyText: 'More care',
	variants: [carePackage, nothingWaiting]
};
