/*
 * The Superbill check-your-answers screen (#3393), as the continuum check
 * sees it. The base preview is the no-NPI case with a long Practice name,
 * a long doula name and a Client with no date of birth or address, so every
 * missing-detail line draws; the variant is a complete one with an NPI on
 * every line.
 */
import { jsonResponse } from '#lib/testResponse.js';
import { bindPage, type RouteFixture } from '../../../../../../../routeFixture.js';
import type { SuperbillPreview } from '../../superbill.js';
import { draft, fixture as prepare, hoursDraft, noLengthDraft } from '../page.fixture.js';
import { engagementSummary } from '../../../engagementSummary.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

const withNpi = { ...draft, lines: draft.lines.map((line) => ({ ...line, staffNpi: line.staffId ? '1234567893' : undefined })) };

export const noNpiPreview: SuperbillPreview = {
	draft,
	client: { givenName: 'Anne-Marie', familyName: 'Ochieng-Whitfield' },
	provider: { billingName: 'Finger Lakes Birth and Postpartum Support Collective of Western New York LLC' }
};

export const completePreview: SuperbillPreview = {
	draft: { ...withNpi, includeContractPrice: true },
	client: {
		givenName: 'Anne-Marie',
		familyName: 'Ochieng-Whitfield',
		dateOfBirth: '1991-05-04',
		addressLine1: '1234 Extraordinarily Long Boulevard Apartment 5678',
		addressLocality: 'Rochester',
		addressRegion: 'NY',
		addressPostalCode: '14607'
	},
	provider: {
		billingName: 'Finger Lakes Birth and Postpartum Support Collective of Western New York LLC',
		addressLine1: '12 Main Street',
		addressLocality: 'Rochester',
		addressRegion: 'NY',
		addressPostalCode: '14604',
		phone: '585-555-0100',
		ein: '123456789',
		npi: '1111111112'
	}
};

export const hoursPreview: SuperbillPreview = { ...completePreview, draft: hoursDraft };

export const noLengthPreview: SuperbillPreview = { ...noNpiPreview, draft: noLengthDraft };

const answering = (preview: SuperbillPreview) => (path: string) => {
	if (path.endsWith('/check')) return jsonResponse(preview);
	throw new Error(`superbill check fixture: unmatched fetch path ${path}`);
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Superbill check-your-answers screen',
	params: prepare.params,
	url: `${prepare.url}/check`,
	component: bindPage(Page, { data: engagementSummary }),
	respond: answering(noNpiPreview),
	readyText: 'Check your answers before issuing',
	variants: [
		{
			name: 'The Superbill check-your-answers screen, with every detail entered',
			respond: answering(completePreview)
		},
		{ name: 'The Superbill check-your-answers screen, with hours, the rate and the date of the birth', respond: answering(hoursPreview) },
		{ name: 'The Superbill check-your-answers screen, with hours chosen and two Visits with no length', respond: answering(noLengthPreview) }
	]
};
