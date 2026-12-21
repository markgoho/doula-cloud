import { goto } from '$app/navigation';

import type { Fetcher } from './fetcher.js';

import { loadClientRecord, MergedClientError, type ClientDetail } from './clientDetail.js';

/** Loads one Client's record for a screen with nothing to draw for a merged one,
 * and sends a merged one to its survivor, where `hrefFor` says the same screen
 * is for the survivor. The read still fails, so the screen does not draw the
 * record while the navigation lands. An erased record is read as it is. */
export async function loadClientRecordOrFollow(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	hrefFor: (survivorId: string) => string
): Promise<ClientDetail> {
	try {
		return await loadClientRecord(fetcher, practiceId, clientId);
	} catch (error) {
		if (error instanceof MergedClientError) {
			await goto(hrefFor(error.survivorId), { replace: true });
		}
		throw error;
	}
}
