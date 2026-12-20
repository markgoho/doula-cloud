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
import { readJson } from './readJson.js';

/** The merge-field placeholders a Contract Template's prose may contain --
 * exported so the settings screen can show them as a reference for the
 * Practice Owner while editing. Values match the Go BFF's default seeded
 * template (api/internal/staffauth/signup.go) exactly; there is no
 * separate structured list on the server, only prose text. */
export const MERGE_FIELDS = [
	{ token: '{{practice_name}}', label: 'Practice name' },
	{ token: '{{client_name}}', label: 'Client name' },
	{ token: '{{price}}', label: 'Price' },
	{ token: '{{engagement_start_date}}', label: 'Work start date' },
	{ token: '{{engagement_end_date}}', label: 'Work end date' },
	{ token: '{{scope_of_service}}', label: 'Scope of service' }
] as const;

/** The merge fields that hold a calendar day (#2222): the Staff form asks
 * for each with a date control, and `fillProse` prints a YYYY-MM-DD value
 * as the product prints any calendar day. Mirrors `dateMergeFields` in
 * api/internal/contracts/pdf.go, which fills the signed PDF the same way. */
export const DATE_MERGE_FIELDS: ReadonlySet<string> = new Set(['engagement_start_date', 'engagement_end_date']);

export interface ContractTemplate {
	prose: string;
}

function templatePath(practiceId: string): string {
	return `/api/practices/${practiceId}/contract-template`;
}

/** Loads a Practice's Contract Template. Throws with the response body
 * text on a non-2xx response, mirroring planTemplate.ts's loadTemplate. */
export async function loadContractTemplate(
	fetcher: Fetcher,
	practiceId: string
): Promise<ContractTemplate> {
	const response = await fetcher(templatePath(practiceId));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/**
Replaces a Practice's Contract Template with prose.
*/
export async function saveContractTemplate(
	fetcher: Fetcher,
	practiceId: string,
	prose: string
): Promise<ContractTemplate> {
	const response = await fetcher(templatePath(practiceId), {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ prose })
	});
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/** Validates prose against the same rule the Go BFF enforces server-side
 * (api/internal/contracts/template.go's PutTemplateHandler) -- mirrored
 * here purely for early UX feedback before a round trip; the server
 * remains the authority. Returns an error message, or undefined if prose
 * is valid. */
export function validateProse(prose: string): string | undefined {
	if (prose.trim() === '') {
		return 'prose is required';
	}
	return undefined;
}
