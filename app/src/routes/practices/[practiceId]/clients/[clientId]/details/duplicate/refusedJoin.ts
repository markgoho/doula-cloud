import { CONNECTION_PROBLEM, isFormErrors, RefusalError } from '#lib/formErrors.js';
import type { RefusalMapper } from '#lib/formSubmission.svelte.js';
import { isOffline, isRawBody } from '#lib/readWords.js';

/**
 * What a refused act on this page says: the BFF's own sentence when it
 * wrote one for a person, otherwise that the act could not be done and
 * what to do. The connection's words only for a request that never arrived.
 */
export function refusedJoin(act: string): RefusalMapper {
	return (refusal) => {
		if (isFormErrors(refusal)) return refusal;
		if (isOffline(refusal)) return [{ message: CONNECTION_PROBLEM }];
		if (refusal instanceof RefusalError && refusal.status !== undefined && refusal.status < 500 && !isRawBody(refusal.message)) {
			return [{ message: refusal.message }];
		}
		return [{ message: `We could not ${act}. Try again.` }];
	};
}
