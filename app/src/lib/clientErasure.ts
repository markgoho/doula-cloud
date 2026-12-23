/**
 * Erasing a Client on her own request (#691, ADR-0027, #394's endpoint):
 * the eligibility read the detail screen checks before ever offering the
 * confirmation, and the erasure act itself. Decoupled from SvelteKit and
 * the DOM, the same seam clientDetail.ts and engagementRequest.ts use.
 */

import type { Fetcher } from './fetcher.js';
import type {
	ClientEraseEligibility,
	ClientErasureResponse,
	ClientHeldFields,
	ClientHeldSummary,
	ClientHold,
	ClientUnsettledInvoiceSummary
} from './bff.generated.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute, routeRequest } from './bffRoute.js';

export type UnsettledInvoice = ClientUnsettledInvoiceSummary;
export type EraseEligibility = ClientEraseEligibility;
export type HeldSummary = ClientHeldSummary;
export type HeldFields = ClientHeldFields;
export type ErasureHold = ClientHold;
export type ErasureOutcome = ClientErasureResponse;

const ELIGIBILITY = 'GET /api/practices/{practiceId}/clients/{clientId}/erasure' as const;
const ERASE = 'POST /api/practices/{practiceId}/clients/{clientId}/erasure' as const;
const HOLD = 'GET /api/practices/{practiceId}/clients/{clientId}/erasure-hold' as const;
const CLIENT_TOLD = 'POST /api/practices/{practiceId}/clients/{clientId}/erasure-hold/told' as const;
const FINISH_HOLD = 'POST /api/practices/{practiceId}/clients/{clientId}/erasure-hold/finish' as const;

/** Reads whether this Client can be erased right now
 * (client.EraseEligibilityHandler). Owner-only, mirroring EraseHandler's
 * own gate -- a non-Owner's 403 throws with the response body text, the
 * same convention every other write/read in this module family follows,
 * so the caller renders it through Notice rather than showing the erase
 * control at all. */
export async function loadEraseEligibility(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string
): Promise<EraseEligibility> {
	const response = await fetcher(...routeRequest(ELIGIBILITY, { practiceId, clientId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(ELIGIBILITY, response);
}

/** Runs the erasure itself (client.EraseHandler). Throws with the
 * response body text on a refusal -- a race that erased her a moment
 * ago, or a race that opened a new invoice since the eligibility read --
 * mirroring loadClientDetail's error-surfacing convention, so the
 * caller's existing catch-and-render-a-Notice pattern already covers it. */
export async function eraseClient(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string
): Promise<ErasureOutcome> {
	const response = await fetcher(...routeRequest(ERASE, { practiceId, clientId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(ERASE, response);
}

/** Reads what an erased Client's Erasure held (client.HoldHandler).
 * Owner-only; throws with the response body text on a refusal. */
export async function loadErasureHold(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ErasureHold> {
	const response = await fetcher(...routeRequest(HOLD, { practiceId, clientId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(HOLD, response);
}

/** Records that the Client was given the hold's words
 * (client.ToldHandler). */
export async function recordClientTold(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ErasureHold> {
	const response = await fetcher(...routeRequest(CLIENT_TOLD, { practiceId, clientId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(CLIENT_TOLD, response);
}

/** Finishes the Erasure once the retention period has ended
 * (client.FinishErasureHandler). A 409 before then carries the date in its
 * body text. */
export async function finishErasure(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ErasureHold> {
	const response = await fetcher(...routeRequest(FINISH_HOLD, { practiceId, clientId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(FINISH_HOLD, response);
}
