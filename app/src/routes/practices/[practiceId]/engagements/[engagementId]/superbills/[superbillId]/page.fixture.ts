/*
 * The Superbill prepare screen (#3392), as the continuum check sees it.
 * `props.data` restates what `+page.ts` returns, the Engagement summary;
 * the draft itself is fetched after mount, so `respond` answers that read.
 * The lines are hostile on purpose: a long doula name, a long Client name,
 * a charge too wide for a narrow card, and a draft over what was paid.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture } from '../../../../../../routeFixture.js';
import type { SuperbillDraft, SuperbillLine } from '../superbill.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

const clientDisplayName = 'Anne-Marie Ochieng-Whitfield';

const longDoula = 'Persephone Abernathy-Castellanos of the Finger Lakes';

const line = (index: number, overrides: Partial<SuperbillLine> = {}): SuperbillLine => ({
	lineId: `line-${index}`,
	visitId: `visit-${index}`,
	serviceDate: `2027-03-${String(index + 1).padStart(2, '0')}`,
	serviceType: 'prenatal',
	procedureCode: 'T1032',
	modifier: undefined,
	minutes: 70,
	units: 4,
	placeOfService: '12',
	diagnosisCode: 'Z32.2',
	chargeCents: 9_999_999,
	staffId: 'staff-1',
	staffName: longDoula,
	...overrides
});

export const draft: SuperbillDraft = {
	superbillId: 'superbill-1',
	engagementId: 'engagement-1',
	status: 'draft',
	reference: undefined,
	createdAt: '2027-03-20T16:00:00Z',
	lines: [
		line(1),
		line(2, { serviceType: 'labor_and_birth', procedureCode: 'T1033', placeOfService: '21', units: 1, minutes: undefined, modifier: 'U1' }),
		line(3, { serviceType: 'postpartum', diagnosisCode: 'Z39.2', visitId: undefined, staffId: undefined, staffName: undefined })
	],
	amountPaidCents: 450_000,
	onLinesCents: 29_999_997,
	onOtherSuperbillsCents: 0,
	leftCents: -29_549_997
};

export const emptyDraft: SuperbillDraft = {
	...draft,
	lines: [],
	amountPaidCents: 0,
	onLinesCents: 0,
	leftCents: 0
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Superbill prepare screen',
	component: Page,
	params: { practiceId: 'practice-1', engagementId: 'engagement-1', superbillId: 'superbill-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/superbills/superbill-1',
	props: {
		data: {
			engagementId: 'engagement-1',
			clientId: 'client-1',
			clientName: 'Anne-Marie',
			clientDisplayName,
			status: 'active',
			createdAt: '2026-08-01T00:00:00Z',
			dueDate: '2027-03-01',
			statusMoves: ['completed']
		}
	},
	respond: (path) => {
		if (path.endsWith('/superbills/superbill-1')) return jsonResponse(draft);
		throw new Error(`superbill fixture: unmatched fetch path ${path}`);
	},
	readyText: `Superbill for ${clientDisplayName}`,
	variants: [
		{
			name: 'The Superbill prepare screen, with no lines',
			respond: (path) => {
				if (path.endsWith('/superbills/superbill-1')) return jsonResponse(emptyDraft);
				throw new Error(`superbill fixture: unmatched fetch path ${path}`);
			}
		}
	]
};
