/**
 * A Practice's Contract Template: the legal prose, carrying merge-field
 * placeholders (client name, price, engagement dates, scope of service),
 * that a later ticket fills in per Engagement. This module holds the
 * load/save orchestration and validation for the practice-settings
 * screen, decoupled from SvelteKit and the DOM so it can be unit-tested
 * directly -- mirrors planTemplate.ts.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import type { ContractsTemplateResponse } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';

/** The details a Contract fills in, each by the merge field that stands for
 * it in the prose: its label, where its value comes from, a sample value to
 * read the terms with, and the words that offer it while typing. */
export const MERGE_FIELDS = [
	{ token: '{{practice_name}}', label: 'Practice name', from: 'From your Settings', example: 'Your Practice', words: ['practice', 'business', 'company'] },
	{ token: '{{client_name}}', label: 'Client name', from: 'From the Client’s record', example: 'Sarah Lee', words: ['client', 'name', 'family'] },
	{ token: '{{price}}', label: 'Price', from: 'From your Rates', example: '$2,400.00', words: ['price', 'cost', 'total', 'amount'] },
	{ token: '{{engagement_start_date}}', label: 'Care start date', from: 'Asked on each Contract', example: '2027-03-02', words: ['start', 'begin', 'date'] },
	{ token: '{{engagement_end_date}}', label: 'Care end date', from: 'Asked on each Contract', example: '2027-06-14', words: ['until', 'through', 'date'] },
	{ token: '{{scope_of_service}}', label: 'Scope of service', from: 'Asked on each Contract', example: 'Three prenatal visits, the birth, and two postpartum visits', words: ['services', 'scope', 'includes', 'included'] }
] as const;

export type MergeField = (typeof MERGE_FIELDS)[number];

/**
Values for reading the terms as a Client would, with a sample Client.
*/
export function sampleValues(practiceName: string): Record<string, string> {
	const values = Object.fromEntries(MERGE_FIELDS.map(({ token, example }) => [token.slice(2, -2), example as string]));
	return { ...values, practice_name: practiceName };
}

/** The merge fields that hold a calendar day (#2222): the Staff form asks
 * for each with a date control, and `fillProse` prints a YYYY-MM-DD value
 * as the product prints any calendar day. Mirrors `dateMergeFields` in
 * api/internal/contracts/pdf.go, which fills the signed PDF the same way. */
export const DATE_MERGE_FIELDS: ReadonlySet<string> = new Set(['engagement_start_date', 'engagement_end_date']);

export type ContractTemplate = ContractsTemplateResponse;

const READ = 'GET /api/practices/{practiceId}/contract-template' as const;
const SAVE = 'PUT /api/practices/{practiceId}/contract-template' as const;

/** Loads a Practice's Contract Template. Throws with the response body
 * text on a non-2xx response, mirroring planTemplate.ts's loadTemplate. */
export async function loadContractTemplate(
	fetcher: Fetcher,
	practiceId: string
): Promise<ContractTemplate> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(READ, response);
}

/**
Replaces a Practice's Contract Template with prose.
*/
export async function saveContractTemplate(
	fetcher: Fetcher,
	practiceId: string,
	prose: string
): Promise<ContractTemplate> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ prose })
		})
	);
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(SAVE, response);
}
