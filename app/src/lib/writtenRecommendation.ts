import type { ClientRecommendationAsked, ClientWrittenRecommendation } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';

export type RecommendationAsked = ClientRecommendationAsked;

const RECORD = 'POST /api/practices/{practiceId}/clients/{clientId}/written-recommendations' as const;

export async function recordWrittenRecommendation(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	recommendation: { practitionerName: string; licenseNumber: string; signedOn: string }
): Promise<ClientWrittenRecommendation> {
	const response = await fetcher(
		...routeRequest(RECORD, { practiceId, clientId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(recommendation) })
	);
	if (!response.ok) throw await refusalError(response);
	return readRoute(RECORD, response);
}
