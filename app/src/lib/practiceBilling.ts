/**
 * A Practice's billing details (#3390): the load/save half of the settings
 * screen, mirroring practiceTimezone.ts.
 *
 * The EIN and the NPI are checked by the BFF, which keys its refusal to the
 * field it names; nothing here duplicates the rule.
 */

import type { Fetcher } from './fetcher.js';

import { refusalError } from './formErrors.js';
import { readRoute } from './bffRoute.js';
import type { PracticebillingDetails } from './bff.generated.js';

export type PracticeBilling = PracticebillingDetails;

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
	return readRoute('GET /api/practices/{practiceId}/billing-details', response);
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
	return readRoute('PUT /api/practices/{practiceId}/billing-details', response);
}
