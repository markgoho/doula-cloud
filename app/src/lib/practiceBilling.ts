/**
 * A Practice's billing details (#3390): the load/save half of the settings
 * screen, mirroring practiceTimezone.ts.
 *
 * The EIN and the NPI are checked by the BFF, which keys its refusal to the
 * field it names; nothing here duplicates the rule.
 */

import type { Fetcher } from './fetcher.js';

import { refusalError } from './formErrors.js';
import { readJson } from './readJson.js';

export interface PracticeBilling {
	billingName: string;
	addressLine1: string;
	addressLine2: string;
	addressLocality: string;
	addressRegion: string;
	addressPostalCode: string;
	phone: string;
	ein: string;
	npi: string;
}

function billingPath(practiceId: string): string {
	return `/api/practices/${practiceId}/billing-details`;
}

/**
Reads the Practice's billing details. Owner and Admin only.
*/
export async function loadPracticeBilling(
	fetcher: Fetcher,
	practiceId: string
): Promise<PracticeBilling> {
	const response = await fetcher(billingPath(practiceId));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}

/**
States the Practice's billing details, replacing all nine fields.
*/
export async function savePracticeBilling(
	fetcher: Fetcher,
	practiceId: string,
	billing: PracticeBilling
): Promise<PracticeBilling> {
	const response = await fetcher(billingPath(practiceId), {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(billing)
	});
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}
