/*
 * The Claim charges screen, as the continuum check sees it (#3705). One
 * charge at its widest with every modifier a line can carry, one not set.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ClaimCharge } from '#lib/claimCharges.js';
import { chargeRule } from '#testing/claimRules.js';
import type { RouteFixture } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const charges: ClaimCharge[] = [
	{ procedureCode: 'T1032', modifiers: ['HD', 'TS', 'U7', 'U8'], unit: '15-minute', amountCents: 9_999_999 },
	{ procedureCode: 'T1033', modifiers: [], unit: 'birth' }
];

export const fixture: RouteFixture = {
	name: 'Claim charges',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/claim-charges',
	respond: () => jsonResponse({ charges, rules: [chargeRule] }),
	readyText: 'Claim charges'
};
