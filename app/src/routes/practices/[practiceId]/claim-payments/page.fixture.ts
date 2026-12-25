/*
 * The payer payments screen, as the continuum check sees it (#3477).
 * The deposits are hostile on purpose: a payer name and a Client name too
 * wide for a narrow screen, a plan's long trace number, and a reversal.
 */
import type { ClaimPaymentsPage } from '#lib/claimPayments.js';
import { bindPage, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './ClaimPaymentsScreen.svelte';

const longName = 'Maria-Guadalupe Fernandez-Van der Westhuizen-Oyelaran';
const payer = 'NEW YORK STATE MEDICAID MANAGED CARE PLAN OF THE FINGER LAKES REGION';

export const data: ClaimPaymentsPage = {
	items: [
		{
			id: 'TRN-2027031800000000000000001234567890',
			traceNumber: 'TRN-2027031800000000000000001234567890',
			payerName: payer,
			paidOn: '2027-03-18',
			totalCents: 14_375,
			claims: [
				{ claimId: 'claim-1', engagementId: 'engagement-1', clientName: longName, serviceOn: '2027-03-10', paidCents: 9375, expectedCents: 9375, state: 'paid' },
				{ claimId: 'claim-2', engagementId: 'engagement-2', clientName: 'Nadia Haddad', serviceOn: '2027-03-11', paidCents: 5000, expectedCents: 9375, state: 'paid_in_part' }
			]
		},
		{
			id: 'TRN-2',
			traceNumber: 'TRN-2',
			payerName: 'New York Medicaid',
			paidOn: '2027-03-12',
			totalCents: -4375,
			claims: [{ claimId: 'claim-3', engagementId: 'engagement-1', clientName: 'Hannah Sorensen', serviceOn: '2027-02-01', paidCents: -4375, expectedCents: 9375, state: 'reversed' }]
		},
		{
			id: 'paper:entry-1',
			fromPaper: { enteredByName: 'Anneliese-Marguerite Featherstonehaugh-Oyelaran', enteredOn: '2027-03-15' },
			payerName: 'New York Medicaid',
			paidOn: '2027-03-09',
			totalCents: 4375,
			claims: [
				{ claimId: 'claim-4', engagementId: 'engagement-2', clientName: 'Camille Boyd', serviceOn: '2026-11-20', paidCents: -5000, expectedCents: 9375, state: 'reversed' },
				{ claimId: 'claim-4', engagementId: 'engagement-2', clientName: 'Camille Boyd', serviceOn: '2026-11-20', paidCents: 9375, expectedCents: 9375, state: 'paid' }
			]
		}
	],
	hasMore: false,
	totalCents: 14_375,
	depositCount: 3,
	payers: [
		{ payerName: payer, totalCents: 14_375, claimCount: 2 },
		{ payerName: 'New York Medicaid', totalCents: 0, paperCents: 4375, claimCount: 2 }
	]
};

export const refused: RouteVariant<RouteParameters> = {
	name: 'The payer payments screen, with days that are not a range',
	url: 'https://example.test/practices/practice-1/claim-payments?from=2027-03-31&to=2027-03-01',
	component: bindPage(Page, {})
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The payer payments screen',
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/claim-payments',
	component: bindPage(Page, { data }),
	pageData: {
		session: {
			practiceId: 'practice-1',
			practiceName: 'Riverside Doula Collective',
			roles: ['owner'],
			isContractor: false,
			flags: ['medicaid-billing']
		}
	},
	readyText: 'Payer payments',
	variants: [refused]
};
