/**
 * A Practice's number for urgent calls and its line on when to call it
 * (#3933): the load/save half of the settings screen. The BFF checks both
 * and keys its refusal to the field it names.
 */

import type { Fetcher } from './fetcher.js';

import { refusalError } from './formErrors.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { UrgentcallResponse } from './bff.generated.js';

export type UrgentCalls = UrgentcallResponse;

const READ = 'GET /api/practices/{practiceId}/urgent-calls' as const;
const SAVE = 'PUT /api/practices/{practiceId}/urgent-calls' as const;

/**
Reads the number and the line. Owner and Admin only.
*/
export async function loadUrgentCalls(fetcher: Fetcher, practiceId: string): Promise<UrgentCalls> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(READ, response);
}

/**
States the number and the line together; both empty removes them.
*/
export async function saveUrgentCalls(
	fetcher: Fetcher,
	practiceId: string,
	setting: Pick<UrgentCalls, 'phone' | 'line'>
): Promise<UrgentCalls> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(setting)
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SAVE, response);
}
