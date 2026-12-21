/**
 * A Practice's billing details (#3390): the load/save half of the settings
 * screen, mirroring practiceTimezone.ts.
 *
 * The EIN and the NPI are checked by the BFF, which keys its refusal to the
 * field it names; nothing here duplicates the rule.
 */

import type { Fetcher } from './fetcher.js';

import { refusalError } from './formErrors.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { PracticebillingDetails } from './bff.generated.js';

export type PracticeBilling = PracticebillingDetails;

const READ = 'GET /api/practices/{practiceId}/billing-details' as const;
const SAVE = 'PUT /api/practices/{practiceId}/billing-details' as const;

/**
Reads the Practice's billing details. Owner and Admin only.
*/
export async function loadPracticeBilling(
	fetcher: Fetcher,
	practiceId: string
): Promise<PracticeBilling> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(READ, response);
}

/**
States the Practice's billing details, replacing all nine fields.
*/
export async function savePracticeBilling(
	fetcher: Fetcher,
	practiceId: string,
	billing: PracticeBilling
): Promise<PracticeBilling> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(billing)
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SAVE, response);
}
