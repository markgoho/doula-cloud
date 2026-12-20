/**
 * A Practice's agreement to bill an insurer through DoulaCloud (#3465): its
 * Owner accepts the business associate agreement and, in the same act,
 * consents to the clearinghouse signing enrollment forms. See
 * api/internal/claimsagreement.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readJson } from './readJson.js';

export interface ClaimsAgreement {
	/**
	An Owner has accepted a version of the agreement at or after the one now in force.
	*/
	accepted: boolean;
	/**
	The Owner took the clearinghouse signing consent back and has not given it again.
	*/
	consentWithdrawn: boolean;
	/**
	What an acceptance made now records: the Terms version carrying the agreement, and the consent's own version and words.
	*/
	baaVersion: string;
	consentVersion: string;
	consentText: string;
	/**
	Who accepted last and when (RFC 3339). Empty when nobody has.
	*/
	acceptedBy: string;
	acceptedAt: string;
	/**
	Who withdrew the consent last and when (RFC 3339). Empty when nobody has.
	*/
	withdrawnBy: string;
	withdrawnAt: string;
}

function agreementPath(practiceId: string): string {
	return `/api/practices/${practiceId}/billing-setup/agreement`;
}

async function readAgreement(response: Response): Promise<ClaimsAgreement> {
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/**
Reads the Practice's agreement status. Owner and Admin only.
*/
export async function loadClaimsAgreement(fetcher: Fetcher, practiceId: string): Promise<ClaimsAgreement> {
	return readAgreement(await fetcher(agreementPath(practiceId)));
}

/**
Accepts the agreement and gives the consent, naming the versions the Owner read, so a page left open across a change is refused and not recorded against words she did not see.
*/
export async function acceptClaimsAgreement(
	fetcher: Fetcher,
	practiceId: string,
	read: Pick<ClaimsAgreement, 'baaVersion' | 'consentVersion'>
): Promise<ClaimsAgreement> {
	return readAgreement(
		await fetcher(agreementPath(practiceId), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ baaVersion: read.baaVersion, consentVersion: read.consentVersion })
		})
	);
}

/**
Takes the clearinghouse signing consent back. The agreement itself stands.
*/
export async function withdrawSigningConsent(fetcher: Fetcher, practiceId: string): Promise<ClaimsAgreement> {
	return readAgreement(
		await fetcher(`/api/practices/${practiceId}/billing-setup/signing-consent/withdraw`, { method: 'POST' })
	);
}

/**
What the Settings index says beside Claims.
*/
export function billingSetupValue(agreement: Pick<ClaimsAgreement, 'accepted' | 'consentWithdrawn'>): string {
	if (!agreement.accepted) return 'Not set up';
	return agreement.consentWithdrawn ? 'Agreement accepted, signing consent withdrawn' : 'Agreement accepted';
}
