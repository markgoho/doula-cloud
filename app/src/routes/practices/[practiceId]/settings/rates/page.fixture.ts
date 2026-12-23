/*
 * The Rates screen, as the continuum check sees it (#966).
 *
 * A postpartum rate left unset, alongside a birth rate that is set, is
 * the hostile case ADR-0025 asks a fixture to realize: #966's AC that a
 * Practice with no rate set is a valid state, so the continuum sweep
 * measures the screen with one field blank rather than only the tidy
 * both-filled case.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RatesResponse } from '#lib/rates.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const rates: RatesResponse = {
	rates: [
		{ kind: 'birth', amountCents: 250_000 },
		{ kind: 'postpartum' }
	],
	postpartumHours: {}
};

export const allWays: RouteVariant = {
	name: 'Rates, sold every way',
	respond: () =>
		jsonResponse({
			rates: [
				{ kind: 'birth', amountCents: 1_250_000 },
				{ kind: 'postpartum', amountCents: 1_180_000 }
			],
			postpartumHours: { includedMinutes: 750, hourlyCents: 14_500, overnightHourlyCents: 15_550 }
		} satisfies RatesResponse)
};

export const engagementId = '3f2b8c1e-5d4a-4b6f-9e7c-0a1b2c3d4e5f';

export const fromContract: RouteVariant = {
	name: 'Rates, from a Contract with no rate',
	url: `https://example.test/practices/practice-1/settings/rates?engagement=${engagementId}`,
	respond: (path) =>
		jsonResponse(path.endsWith(`/engagements/${engagementId}`) ? { clientName: 'Wilhelmina-Alexandria' } : rates)
};

export const asContractor: RouteVariant = {
	name: 'Rates, as a contractor',
	pageData: { session: { ...practiceSession(['doula']).session, isContractor: true } }
};

export const fixture: RouteFixture = {
	name: 'Rates',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/rates',
	pageData: practiceSession(['owner']),
	respond: () => jsonResponse(rates),
	readyText: 'Rates',
	variants: [fromContract, allWays, asContractor]
};
