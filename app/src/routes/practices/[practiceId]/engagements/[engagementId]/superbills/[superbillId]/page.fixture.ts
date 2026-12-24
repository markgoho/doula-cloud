/*
 * The lines are hostile on purpose: a long doula name, a long Client name,
 * a charge too wide for a narrow card, and a draft over what was paid.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { RouteFixture } from '../../../../../../routeFixture.js';
import type { SuperbillDraft, SuperbillLine, SuperbillOptions, VisitLine } from '../superbill.js';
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

const visitLine = (index: number, overrides: Partial<VisitLine> = {}): VisitLine => ({
	visitId: `visit-${index}`,
	serviceDate: `2027-03-${String(index + 1).padStart(2, '0')}`,
	serviceType: 'prenatal',
	procedureCode: 'T1032',
	units: 0,
	placeOfService: '12',
	diagnosisCode: 'Z32.2',
	chargeCents: 0,
	staffId: 'staff-1',
	staffName: longDoula,
	...overrides
});

const birthVisit = visitLine(2, { serviceType: 'labor_and_birth', procedureCode: 'T1033', placeOfService: '21', units: 1 });

export const options: SuperbillOptions = {
	serviceTypes: [
		{ value: 'prenatal', label: 'Prenatal visit' },
		{ value: 'labor_and_birth', label: 'Labor and birth support' },
		{ value: 'postpartum', label: 'Postpartum visit' }
	],
	placesOfService: [
		{ value: '12', label: '12 Home' },
		{ value: '21', label: '21 Inpatient hospital' }
	],
	diagnosisCodes: [
		{ value: 'Z32.2', label: 'Z32.2 Childbirth instruction' },
		{ value: 'Z39.2', label: 'Z39.2 Routine postpartum follow-up' }
	],
	procedureCodes: ['T1032', 'T1033'],
	doulas: [
		{ staffId: 'staff-1', name: longDoula },
		{ staffId: 'staff-2', name: 'Priya Raman' }
	],
	defaults: { serviceType: 'prenatal', procedureCode: 'T1032', placeOfService: '12', diagnosisCode: 'Z32.2' }
};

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
	visitLines: [visitLine(1), birthVisit],
	amountPaidCents: 450_000,
	onLinesCents: 29_999_997,
	onOtherSuperbillsCents: 0,
	leftCents: -29_549_997,
	includeContractPrice: false,
	contractPrice: { priceCents: 999_999_900, notPaidCents: 999_549_900 },
	includeHours: false,
	hours: { terms: [], hasRate: true, gaps: [{ line: 2, detail: 'Not from a Visit, so no hours' }] },
	includeBirthDate: false,
	birthDate: '2027-03-03',
	options
};

export const emptyDraft: SuperbillDraft = {
	...draft,
	lines: [],
	visitLines: [],
	amountPaidCents: 0,
	onLinesCents: 0,
	leftCents: 0
};

export const NO_CONTRACT_PRICE = 'There is no signed Contract, so its price cannot be included.';

export const refusedPriceDraft: SuperbillDraft = { ...draft, includeContractPrice: true, contractPrice: undefined, contractPriceRefusal: NO_CONTRACT_PRICE };

/**
Every line postpartum from a Visit, on a Contract with an overnight rate, both choices made.
*/
export const hoursDraft: SuperbillDraft = {
	...draft,
	lines: [1, 2, 3].map((index) => line(index, { serviceType: 'postpartum', diagnosisCode: 'Z39.2' })),
	includeHours: true,
	hours: {
		terms: [
			{ label: 'Hours given', value: '120 hours 40 minutes, daytime; 88.25 hours overnight' },
			{ label: 'Contract rate', value: '$1,045.00 an hour, daytime; $1,255.00 an hour overnight' }
		],
		hasRate: true,
		gaps: []
	},
	includeBirthDate: true
};

export const noLengthDraft: SuperbillDraft = {
	...hoursDraft,
	hours: { terms: [], hasRate: true, gaps: [{ line: 1, visitId: 'visit-2', detail: 'No length recorded for this Visit' }, { line: 2, visitId: 'visit-3', detail: 'No length recorded for this Visit' }] }
};

export const oneVisitDraft: SuperbillDraft = {
	...draft,
	visitLines: [...draft.visitLines, visitLine(12, { serviceType: 'postpartum', diagnosisCode: 'Z39.2', staffId: 'staff-2', staffName: 'Priya Raman' })]
};

export const severalVisitsDraft: SuperbillDraft = {
	...emptyDraft,
	visitLines: [...oneVisitDraft.visitLines, visitLine(15, { serviceType: 'postpartum', diagnosisCode: 'Z39.2' })]
};

const respondWith = (answer: SuperbillDraft) => (path: string) => {
	if (path.endsWith('/superbills/superbill-1')) return jsonResponse(answer);
	throw new Error(`superbill fixture: unmatched fetch path ${path}`);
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
	respond: respondWith(draft),
	readyText: `Superbill for ${clientDisplayName}`,
	variants: [
		{
			name: 'The Superbill prepare screen, with no lines',
			respond: respondWith(emptyDraft)
		},
		{ name: "The Superbill prepare screen, with a Contract's price that cannot be printed", respond: respondWith(refusedPriceDraft) },
		{ name: 'The Superbill prepare screen, with hours chosen and two Visits with no length', respond: respondWith(noLengthDraft) },
		{ name: 'The Superbill prepare screen, with one Visit not on a line', respond: respondWith(oneVisitDraft) },
		{ name: 'The Superbill prepare screen, with several Visits and no lines', respond: respondWith(severalVisitsDraft) }
	]
};
