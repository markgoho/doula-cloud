import type { ClientTelehealthConsent, ClientTelehealthConsentAsked } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';

export type TelehealthConsentAsked = ClientTelehealthConsentAsked;
export type ConsentGiven = ClientTelehealthConsent['given'];

const RECORD = 'POST /api/practices/{practiceId}/clients/{clientId}/telehealth-consents' as const;

export async function recordTelehealthConsent(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	consent: { agreedOn: string; notedOn: string; given: ConsentGiven }
): Promise<ClientTelehealthConsent> {
	const response = await fetcher(
		...routeRequest(RECORD, { practiceId, clientId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(consent) })
	);
	if (!response.ok) throw await refusalError(response);
	return readRoute(RECORD, response);
}
