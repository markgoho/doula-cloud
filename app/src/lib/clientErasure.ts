/**
 * Erasing a Client on her own request (#691, ADR-0027, #394's endpoint):
 * the eligibility read the detail screen checks before ever offering the
 * confirmation, and the erasure act itself. Decoupled from SvelteKit and
 * the DOM, the same seam clientDetail.ts and engagementRequest.ts use.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readJson } from './readJson.js';

/** One of a Client's still-draft-or-open invoices, blocking her erasure
 * -- mirrors client.UnsettledInvoiceSummary. Enough for the confirmation
 * screen to name what has to be settled or voided first, without
 * exposing the wider Invoice history ADR-0008 reserves for Owner and
 * Admin -- this precheck is Owner-only in its own right (mirroring
 * EraseHandler's own gate), not a general Invoice read. */
export interface UnsettledInvoice {
	invoiceId: string;
	/**
	The care the Invoice belongs to, so the screen can link to it.
	*/
	engagementId: string;
	status: string;
	amountCents: number;
	currency: string;
	createdAt: string;
}

/** What an Owner reads before she can reach #691's confirmation step --
 * mirrors client.EraseEligibility. `erasedAt` set means the act already
 * ran; a non-empty `unsettledInvoices` means it cannot run yet, and
 * names exactly what EraseHandler's own 409 would otherwise be the only
 * way to learn. */
export interface EraseEligibility {
	erasedAt?: string;
	unsettledInvoices: UnsettledInvoice[];
	/** A Claim was submitted on one of her Engagements, so erasing holds her
	 * name, date of birth, address and member ID until the payer's retention
	 * period ends (#3479). */
	holdsClaim?: boolean;
}

/** What an Erasure that held fields tells the Owner -- mirrors
 * client.HeldSummary. `until` is a date; it is absent while the Claim is
 * unpaid, because the period counts from the payment. */
export interface HeldSummary {
	until?: string;
	awaitingPayment: boolean;
	notice: string;
}

/**
The values an Erasure held, mirrors client.HeldFields.
*/
export interface HeldFields {
	givenName?: string;
	familyName?: string;
	preferredName?: string;
	dateOfBirth?: string;
	addressLine1?: string;
	addressLine2?: string;
	addressLocality?: string;
	addressRegion?: string;
	addressPostalCode?: string;
}

/** What an Owner reads of an erased Client's held records -- mirrors
 * client.Hold. `held` is false when nothing was held or the Erasure was
 * finished. */
export interface ErasureHold {
	held: boolean;
	heldAt?: string;
	until?: string;
	awaitingPayment?: boolean;
	canFinish?: boolean;
	finishedAt?: string;
	notice?: string;
	fields?: HeldFields;
	memberIds?: string[];
}

/** What a successful erasure returns -- mirrors client.ErasureResponse.
 * The confirmation screen merges this straight into the Client's own
 * detail state rather than re-fetching, the same "update from the
 * response" pattern the Client detail screen's handleWithdraw already
 * uses for a different mutation. */
export interface ErasureOutcome {
	erasedAt: string;
	portalAccountQueued: boolean;
	held?: HeldSummary;
}

function erasurePath(practiceId: string, clientId: string): string {
	return `/api/practices/${practiceId}/clients/${clientId}/erasure`;
}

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
	const response = await fetcher(erasurePath(practiceId, clientId));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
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
	const response = await fetcher(erasurePath(practiceId, clientId), { method: 'POST' });
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/** Reads what an erased Client's Erasure held (client.HoldHandler).
 * Owner-only; throws with the response body text on a refusal. */
export async function loadErasureHold(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ErasureHold> {
	const response = await fetcher(`${erasurePath(practiceId, clientId)}-hold`);
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/** Finishes the Erasure once the retention period has ended
 * (client.FinishErasureHandler). A 409 before then carries the date in its
 * body text. */
export async function finishErasure(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ErasureHold> {
	const response = await fetcher(`${erasurePath(practiceId, clientId)}-hold/finish`, { method: 'POST' });
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}
